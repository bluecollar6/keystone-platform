import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DashboardGuard } from "@/components/dashboard/dashboard-guard";
import { WorkspaceChoice } from "@/components/dashboard/workspace-choice";

/** Signed in with no workspace open: what they belong to or are invited to comes before making a new one. */

type Ask = () => Promise<unknown>;
const state = vi.hoisted(() => ({
  orgId: null as string | null,
  path: "/dashboard",
  org: null as unknown,
  /** What the sign-in service does when asked for each list. */
  memberships: (async () => ({ data: [] })) as () => Promise<unknown>,
  invitations: (async () => ({ data: [] })) as () => Promise<unknown>,
  asked: 0,
  setActive: vi.fn(),
  replace: vi.fn(),
  /** Whose the sign-in service's user object is, and the workspaces it came with. */
  userId: "user_me",
  held: [] as unknown[],
  /** Whether the sign-in service has loaded at all. */
  loaded: true,
  reloadPage: vi.fn(),
}));
// Clerk's list hook is left out on purpose: offline it cannot be told from "none", so the screen must not use it.
vi.mock("@clerk/nextjs", () => {
  const user = {
    get id() { return state.userId; },
    get organizationMemberships() { return state.held; },
    getOrganizationMemberships: () => {
      state.asked++;
      return state.memberships();
    },
    getOrganizationInvitations: () => state.invitations(),
  };
  const clerk = { get user() { return state.loaded ? user : undefined; }, setActive: state.setActive };
  return {
    useAuth: () => ({ isSignedIn: true, userId: "user_me", orgId: state.orgId }),
    useUser: () => ({ user: state.loaded ? user : undefined }),
    useClerk: () => clerk,
  };
});
vi.mock("@/lib/open-page", () => ({ reloadPage: state.reloadPage }));
const router = { replace: state.replace };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => state.path }));
vi.mock("convex/react", () => ({ useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }), useQuery: () => state.org }));

const answers = (...data: unknown[]): Ask => async () => ({ data, total_count: data.length });
const never: Ask = () => new Promise(() => {});
/** What Clerk's request does in a browser that is offline: it reads a list out of no answer at all, and throws. */
const offline: Ask = async () => {
  throw new TypeError("Cannot destructure property 'data' of undefined");
};
/** An answer that comes when it is let go. */
function later(...data: unknown[]) {
  let letGo = () => {};
  const waiting = new Promise<void>((resolve) => { letGo = resolve; });
  return { ask: (async () => { await waiting; return { data }; }) as Ask, come: async () => act(async () => letGo()) };
}

beforeEach(() => {
  Object.assign(state, { orgId: null, path: "/dashboard", org: null, memberships: answers(), invitations: answers(), loaded: true, asked: 0, userId: "user_me", held: [] });
  state.reloadPage.mockReset();
  state.setActive.mockReset().mockResolvedValue(undefined);
  state.replace.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

const guard = () => <DashboardGuard><p>The page</p></DashboardGuard>;
/** Drawn, with every answer that comes at once already in. */
const show = async () => {
  const view = render(guard());
  await act(async () => undefined);
  return view;
};
const after = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const member = (id: string, name: string) => ({ id: `mem_${id}`, organization: { id, name } });
const invitation = (id: string, name: string) => ({ id: `inv_${id}`, publicOrganizationData: { id, name }, accept: vi.fn(async () => undefined) });
const button = (name: string) => screen.queryByRole("button", { name });
const COULD_NOT = "We could not check whether you already have a workspace, or have been invited to one. If you already have a workspace, press Try again.";

it("someone new, with nothing to open or join, goes to onboarding as before", async () => {
  const { rerender } = await show();
  expect(state.replace).toHaveBeenCalledWith("/dashboard/onboarding");
  state.path = "/dashboard/onboarding";
  // Making their workspace puts them in Clerk's list before it is open: onboarding is not interrupted.
  state.memberships = answers(member("org_new", "Mine"));
  rerender(guard());
  await act(async () => undefined);
  expect(screen.getByText("The page")).toBeInTheDocument();
  expect(state.setActive).not.toHaveBeenCalled();
});

it("opens the one workspace they belong to by itself, and waits for the server instead of offering onboarding", async () => {
  vi.useFakeTimers();
  state.memberships = answers(member("org_a", "Reyes Realty"));
  const { rerender } = await show();
  expect(state.setActive).toHaveBeenCalledTimes(1);
  expect(state.setActive).toHaveBeenCalledWith({ organization: "org_a" });
  state.orgId = "org_a";
  rerender(guard());
  expect(screen.getByRole("status")).toHaveTextContent("Loading your workspace…");
  expect(state.replace).not.toHaveBeenCalled();
  state.org = { _id: "o", ownerId: "someone" };
  rerender(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
  await after(20_000);
  expect(state.replace).not.toHaveBeenCalled();
});

it("a workspace the server never hears of still reaches onboarding, after a while", async () => {
  vi.useFakeTimers();
  state.memberships = answers(member("org_a", "Reyes Realty"));
  const { rerender } = await show();
  state.orgId = "org_a";
  rerender(guard());
  expect(state.replace).not.toHaveBeenCalled();
  await after(10_000);
  expect(state.replace).toHaveBeenCalledWith("/dashboard/onboarding");
});

it("an invited person is offered to join, right where sign-up leaves them, and joins before it opens", async () => {
  state.path = "/dashboard/onboarding";
  const invited = invitation("org_a", "Reyes Realty");
  state.invitations = answers(invited);
  await show();
  expect(screen.queryByText("The page")).toBeNull();
  fireEvent.click(button("Join Reyes Realty")!);
  expect(button("Joining…")).toBeDisabled();
  await waitFor(() => expect(state.setActive).toHaveBeenCalledWith({ organization: "org_a" }));
  expect(invited.accept.mock.invocationCallOrder[0]).toBeLessThan(state.setActive.mock.invocationCallOrder[0]);
});

it("says so when joining fails, and lets them try again or start their own", async () => {
  state.path = "/dashboard/onboarding";
  const invited = invitation("org_a", "Reyes Realty");
  invited.accept.mockRejectedValueOnce(new Error("no"));
  state.invitations = answers(invited);
  await show();
  fireEvent.click(button("Join Reyes Realty")!);
  expect(await screen.findByRole("alert")).toHaveTextContent("The workspace could not be opened. Please try again.");
  expect(state.setActive).not.toHaveBeenCalled();
  fireEvent.click(button("Start a new workspace instead")!);
  expect(await screen.findByText("The page")).toBeInTheDocument();
});

it("joined but not opened: trying again opens it, and does not use the invitation twice", async () => {
  const invited = invitation("org_a", "Reyes Realty");
  invited.accept.mockResolvedValueOnce(undefined).mockRejectedValue(new Error("already accepted"));
  state.invitations = answers(invited);
  state.setActive.mockRejectedValueOnce(new Error("offline"));
  await show();
  fireEvent.click(button("Join Reyes Realty")!);
  expect(await screen.findByRole("alert")).toHaveTextContent("The workspace could not be opened. Please try again.");
  fireEvent.click(button("Join Reyes Realty")!);
  await waitFor(() => expect(state.setActive).toHaveBeenCalledTimes(2));
  expect(invited.accept).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("with several, asks which one", async () => {
  state.memberships = answers(member("org_a", "Reyes Realty"), member("org_b", "Coast Homes"));
  await show();
  expect(state.setActive).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "Choose a workspace" })).toBeInTheDocument();
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(button("Open Coast Homes")!);
  await waitFor(() => expect(state.setActive).toHaveBeenCalledWith({ organization: "org_b" }));
});

it("an owner whose browser is offline is never sent to make a new one: it says it could not check, and asks again", async () => {
  vi.useFakeTimers();
  Object.assign(state, { memberships: offline, invitations: offline });
  await show();
  expect(screen.getByRole("alert")).toHaveTextContent(COULD_NOT);
  expect(button("Start a new workspace")).toBeNull();
  await after(60_000);
  expect(state.replace).not.toHaveBeenCalled();
  // Back online: their workspace opens, with no page load.
  Object.assign(state, { memberships: answers(member("org_a", "Reyes Realty")), invitations: answers() });
  fireEvent.click(button("Try again")!);
  expect(screen.getByRole("status")).toHaveTextContent("Loading your workspace…");
  await act(async () => undefined);
  expect(state.asked).toBe(2);
  expect(state.reloadPage).not.toHaveBeenCalled();
  expect(state.setActive).toHaveBeenCalledWith({ organization: "org_a" });
  expect(state.replace).not.toHaveBeenCalled();
});

it.each([["none", answers()], ["fail", offline], ["never come", never]])(
  "told they have no workspace, while the sign-in itself came with one: it is theirs, and no new one is offered as if they had none (invitations: %s)",
  async (_, invitations) => {
    vi.useFakeTimers();
    Object.assign(state, { held: [member("org_a", "Reyes Realty")], invitations });
    await show();
    await after(10_000);
    if (button("Open Reyes Realty")) fireEvent.click(button("Open Reyes Realty")!);
    await act(async () => undefined);
    expect(state.setActive).toHaveBeenCalledTimes(1);
    expect(state.setActive).toHaveBeenCalledWith({ organization: "org_a" });
    expect(button("Start a new workspace")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(state.replace).not.toHaveBeenCalled();
  },
);

it("a list that does come is used as it is, not the one the sign-in came with", async () => {
  Object.assign(state, { held: [member("org_old", "Old")], memberships: answers(member("org_a", "Reyes Realty")) });
  await show();
  expect(state.setActive).toHaveBeenCalledTimes(1);
  expect(state.setActive).toHaveBeenCalledWith({ organization: "org_a" });
});

it("what was said about one person is not used for the next", async () => {
  const onNew = vi.fn();
  // Two, so nothing opens by itself.
  state.memberships = answers(member("org_a", "Reyes Realty"), member("org_b", "Coast Homes"));
  const choice = () => <WorkspaceChoice onNew={onNew} onOpening={() => undefined} />;
  const { rerender } = render(choice());
  await act(async () => undefined);
  expect(button("Open Reyes Realty")).toBeInTheDocument();
  const slow = later(member("org_c", "Theirs"), member("org_d", "Theirs too"));
  Object.assign(state, { userId: "user_next", memberships: slow.ask });
  rerender(choice());
  await act(async () => undefined);
  expect(button("Open Reyes Realty")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("Loading your workspace…");
  await slow.come();
  expect(button("Open Theirs")).toBeInTheDocument();
  expect(onNew).not.toHaveBeenCalled();
});

it("an answer with no list in it is not taken for 'none'", async () => {
  state.memberships = async () => null;
  await show();
  expect(screen.getByRole("alert")).toHaveTextContent(COULD_NOT);
  expect(state.replace).not.toHaveBeenCalled();
});

it.each([["their workspaces never come", true], ["the sign-in service itself never loads", false]])(
  "a way on after ten seconds when %s: Try again, and no new workspace for someone who may have one",
  async (_, loaded) => {
    vi.useFakeTimers();
    const slow = later(member("org_a", "Reyes Realty"));
    Object.assign(state, { loaded, memberships: slow.ask });
    const { rerender } = await show();
    await after(9_000);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your workspace…");
    await after(1_000);
    expect(screen.getByRole("alert")).toHaveTextContent(COULD_NOT);
    expect(button("Start a new workspace")).toBeNull();
    fireEvent.click(button("Try again")!);
    expect(state.reloadPage).toHaveBeenCalledTimes(1);
    // The answer still comes: it is used.
    state.loaded = true;
    rerender(guard());
    await slow.come();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(state.setActive).toHaveBeenCalledWith({ organization: "org_a" });
  },
);

it.each([["never come", never, 10_000], ["fail", offline, 0]])("someone known to have no workspace may start one when the invitations %s", async (_, invitations, wait) => {
  vi.useFakeTimers();
  state.invitations = invitations;
  await show();
  await after(wait);
  expect(screen.getByRole("alert").textContent).toBe("We could not check whether you have been invited to a workspace.");
  expect(state.replace).not.toHaveBeenCalled();
  fireEvent.click(button("Start a new workspace")!);
  expect(state.replace).toHaveBeenCalledWith("/dashboard/onboarding");
});

it.each([["never come", never, 10_000], ["fail", offline, 0]])("an owner's workspace can be opened when only the invitations %s", async (_, invitations, wait) => {
  vi.useFakeTimers();
  Object.assign(state, { memberships: answers(member("org_a", "Reyes Realty")), invitations });
  await show();
  await after(wait);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("We could not check whether you have been invited to another one.");
  // Not by itself: there may be an invitation they came for.
  expect(state.setActive).not.toHaveBeenCalled();
  fireEvent.click(button("Open Reyes Realty")!);
  await act(async () => undefined);
  expect(state.setActive).toHaveBeenCalledTimes(1);
});

it("the invitations can be asked for again beside that line; one that is there can then be joined", async () => {
  Object.assign(state, { memberships: answers(member("org_a", "Reyes Realty")), invitations: offline });
  await show();
  expect(button("Try again")).toHaveAccessibleDescription("We could not check whether you have been invited to another one.");
  state.invitations = answers(invitation("org_b", "Coast Homes"));
  fireEvent.click(button("Try again")!);
  await act(async () => undefined);
  expect(button("Join Coast Homes")).toBeInTheDocument();
  expect(button("Open Reyes Realty")).toBeInTheDocument();
  expect(button("Try again")).toBeNull();
  expect(state.setActive).not.toHaveBeenCalled();
});

it("when the invitations never came, trying again loads the page afresh", async () => {
  vi.useFakeTimers();
  Object.assign(state, { memberships: answers(member("org_a", "Reyes Realty")), invitations: never });
  await show();
  await after(10_000);
  fireEvent.click(button("Try again")!);
  expect(state.reloadPage).toHaveBeenCalledTimes(1);
});

it("invitations that fail before the workspaces have answered raise no alarm while those are still waited for", async () => {
  vi.useFakeTimers();
  const slow = later(member("org_a", "Reyes Realty"));
  Object.assign(state, { memberships: slow.ask, invitations: offline });
  await show();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("Loading your workspace…");
  await slow.come();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(button("Open Reyes Realty")).toBeInTheDocument();
});

it("opening failed, then tried again with nothing to join: their workspace opens, and the page is not left loading", async () => {
  Object.assign(state, { memberships: answers(member("org_a", "Reyes Realty")), invitations: offline });
  state.setActive.mockRejectedValueOnce(new Error("offline"));
  await show();
  fireEvent.click(button("Open Reyes Realty")!);
  expect(await screen.findByRole("alert")).toHaveTextContent("The workspace could not be opened. Please try again.");
  state.invitations = answers();
  fireEvent.click(button("Try again")!);
  await act(async () => undefined);
  expect(state.setActive).toHaveBeenCalledTimes(2);
});

it("an invitation answer that comes after they pressed Open does not open it a second time", async () => {
  vi.useFakeTimers();
  const slow = later();
  Object.assign(state, { memberships: answers(member("org_a", "Reyes Realty")), invitations: slow.ask });
  await show();
  await after(10_000);
  state.setActive.mockReturnValue(new Promise(() => {}));
  fireEvent.click(button("Open Reyes Realty")!);
  await slow.come();
  expect(state.setActive).toHaveBeenCalledTimes(1);
});

it("asks the sign-in service once, however often the page is drawn, and never with a workspace open", async () => {
  state.memberships = answers(member("org_a", "Reyes Realty"), member("org_b", "Coast Homes"));
  const { rerender, unmount } = await show();
  for (let at = 0; at < 5; at++) {
    rerender(guard());
    await act(async () => undefined);
  }
  expect(state.asked).toBe(1);
  unmount();
  // Open, whether the server knows it yet or not.
  Object.assign(state, { orgId: "org_a", asked: 0 });
  for (const org of [undefined, null, { _id: "o", ownerId: "user_me" }]) {
    state.org = org;
    const view = await show();
    view.unmount();
  }
  expect(state.asked).toBe(0);
});

it("someone in another person's workspace is never shown its onboarding; the owner is", () => {
  Object.assign(state, { orgId: "org_a", path: "/dashboard/onboarding", org: { _id: "o", ownerId: "someone" } });
  const { rerender } = render(guard());
  expect(screen.queryByText("The page")).toBeNull();
  expect(state.replace).toHaveBeenCalledWith("/dashboard");
  state.org = { _id: "o", ownerId: "user_me" };
  rerender(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
});
