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
  fireEvent.click(await screen.findByRole("button", { name: "Preview" }));
  expect(screen.getByText("Jane Example")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Import 1 Contacts" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("workspace update"));
  expect(mocks.query).toHaveBeenCalledOnce();
  expect(mocks.mutation).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "Review your contacts" })).toBeInTheDocument();
});
