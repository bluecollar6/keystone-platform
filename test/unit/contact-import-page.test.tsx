import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ImportContactsPage from "@/app/(dashboard)/dashboard/contacts/import/page";
const mocks = vi.hoisted(() => ({ query: vi.fn(), mutation: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: mocks.query }),
  useMutation: () => mocks.mutation,
  useConvexAuth: () => ({ isAuthenticated: true }),
  useQuery: () => undefined,
}));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });
it("keeps the reviewed file and blocks all writes when the browser's backend is outdated", async () => {
  mocks.query.mockResolvedValue({ contactAddressImport: false });
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  render(<ImportContactsPage />);
  const file = new File(["Name,Email\nJane Example,jane@example.test"], "contacts.csv", { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => "Name,Email\nJane Example,jane@example.test" });
  fireEvent.change(screen.getByLabelText("Choose contact file"), { target: { files: [file] } });
  // Every column is recognised, so the matching step is skipped.
  expect(await screen.findByText("Jane Example")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Import 1 contact" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("workspace update"));
  expect(mocks.query).toHaveBeenCalledOnce();
  expect(mocks.mutation).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "Review your contacts" })).toBeInTheDocument();
});
it("A2: the tag box for the whole file has no grey text; its example is a line under it", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  render(<ImportContactsPage />);
  // A column it cannot place, so the step with the tag box shows.
  const csv = "Name,Favorite Color\nJane Example,Blue";
  const file = new File([csv], "contacts.csv", { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => csv });
  fireEvent.change(screen.getByLabelText("Choose contact file"), { target: { files: [file] } });
  const box = await screen.findByLabelText("Add tags to everyone in this file (optional)");
  expect(box).not.toHaveAttribute("placeholder");
  expect(document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Separate tags with commas. For example: Past Client, Sphere");
});
it("stops at column matching only when a column could not be placed", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  render(<ImportContactsPage />);
  const csv = "Name,Favorite Color\nJane Example,Blue";
  const file = new File([csv], "contacts.csv", { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => csv });
  fireEvent.change(screen.getByLabelText("Choose contact file"), { target: { files: [file] } });
  expect(await screen.findByText(/matched 1 of 2 columns/)).toHaveTextContent("Favorite Color");
  fireEvent.click(screen.getByRole("button", { name: "Review contacts" }));
  expect(screen.getByText("Jane Example")).toBeInTheDocument();
});

// E-f2 review: the tag limits are checked before Import, not found out row by row afterwards.
async function toMatching(csv: string) {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  render(<ImportContactsPage />);
  const file = new File([csv], "contacts.csv", { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => csv });
  fireEvent.change(screen.getByLabelText("Choose contact file"), { target: { files: [file] } });
  return await screen.findByLabelText("Add tags to everyone in this file (optional)");
}

it("E-f2 review / SF1: a tag for everyone over 60 characters is said under the box, and Review contacts waits with the reason", async () => {
  const box = await toMatching("Name,Favorite Color\nJane Example,Blue");
  fireEvent.change(box, { target: { value: `Sphere, ${"x".repeat(61)}` } });
  expect(screen.getByText("A tag can be at most 60 characters.")).toBeInTheDocument();
  expect(box).toHaveAccessibleDescription(expect.stringContaining("A tag can be at most 60 characters."));
  const review = screen.getByRole("button", { name: "Review contacts" });
  expect(review).toBeDisabled();
  expect(review).toHaveAccessibleDescription('A tag can be at most 60 characters. Change "Add tags to everyone in this file" to continue.');
  fireEvent.change(box, { target: { value: "Sphere" } });
  expect(screen.getByRole("button", { name: "Review contacts" })).toBeEnabled();
  expect(screen.queryByText(/at most 60 characters/)).not.toBeInTheDocument();
});

it("E-f2 review: tags for everyone that would push a row past 50 tags hold Import, naming how many", async () => {
  const cells = Array.from({ length: 49 }, (_, at) => `T${at}`).join(", ");
  const box = await toMatching(`Name,Tags,Favorite Color\nJane Example,"${cells}",Blue\nBo Lee,Buyer,Red`);
  fireEvent.change(box, { target: { value: "Sphere, Past Client" } });
  fireEvent.click(screen.getByRole("button", { name: "Review contacts" }));
  const importButton = screen.getByRole("button", { name: "Import 2 contacts" });
  expect(importButton).toBeDisabled();
  // The way back is the button it names.
  expect(screen.getByRole("button", { name: "Change column matching" })).toBeEnabled();
  expect(importButton).toHaveAccessibleDescription(
    'With the tags for everyone in this file, 1 contact would go over the limit: A contact can have at most 50 tags. Press Change column matching and change "Add tags to everyone in this file".',
  );
});

it("E-f2 review: a row over the limits on its own cells does not hold the others; it is said it will not be imported", async () => {
  await toMatching(`Name,Tags,Favorite Color\nJane Example,${"x".repeat(61)},Blue\nBo Lee,Buyer,Red`);
  fireEvent.click(screen.getByRole("button", { name: "Review contacts" }));
  expect(screen.getByRole("button", { name: "Import 2 contacts" })).toBeEnabled();
  expect(
    screen.getByText(
      "1 contact in this file has tags over the limit (A tag can be at most 60 characters): it is not imported. The issues are listed when the import ends: the first 20 by name, any more as a count.",
    ),
  ).toBeInTheDocument();
});
