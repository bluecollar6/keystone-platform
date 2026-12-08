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
  const box = await screen.findByLabelText("Add a tag to everyone in this file (optional)");
  expect(box).not.toHaveAttribute("placeholder");
  expect(document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent).toBe("For example: Past Client, Sphere");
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
