import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DashboardGuard } from "@/components/dashboard/dashboard-guard";

/** Signed in with no workspace open: what they belong to or are invited to comes before making a new one. */

const list = (data: unknown[] = [], more = {}) => ({ data, isLoading: false, isError: false, revalidate: vi.fn(async () => undefined), ...more });
const state = vi.hoisted(() => ({
  orgId: null as string | null,
  path: "/dashboard",
  org: null as unknown,
  memberships: {} as Record<string, unknown>,
  invitations: {} as Record<string, unknown>,
  setActive: vi.fn(),
  replace: vi.fn(),
  /** Whether the sign-in service has loaded at all. */
  loaded: true,
  openPage: vi.fn(),
}));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isSignedIn: true, userId: "user_me", orgId: state.orgId }),
  useOrganizationList: () => ({ isLoaded: state.loaded, setActive: state.setActive, userMemberships: state.memberships, userInvitations: state.invitations }),
}));
vi.mock("@/lib/open-page", () => ({ openPage: state.openPage }));
const router = { replace: state.replace };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => state.path }));
vi.mock("convex/react", () => ({ useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }), useQuery: () => state.org }));

beforeEach(() => {
  Object.assign(state, { orgId: null, path: "/dashboard", org: null, memberships: list(), invitations: list(), loaded: true });
  state.openPage.mockReset();
  state.setActive.mockReset().mockResolvedValue(undefined);
  state.replace.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const guard = () => <DashboardGuard><p>The page</p></DashboardGuard>;
const member = (id: string, name: string) => ({ id: `mem_${id}`, organization: { id, name } });
const invitation = (id: string, name: string) => ({ id: `inv_${id}`, publicOrganizationData: { id, name }, accept: vi.fn(async () => undefined) });

it("someone new, with nothing to open or join, goes to onboarding as before", async () => {
  const { rerender } = render(guard());
  await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/dashboard/onboarding"));
  state.path = "/dashboard/onboarding";
  rerender(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
  // Making their workspace puts them in Clerk's list before it is open: onboarding is not interrupted.
  state.memberships = list([member("org_new", "Mine")]);
  rerender(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
  expect(state.setActive).not.toHaveBeenCalled();
});

it("opens the one workspace they belong to by itself, and waits for the server instead of offering onboarding", async () => {
  vi.useFakeTimers();
  state.memberships = list([member("org_a", "Reyes Realty")]);
  const { rerender } = render(guard());
  await act(async () => undefined);
  expect(state.setActive).toHaveBeenCalledTimes(1);
  expect(state.setActive).toHaveBeenCalledWith({ organization: "org_a" });
  state.orgId = "org_a";
  rerender(guard());
  expect(screen.getByRole("status")).toHaveTextContent("Loading your workspace…");
  expect(state.replace).not.toHaveBeenCalled();
  state.org = { _id: "o", ownerId: "someone" };
  rerender(guard());
  expect(screen.getByText("The page")).toBeInTheDocument();
  await act(async () => void vi.advanceTimersByTime(20_000));
  expect(state.replace).not.toHaveBeenCalled();
});

it("a workspace the server never hears of still reaches onboarding, after a while", async () => {
  vi.useFakeTimers();
  state.memberships = list([member("org_a", "Reyes Realty")]);
  const { rerender } = render(guard());
  await act(async () => undefined);
  state.orgId = "org_a";
  rerender(guard());
  expect(state.replace).not.toHaveBeenCalled();
  await act(async () => void vi.advanceTimersByTime(10_000));
  expect(state.replace).toHaveBeenCalledWith("/dashboard/onboarding");
});

it("an invited person is offered to join, right where sign-up leaves them, and joins before it opens", async () => {
  state.path = "/dashboard/onboarding";
  const invited = invitation("org_a", "Reyes Realty");
  state.invitations = list([invited]);
  render(guard());
  expect(screen.queryByText("The page")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Join Reyes Realty" }));
  expect(screen.getByRole("button", { name: "Joining…" })).toBeDisabled();
  await waitFor(() => expect(state.setActive).toHaveBeenCalledWith({ organization: "org_a" }));
  expect(invited.accept.mock.invocationCallOrder[0]).toBeLessThan(state.setActive.mock.invocationCallOrder[0]);
});

it("says so when joining fails, and lets them try again or start their own", async () => {
  state.path = "/dashboard/onboarding";
  const invited = invitation("org_a", "Reyes Realty");
  invited.accept.mockRejectedValueOnce(new Error("no"));
  state.invitations = list([invited]);
  render(guard());
  fireEvent.click(screen.getByRole("button", { name: "Join Reyes Realty" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("The workspace could not be opened. Please try again.");
  expect(state.setActive).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Start a new workspace instead" }));
  expect(await screen.findByText("The page")).toBeInTheDocument();
});

it("joined but not opened: trying again opens it, and does not use the invitation twice", async () => {
  const invited = invitation("org_a", "Reyes Realty");
  invited.accept.mockResolvedValueOnce(undefined).mockRejectedValue(new Error("already accepted"));
  state.invitations = list([invited]);
  state.setActive.mockRejectedValueOnce(new Error("offline"));
  render(guard());
  const join = () => screen.getByRole("button", { name: "Join Reyes Realty" });
  fireEvent.click(join());
  expect(await screen.findByRole("alert")).toHaveTextContent("The workspace could not be opened. Please try again.");
  fireEvent.click(join());
  await waitFor(() => expect(state.setActive).toHaveBeenCalledTimes(2));
  expect(invited.accept).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("with several, asks which one", async () => {
  state.memberships = list([member("org_a", "Reyes Realty"), member("org_b", "Coast Homes")]);
  render(guard());
  expect(state.setActive).not.toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "Choose a workspace" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Open Coast Homes" }));
  await waitFor(() => expect(state.setActive).toHaveBeenCalledWith({ organization: "org_b" }));
});

it("decides nothing while the lists load, and says so when they cannot be read", () => {
  state.memberships = list([], { isLoading: true });
  const { rerender } = render(guard());
  expect(screen.getByRole("status")).toHaveTextContent("Loading your workspace…");
  expect(state.replace).not.toHaveBeenCalled();
  const failed = list([], { isError: true });
  state.memberships = failed;
  rerender(guard());
  expect(screen.getByRole("alert")).toHaveTextContent("We could not check whether you already have a workspace");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(failed.revalidate).toHaveBeenCalled();
  expect(state.replace).not.toHaveBeenCalled();
});

it.each([
  ["the lists never come", true],
  ["the sign-in service itself never loads", false],
])("a way on after ten seconds when %s; an answer that still comes is used", async (_, loaded) => {
  vi.useFakeTimers();
  Object.assign(state, { loaded, memberships: list([], { isLoading: true }), invitations: list([], { isLoading: true }) });
  const { rerender } = render(guard());
  await act(async () => void vi.advanceTimersByTime(9_000));
  expect(screen.getByRole("status")).toHaveTextContent("Loading your workspace…");
  await act(async () => void vi.advanceTimersByTime(1_000));
  expect(screen.getByRole("alert")).toHaveTextContent("We could not check whether you already have a workspace");
  expect(screen.getByRole("button", { name: "Start a new workspace" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(state.openPage).toHaveBeenCalledWith(window.location.pathname);
  Object.assign(state, { loaded: true, memberships: list([member("org_a", "Reyes Realty")]), invitations: list() });
  rerender(guard());
  await act(async () => undefined);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(state.setActive).toHaveBeenCalledWith({ organization: "org_a" });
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
