import { Suspense } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import AdminLayout from "@/app/(admin)/layout";
import AdminError from "@/app/(admin)/admin/error";
import OverviewPage from "@/app/(admin)/admin/page";
import MlsPage from "@/app/(admin)/admin/mls/page";
import WorkspacesPage from "@/app/(admin)/admin/organizations/page";
import WorkspacePage from "@/app/(admin)/admin/organizations/[id]/page";

/** The platform's own screens say only what is so, and offer nothing that does nothing. */
const server = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  asked: [] as [string, Record<string, unknown>][],
}));

vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0], args: Record<string, unknown>) => {
    const name = getFunctionName(ref);
    server.asked.push([name, args]);
    return server.answers[name];
  },
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("@/components/providers/convex-client-provider", () => ({ ConvexClientProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/providers/authenticated-content", () => ({ AuthenticatedContent: ({ children }: { children: React.ReactNode }) => children }));

afterEach(() => {
  cleanup();
  server.answers = {};
  server.asked = [];
});

const lastAsked = (name: string) => server.asked.filter(([asked]) => asked === name).at(-1)?.[1];

it("the menu has the three screens, and not the switches that controlled nothing", () => {
  render(<AdminLayout><p>Page</p></AdminLayout>);
  const menu = screen.getByRole("navigation", { name: "Administration" });
  expect(within(menu).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
    ["Overview", "/admin"],
    ["Workspaces", "/admin/organizations"],
    ["MLS connections", "/admin/mls"],
  ]);
});

it("the MLS page says none is connected, asks the server nothing and has nothing to press", () => {
  render(<MlsPage />);
  expect(screen.getByText("No MLS is connected yet, so there is nothing to show here.")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
  expect(server.asked).toEqual([]);
});

it("a page the server refuses says what to check, and can be tried again", () => {
  const reset = vi.fn();
  render(<AdminError error={new Error("Forbidden")} reset={reset} />);
  expect(screen.getByRole("alert")).toHaveTextContent("check in Clerk that the platform administrator mark is also in the token made for Convex");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(reset).toHaveBeenCalledTimes(1);
});

describe("the overview", () => {
  const stats = { total: 1200, trial: 3, ended: 2, paying: 1, canceled: 4, other: 0, newIn30Days: 5, complete: true };

  it("shows six counts, gives the server the time, and no amount of money", () => {
    server.answers["adminApi:platformStats"] = stats;
    const { container } = render(<OverviewPage />);
    const cards = [...container.querySelectorAll("dl > div")].map((card) => [card.querySelector("dt")?.textContent, card.querySelector("dd")?.textContent]);
    expect(cards).toEqual([
      ["Workspaces", "1,200"], ["New in the last 30 days", "5"], ["On trial", "3"], ["Trial ended", "2"], ["Paying", "1"], ["Canceled", "4"],
    ]);
    expect(container.textContent).not.toMatch(/\$|revenue|MRR|in none of these|There are more/);
    expect(Math.abs((lastAsked("adminApi:platformStats")!.now as number) - Date.now())).toBeLessThan(60_000);
  });

  it("says which workspaces are in none of the counts, and when there are more than it looked at", () => {
    server.answers["adminApi:platformStats"] = { ...stats, other: 1, complete: false };
    const { rerender } = render(<OverviewPage />);
    expect(screen.getByText(/in none of these/)).toHaveTextContent("1 more workspace is in none of these: a late payment, or marked active with no subscription.");
    expect(screen.getByText("These counts are of the newest 1,200 workspaces. There are more.")).toBeInTheDocument();
    server.answers["adminApi:platformStats"] = { ...stats, other: 2 };
    rerender(<OverviewPage />);
    expect(screen.getByText(/2 more workspaces are in none of these/)).toBeInTheDocument();
  });
});

const workspace = (n: number, fields: Record<string, unknown> = {}) => ({
  _id: `w${n}`, name: `Workspace ${n}`, subdomain: `sub${n}`, tier: "solo", status: "active", createdAt: Date.UTC(2026, 10, 2, 12), ...fields,
});

describe("the workspaces", () => {
  it("says where each stands; an ended trial is said to have ended and not been charged", () => {
    server.answers["adminApi:orgList"] = {
      rows: [
        workspace(1, { status: "trialing", trialEndsAt: Date.UTC(2020, 0, 5, 12) }),
        workspace(2, { customDomain: "palm.test", customDomainVerified: true }),
        workspace(3, { customDomain: "gulf.test" }),
      ],
      complete: true,
    };
    render(<WorkspacesPage />);
    const row = (name: string) => screen.getByRole("row", { name: new RegExp(`^${name} `) });
    expect(row("Workspace 1")).toHaveTextContent(`trial ended ${new Date(Date.UTC(2020, 0, 5, 12)).toLocaleDateString()}, not charged`);
    expect(row("Workspace 2")).toHaveTextContent("palm.test (verified)");
    expect(row("Workspace 3")).toHaveTextContent("gulf.test (not verified)");
    expect(screen.getByRole("link", { name: "Workspace 1" })).toHaveAttribute("href", "/admin/organizations/w1");
    expect(screen.queryByText(/looked through/)).toBeNull();
  });

  it("the search box has its name and example outside it; what is typed is asked for, and none found is said as that", () => {
    server.answers["adminApi:orgList"] = { rows: [], complete: false };
    render(<WorkspacesPage />);
    expect(screen.getByText("There are no workspaces yet.")).toBeInTheDocument();
    const box = screen.getByLabelText("Search");
    expect(box).not.toHaveAttribute("placeholder");
    expect(box).toHaveAccessibleDescription("By the workspace's name, subdomain or own web address.");
    fireEvent.change(box, { target: { value: "palm" } });
    expect(lastAsked("adminApi:orgList")).toEqual({ search: "palm", status: undefined, tier: undefined });
    expect(screen.getByText("No workspace matches.")).toBeInTheDocument();
    expect(screen.getByText("Only the newest 1,000 workspaces are looked through. There are more.")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Status" })).toHaveTextContent("Any status");
    expect(screen.getByRole("combobox", { name: "Plan" })).toHaveTextContent("Any plan");
  });

  it("goes by pages of 25, and stays on a page that exists when the list gets shorter", () => {
    server.answers["adminApi:orgList"] = { rows: Array.from({ length: 30 }, (_, n) => workspace(n + 1)), complete: true };
    const { rerender } = render(<WorkspacesPage />);
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getAllByRole("link")).toHaveLength(5);
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    server.answers["adminApi:orgList"] = { rows: [workspace(1)], complete: true };
    rerender(<WorkspacesPage />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});

describe("one workspace", () => {
  const detail = {
    ...workspace(1), clerkOrgId: "org_1", ownerId: "user_1",
    contacts: { count: 1000, more: true }, houses: { count: 3, more: false }, people: { count: 1, more: false },
    users: [{ _id: "u1", name: "Sam Agent", email: "sam@example.test", role: "owner" }],
    sentThisMonth: { emails: 7, texts: 0 },
  };
  const open = async () => {
    const params = Promise.resolve({ id: "w1" });
    await act(async () => void render(<Suspense><WorkspacePage params={params} /></Suspense>));
  };
  const count = (label: string) => screen.getByText(label).parentElement!.querySelector("dd")!.textContent;

  it("shows what is in it and what it sent, with no limit that nothing keeps and nothing to press", async () => {
    server.answers["adminApi:orgDetail"] = detail;
    await open();
    expect(lastAsked("adminApi:orgDetail")).toEqual({ orgId: "w1", now: expect.any(Number) });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Workspace 1");
    expect([count("Contacts"), count("Houses, archived ones too"), count("Emails"), count("Text messages")]).toEqual(["More than1,000", "3", "7", "0"]);
    expect(screen.getByText("sam@example.test")).toBeInTheDocument();
    expect(screen.queryByText(/Only the first/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.body.textContent).not.toMatch(/impersonat|limit/i);
  });

  it("says the month is counted in UTC, so a Florida evening on the last day is already the new month", async () => {
    server.answers["adminApi:orgDetail"] = detail;
    await open();
    expect(
      screen.getByText("Since the first of the month in UTC: in Florida, from 7 or 8 pm on the last evening of the month before."),
    ).toBeInTheDocument();
  });

  it("with nobody listed, says only that none are listed; with more than it lists, says how many it shows", async () => {
    server.answers["adminApi:orgDetail"] = { ...detail, users: [], people: { count: 0, more: false } };
    await open();
    expect(screen.getByText("No people are listed for this workspace.")).toBeInTheDocument();
    expect(screen.queryByText(/Nobody is in/)).toBeNull();
    cleanup();
    const hundred = Array.from({ length: 100 }, (_, n) => ({ _id: `u${n}`, name: `Person ${n}`, email: `p${n}@example.test`, role: "agent" }));
    server.answers["adminApi:orgDetail"] = { ...detail, users: hundred, people: { count: 100, more: true } };
    await open();
    expect(screen.getByText("Only the first 100 are listed.")).toBeInTheDocument();
    // The count, not the section of the same name.
    const people = screen.getAllByText("People").find((label) => label.tagName === "DT")!;
    expect(people.parentElement!.querySelector("dd")!.textContent).toBe("More than100");
  });

  it("no workspace there: says so, with the way back", async () => {
    server.answers["adminApi:orgDetail"] = null;
    await open();
    expect(screen.getByRole("heading", { name: "Workspace not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to workspaces" })).toHaveAttribute("href", "/admin/organizations");
  });
});
