import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import { ContactForm } from "@/components/dashboard/contact-form";
const mocks = vi.hoisted(() => ({ save: vi.fn().mockResolvedValue(null) }));
vi.mock("convex/react", () => ({ useMutation: () => mocks.save }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it("sends explicit clear intent when existing contact fields are emptied", async () => {
  render(<ContactForm contact={{_id: "contact" as Id<"contacts">, primaryName: "Sample", primaryEmail: "sample@example.test", notes: "Old note", mailingAddress: {street:"1 Main",city:"Sample",state:"NY",zip:"10001"}}}/>);
  fireEvent.change(screen.getByLabelText("Primary Email"), {target:{value:""}});
  fireEvent.change(screen.getByLabelText("Notes"), {target:{value:""}});
  for (const field of ["street", "city", "state", "zip"]) fireEvent.change(screen.getByLabelText(`Mailing Address ${field}`), {target:{value:""}});
  fireEvent.click(screen.getByRole("button", {name:"Update Contact"}));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({clearFields: expect.arrayContaining(["primaryEmail","notes","mailingAddress"]),tags:[]})));
});

it("A2: no grey text in any box; examples are lines under their boxes, and the address boxes have names you can see", () => {
  const { container } = render(<ContactForm />);
  expect(container.querySelectorAll("input[placeholder], textarea[placeholder]")).toHaveLength(0);
  const example = (box: HTMLElement) => document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent;
  expect(example(screen.getByLabelText(/Primary Name/))).toBe("For example: Pat Quinn");
  expect(example(screen.getByLabelText("Primary Phone"))).toBe("For example: (239) 555-0110");
  expect(example(screen.getByLabelText("Primary Email"))).toBe("For example: name@example.com");
  expect(example(screen.getByLabelText("Tags"))).toBe("Separate tags with commas. For example: Buyer, Past Client");
  for (const name of ["Street", "City", "State", "ZIP"]) {
    const label = screen.getByText(name, { selector: "label" });
    expect(document.getElementById(label.getAttribute("for") ?? "")).toBe(screen.getByLabelText(`Mailing Address ${name.toLowerCase()}`));
  }
});

it("points to Marketing emails on the contact's page when editing, and not when adding", () => {
  const hint = "To stop marketing emails, use Marketing emails on the contact's page.";
  const view = render(<ContactForm contact={{_id: "contact" as Id<"contacts">, primaryName: "Sample", primaryEmail: "sample@example.test"}}/>);
  expect(screen.getByText(hint)).toBeInTheDocument();
  view.unmount();
  render(<ContactForm />);
  expect(screen.queryByText(hint)).not.toBeInTheDocument();
});

it("E-f2: tags typed with commas are separate tags, whether added or left in the box at save; each kept once", async () => {
  render(<ContactForm />);
  fireEvent.change(screen.getByLabelText(/Primary Name/), { target: { value: "Ana Ruiz" } });
  const box = screen.getByLabelText("Tags");
  fireEvent.change(box, { target: { value: "Buyer, Past Client" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(screen.getByText("Buyer")).toBeInTheDocument();
  expect(screen.getByText("Past Client")).toBeInTheDocument();
  expect(screen.queryByText("Buyer, Past Client")).not.toBeInTheDocument();
  // Left in the box, not added: still saved, split the same way; one already given (capitals aside) is not repeated.
  fireEvent.change(box, { target: { value: "buyer, Seller" } });
  fireEvent.click(screen.getByRole("button", { name: /Create Contact/ }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ tags: ["Buyer", "Past Client", "Seller"] })));
});

it("E-f2 review: a phone-only edit sends the contact's own tags back byte for byte", async () => {
  const old = ["Buyer, VIP", "buyer", "Buyer"];
  render(<ContactForm contact={{ _id: "contact" as Id<"contacts">, primaryName: "Ann Old", tags: old }} />);
  fireEvent.change(screen.getByLabelText("Primary Phone"), { target: { value: "239-555-0199" } });
  fireEvent.click(screen.getByRole("button", { name: "Update Contact" }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ tags: old })));
});

it("E-f2 review: only commas grey Add and say why; over the caps is said before anything is sent", async () => {
  render(<ContactForm contact={{ _id: "contact" as Id<"contacts">, primaryName: "Ann Old", tags: Array.from({ length: 50 }, (_, at) => `T${at}`) }} />);
  const box = screen.getByLabelText("Tags");
  fireEvent.change(box, { target: { value: " , ," } });
  expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  expect(screen.getByText("Commas alone are not a tag: type a tag name.")).toBeInTheDocument();
  fireEvent.change(box, { target: { value: "One more" } });
  expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  expect(screen.getByText("A contact can have at most 50 tags. Remove one before adding another.")).toBeInTheDocument();
  // Left in the box at Save: said, and nothing sent.
  fireEvent.click(screen.getByRole("button", { name: "Update Contact" }));
  expect(await screen.findAllByText("A contact can have at most 50 tags. Remove one before adding another.")).not.toHaveLength(0);
  expect(mocks.save).not.toHaveBeenCalled();
});
