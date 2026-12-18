import { cleanup, render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContactWorkspace } from "@/components/dashboard/contact-workspace";
import DealsPage from "@/app/(dashboard)/dashboard/transactions/page";
import TasksPage from "@/app/(dashboard)/dashboard/tasks/page";

/**
 * Contacts, Deals and Tasks in the page shell, as Properties is: one left edge (never centred), the area's eyebrow,
 * the page's own h1, line and main action in the header; lists and empty states on paper sheets.
 */
vi.mock("@/hooks/use-contact-pages", () => ({
  useContactPages: () => ({ results: [], status: "Exhausted", exhausted: true, overCeiling: false, stillLooking: false }),
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "owner" } }) }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/dashboard/transactions",
  useParams: () => ({}),
}));
vi.mock("@/components/dashboard/contact-details", () => ({ ContactDetails: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useMutation: () => vi.fn(),
  useConvexAuth: () => ({ isAuthenticated: true }),
  usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: () => {} }),
}));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "owner" };
    if (name === "tasksCrud:board") return { tasks: [], more: { open: false, done: false } };
    return undefined;
  },
}));

afterEach(cleanup);

/** The page's header, checked against the shell: eyebrow, h1, line, and the shell never centred. */
function inShell(area: string, title: string, line: string) {
  const h1 = screen.getByRole("heading", { level: 1, name: title });
  const header = h1.closest("header")!;
  expect(header.querySelector(".eyebrow")).toHaveTextContent(area);
  expect(within(header).getByText(line)).toBeInTheDocument();
  const shell = header.parentElement!;
  expect(shell).toHaveClass("max-w-[1280px]");
  expect(shell.className).not.toMatch(/mx-auto/);
  return header;
}

describe("Contacts", () => {
  it("sits in the shell, with Import Contacts and Add Contact at the right", () => {
    render(<ContactWorkspace />);
    const header = inShell("People", "Contacts", "Your people, households, and next steps.");
    expect(within(header).getByRole("link", { name: "Import Contacts" })).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Add Contact" })).toBeInTheDocument();
  });

  it("puts the index's search and filters on a linen strip at the head of its sheet", () => {
    render(<ContactWorkspace />);
    const index = screen.getByRole("complementary", { name: "Contact index" });
    expect(index).toHaveClass("bg-card", "rounded-xl");
    expect(screen.getByLabelText("Search contacts").parentElement).toHaveClass("bg-linen");
  });
});

describe("Deals", () => {
  it("sits in the shell under Properties, with New deal at the right", () => {
    render(<DealsPage />);
    const header = inShell("Properties", "Deals", "Each sale you are working on, with its checklist, its dates and links to its documents.");
    expect(within(header).getByRole("link", { name: "New deal" })).toHaveAttribute("href", "/dashboard/transactions/new");
  });

  it("sets an empty list on a paper sheet with the gold-wash medallion, words unchanged", () => {
    render(<DealsPage />);
    const empty = screen.getByRole("heading", { level: 2, name: "No open deals" });
    const sheet = empty.closest(".bg-card")!;
    expect(sheet).not.toBeNull();
    expect(sheet.querySelector(".bg-gold-wash")).not.toBeNull();
    expect(within(sheet as HTMLElement).getByText("Start one with New deal. It comes with a checklist you can change to fit.")).toBeInTheDocument();
  });
});

describe("Tasks", () => {
  it("sits in the shell, keeping its own eyebrow Follow-ups, with New Task at the right", () => {
    render(<TasksPage />);
    const header = inShell("Follow-ups", "Tasks", "Stay on top of deadlines and follow-ups.");
    expect(within(header).getByRole("button", { name: "New Task" })).toBeInTheDocument();
  });

  it("sets the list and its empty state on a paper sheet", () => {
    render(<TasksPage />);
    const empty = screen.getByRole("heading", { name: "No follow-ups yet" });
    const sheet = empty.closest(".bg-card")!;
    expect(sheet).not.toBeNull();
    expect(sheet.querySelector(".bg-gold-wash")).not.toBeNull();
  });
});
