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
  expect(example(screen.getByLabelText("Tags"))).toBe("For example: Buyer or Past Client");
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
