import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The moments between screens: the waiting state everyone sees first, and the messages for a session that could not
 * be checked. Their words and roles are pinned by workspace-choice and dashboard-guard-welcome; this pins their look.
 */

const state = vi.hoisted(() => ({
  auth: { isAuthenticated: true, isLoading: true },
  mode: "loading" as "loading" | "in" | "out",
  replace: vi.fn(),
}));
vi.mock("@clerk/nextjs", () => {
  const user = {
    id: "user_me",
    organizationMemberships: [],
    // The lists never come back, so the workspace choice keeps waiting.
    getOrganizationMemberships: () => new Promise(() => {}),
    getOrganizationInvitations: () => new Promise(() => {}),
  };
  const clerk = { user, setActive: vi.fn() };
  const signedIn = { user };
  return { useAuth: () => ({ isSignedIn: true, userId: "user_me", orgId: "org_a" }), useUser: () => signedIn, useClerk: () => clerk };
});
const router = { replace: state.replace };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/dashboard" }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => state.auth,
  useQuery: () => undefined,
  AuthLoading: ({ children }: { children: React.ReactNode }) => (state.mode === "loading" ? children : null),
  Authenticated: ({ children }: { children: React.ReactNode }) => (state.mode === "in" ? children : null),
  Unauthenticated: ({ children }: { children: React.ReactNode }) => (state.mode === "out" ? children : null),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

import { DashboardGuard } from "@/components/dashboard/dashboard-guard";
import { WorkspaceChoice } from "@/components/dashboard/workspace-choice";
import { AuthenticatedContent } from "@/components/providers/authenticated-content";
import GlobalError from "@/app/global-error";

beforeEach(() => {
  state.auth = { isAuthenticated: true, isLoading: true };
  state.mode = "loading";
});
afterEach(cleanup);

/** The calm waiting state: the same words, alone in their status, in the display face, beside ornament only for the eye. */
function expectWaiting(words: string) {
  const status = screen.getByRole("status");
  expect(status.textContent?.trim()).toBe(words);
  expect(status).toHaveAttribute("data-waiting");
  expect(screen.getByText(words).className).toContain("font-display");
  const monogram = status.querySelector("svg");
  expect(monogram?.closest('[aria-hidden="true"]')).not.toBeNull();
  const rule = status.querySelector(".rule-breathe");
  expect(rule?.closest('[aria-hidden="true"]')).not.toBeNull();
}

/** A problem on a paper card, its words unchanged and still an alert. */
function expectProblemCard(words: string) {
  const alert = screen.getByRole("alert");
  expect(alert).toHaveAttribute("data-problem-card");
  expect(alert.textContent).toBe(words);
}

describe("waiting for the workspace", () => {
  it("the dashboard's first moment is a calm, centred waiting state", () => {
    render(<DashboardGuard><p>The page</p></DashboardGuard>);
    expectWaiting("Loading your workspace…");
  });

  it("so is the wait while the workspaces they belong to are asked for", async () => {
    render(<WorkspaceChoice onNew={vi.fn()} onOpening={vi.fn()} />);
    await act(async () => undefined);
    expectWaiting("Loading your workspace…");
  });

  it("and the wait while a session is checked", () => {
    render(<AuthenticatedContent><p>Inside</p></AuthenticatedContent>);
    expectWaiting("Verifying your session…");
  });
});

describe("a session that could not be checked", () => {
  it("the dashboard says so on a paper card, in the same words", () => {
    state.auth = { isAuthenticated: false, isLoading: false };
    render(<DashboardGuard><p>The page</p></DashboardGuard>);
    expectProblemCard(
      "Your workspace session could not be verified. Sign out and sign in again; if this continues, check the Clerk integration on the backend.",
    );
  });

  it("so does a page behind a session check, with its way back to sign in", () => {
    state.mode = "out";
    render(<AuthenticatedContent><p>Inside</p></AuthenticatedContent>);
    expectProblemCard("Your workspace session could not be verified.Sign in again");
    expect(screen.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/sign-in");
  });
});

describe("the page shown when everything else fails", () => {
  it("keeps its words and its one button, on a paper card with the monogram for the eye", () => {
    const reset = vi.fn();
    vi.spyOn(console, "error").mockImplementation(() => {}); // an <html> inside the test's <div>
    render(<GlobalError error={new Error("boom")} reset={reset} />);
    expect(screen.getByRole("heading", { name: "Something went wrong!" })).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((one) => one.textContent)).toEqual(["Try again"]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector("[data-problem-card]")).not.toBeNull();
    expect(document.body.querySelector("svg")?.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});
