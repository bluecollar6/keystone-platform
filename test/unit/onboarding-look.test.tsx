import { act, cleanup, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OnboardingPage from "@/app/(dashboard)/dashboard/onboarding/page";
import { PLATFORM_NAME } from "@/lib/constants";

/**
 * How the first-run screen looks. What it says and does is pinned by beta-onboarding and onboarding-welcome-prefill;
 * this pins the card it sits on, its one heading, and that waiting never changes the card's size.
 */

const state = vi.hoisted(() => ({
  loaded: true,
  org: undefined as unknown,
  me: undefined as unknown,
}));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ isLoaded: state.loaded, isSignedIn: true, user: { fullName: "Pat Morgan", primaryPhoneNumber: null } }),
  useOrganization: () => ({ organization: { name: "Reyes Realty" }, isLoaded: true }),
  useOrganizationList: () => ({ isLoaded: true }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: true }),
  useQuery: (ref: unknown, args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref as never);
    if (name === "organizations:getCurrentOrNull") return state.org;
    if (name === "users:getCurrent") return state.me;
    return undefined;
  },
  useMutation: () => async () => null,
}));

// Someone brand new: no workspace row yet, so the question is ready at once.
beforeEach(() => Object.assign(state, { loaded: true, org: null, me: undefined }));
afterEach(cleanup);

const owes = { _id: "o", name: "Reyes Realty", ownerId: "user_me", subdomain: "reyes" };
const show = async () => {
  const view = render(<OnboardingPage />);
  await act(async () => undefined);
  return view;
};

describe("the welcome question", () => {
  it("sits on one paper card, under its one h1, with the monogram above only for the eye", async () => {
    await show();
    const card = document.querySelector("[data-welcome-card]");
    expect(card).not.toBeNull();
    expect(screen.getAllByRole("heading").map((one) => `${one.tagName} ${one.textContent}`)).toEqual([`H1 Welcome to ${PLATFORM_NAME}!`]);
    expect(card).toContainElement(screen.getByRole("heading", { level: 1 }));
    expect(card?.querySelector("svg")).toBeNull();
    const monogram = document.querySelector("[data-welcome-monogram]");
    expect(monogram?.getAttribute("aria-hidden")).toBe("true");
    expect(monogram?.querySelector("svg")).not.toBeNull();
  });

  it("puts the name box first, and the one button to press inside the same card", async () => {
    await show();
    const card = document.querySelector("[data-welcome-card]")!;
    expect(document.activeElement).toBe(screen.getByLabelText("Your name"));
    expect(card).toContainElement(screen.getByLabelText("Your name"));
    expect(screen.getAllByRole("button").map((one) => one.textContent)).toEqual(["Open my workspace"]);
    expect(card).toContainElement(screen.getByRole("button", { name: "Open my workspace" }));
  });

  it("does not change the card's size while it gets their details: the button keeps one fixed size", async () => {
    await show();
    const ready = screen.getByRole("button", { name: "Open my workspace" }).className;
    cleanup();
    state.org = owes; // their workspace is known, their own record is not back yet
    await show();
    const waiting = screen.getByRole("button", { name: "Getting your details…" });
    expect(waiting.className).toBe(ready);
    expect(ready).toMatch(/\bh-12\b/);
    expect(ready).toMatch(/\bw-full\b/);
    expect(ready).toMatch(/\bwhitespace-nowrap\b/);
  });
});

describe("around it", () => {
  it("waits for the sign-in service with the calm waiting state, in the same words", async () => {
    state.loaded = false;
    await show();
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("data-waiting");
    expect(status.textContent?.trim()).toBe("Loading...");
  });

  it("someone who already answered sees the suggestions as paper cards, the same titles and links", async () => {
    state.org = { ...owes, onboardingCompletedAt: 1 };
    await show();
    const cards = [...document.querySelectorAll("a[data-action-card]")];
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.map((one) => [one.textContent, one.getAttribute("href")])).toContainEqual(["Add your first contact", "/dashboard/contacts"]);
    for (const one of cards) expect(one.querySelector('[aria-hidden="true"] svg, svg[aria-hidden="true"]')).not.toBeNull();
  });
});
