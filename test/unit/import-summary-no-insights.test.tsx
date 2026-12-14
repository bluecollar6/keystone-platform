import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, expect, it, vi } from "vitest";
import ImportContactsPage from "@/app/(dashboard)/dashboard/contacts/import/page";

/**
 * The import's last step says what was saved and what to do next, and nothing else: the insights card is gone (the owner,
 * 2026-12-14), so nothing about birthdays, people not reached or scores is asked for or shown, whatever the server has.
 */

const mocks = vi.hoisted(() => ({ query: vi.fn(), mutation: vi.fn(), asked: [] as string[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: mocks.query }),
  useMutation: () => mocks.mutation,
  useConvexAuth: () => ({ isAuthenticated: true }),
  useQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args !== "skip") mocks.asked.push(getFunctionName(ref));
    // What the old card read, with something in every line of it.
    return { birthdaysThisWeek: 2, notContactedIn90Days: 40, topScoredContact: { name: "Ann Lee", score: 90 }, complete: true };
  },
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  mocks.asked.length = 0;
});

it("after an import, the summary has no insights card and asks for no insights", async () => {
  mocks.query.mockResolvedValue({ contactAddressImport: true });
  mocks.mutation.mockResolvedValue({ created: 1, skipped: 0, merged: 0, errors: [] });
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  render(<ImportContactsPage />);
  const csv = "Name,Email\nJane Example,jane@example.test";
  const file = new File([csv], "contacts.csv", { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => csv });
  fireEvent.change(screen.getByLabelText("Choose contact file"), { target: { files: [file] } });
  fireEvent.click(await screen.findByRole("button", { name: "Import 1 contact" }));

  expect(await screen.findByRole("heading", { name: "1 contact saved" })).toBeInTheDocument();
  expect(screen.getByText("Your contacts are in. Nobody was emailed or texted.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "See my contacts" })).toBeInTheDocument();
  expect(screen.queryByText(/insights/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/birthday|90\+ days|behavioral score/i)).not.toBeInTheDocument();
  expect(mocks.asked).not.toContain("contacts:getImportInsights");
});
