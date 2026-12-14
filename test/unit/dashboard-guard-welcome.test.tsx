import { act, cleanup, render, screen } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DashboardGuard } from "@/components/dashboard/dashboard-guard";

/**
 * The welcome question is owed until it is answered: answering is the only thing that sets onboardingCompletedAt. The
 * owner of a workspace whose row exists but who has not answered is sent to it from every dashboard page; nobody else
 * ever is.
 */

const state = vi.hoisted(() => ({
  path: "/dashboard",
  orgId: "org_a" as string | null,
  org: undefined as unknown,
  replace: vi.fn(),
  setActive: vi.fn(),
  /** The workspaces the sign-in service says they are in. */
  mine: [] as unknown[],
}));
vi.mock("@clerk/nextjs", () => {
  const user = {
    id: "user_me",
    organizationMemberships: [],
    getOrganizationMemberships: async () => ({ data: state.mine }),
    getOrganizationInvitations: async () => ({ data: [] }),
  };
  // One object each, as the sign-in service's hooks give: a new one on every call would re-run effects without end.
  const clerk = { user, setActive: (...args: unknown[]) => state.setActive(...args) };
  const signedIn = { user };
  return {
    useAuth: () => ({ isSignedIn: true, userId: "user_me", orgId: state.orgId }),
    useUser: () => signedIn,
    useClerk: () => clerk,
  };
});
const router = { replace: state.replace };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => state.path }));
vi.mock("convex/react", () => ({ useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }), useQuery: () => state.org }));

beforeEach(() => {
  Object.assign(state, { path: "/dashboard", orgId: "org_a", org: undefined, mine: [] });
  state.replace.mockReset();
  state.setActive.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const guard = () => <DashboardGuard><p>The page</p></DashboardGuard>;
const owesIt = { _id: "o", ownerId: "user_me" };
const answered = { _id: "o", ownerId: "user_me", onboardingCompletedAt: 1 };

it("an owner who has not answered is sent to the welcome question from any dashboard page, and never sees the page first", () => {
  for (const path of ["/dashboard", "/dashboard/contacts", "/dashboard/settings/personalize"]) {
    state.replace.mockReset();
    Object.assign(state, { path, org: owesIt });
    const view = render(guard());
    expect(screen.queryByText("The page")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Loading your workspace…");
    expect(state.replace).toHaveBeenCalledWith("/dashboard/onboarding");
    view.unmount();
  }
});

it("an owner who has answered goes straight in, and is never sent back", () => {
  state.org = answered;
  render(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
  expect(state.replace).not.toHaveBeenCalled();
});

it("a team member (look-only, editor or admin: anyone not the owner) is never sent to the welcome question", () => {
  state.org = { _id: "o", ownerId: "someone" };
  render(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
  expect(state.replace).not.toHaveBeenCalled();
});

it("on the welcome question itself the owner who owes it sees it, with no redirect", () => {
  Object.assign(state, { path: "/dashboard/onboarding", org: owesIt });
  render(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
  expect(state.replace).not.toHaveBeenCalled();
});

it("someone who answers on the welcome question lands on Today once, and a reload does not ask again", () => {
  Object.assign(state, { path: "/dashboard/onboarding", org: owesIt });
  const { rerender, unmount } = render(guard());
  // Answered: the date is in the query before the page moves on (a mutation resolves after its writes are seen).
  Object.assign(state, { path: "/dashboard", org: answered });
  rerender(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
  unmount();
  // A reload: a fresh guard, the same answered workspace.
  render(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
  expect(state.replace).not.toHaveBeenCalled();
});

it("an owner part-way through opening their workspace (the server not caught up yet) is not bounced while it settles", async () => {
  vi.useFakeTimers();
  // Their one workspace, opened for them by the choice.
  Object.assign(state, { orgId: null, org: null, mine: [{ id: "mem_org_a", organization: { id: "org_a", name: "Reyes Realty" } }] });
  const { rerender } = render(guard());
  await act(async () => undefined);
  expect(state.setActive).toHaveBeenCalledWith({ organization: "org_a" });
  state.orgId = "org_a";
  rerender(guard());
  await act(async () => undefined);
  // Still waiting for the server: no redirect anywhere, the page not shown.
  expect(screen.getByRole("status")).toHaveTextContent("Loading your workspace…");
  expect(state.replace).not.toHaveBeenCalled();
  // The server has it now, and it has been answered before: straight in.
  state.org = answered;
  rerender(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
  expect(state.replace).not.toHaveBeenCalled();
});

it("with no workspace row the guard does what it did before: sends a new owner to the welcome question", () => {
  Object.assign(state, { orgId: "org_a", org: null });
  render(guard());
  expect(screen.queryByText("The page")).toBeNull();
  expect(state.replace).toHaveBeenCalledWith("/dashboard/onboarding");
});

it("the guard is only on the dashboard: public pages, sign-in and sign-up never use it", () => {
  const root = join(process.cwd(), "src", "app");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const at = join(dir, entry.name);
      if (entry.isDirectory()) walk(at);
      else if (/\.(tsx?|jsx?)$/.test(entry.name)) files.push(at);
    }
  };
  walk(root);
  const users = files.filter((file) => /DashboardGuard|dashboard-guard/.test(readFileSync(file, "utf8")));
  expect(users.map((file) => file.slice(root.length + 1))).toEqual([join("(dashboard)", "layout.tsx")]);
});
