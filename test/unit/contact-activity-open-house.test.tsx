import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ContactDetails } from "@/components/dashboard/contact-details";
import type { Id } from "../../convex/_generated/dataModel";

// A visit typed in from a paper open house sheet, as the contact's Activity tab shows it: which open house it was.

const state = vi.hoisted(() => ({ development: true }));
vi.mock("@/lib/feature-readiness", () => ({
  get developmentFeaturesEnabled() {
    return state.development;
  },
  featureOn: () => state.development,
}));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/components/dashboard/verification-badges", () => ({ VerificationBadges: () => null }));
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "contacts:get") return { _id: "contact", primaryName: "Helen Parks", createdAt: 1, tags: [] };
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "agent" };
    if (name === "emailOptOut:forContact") return { unsubscribed: false, since: null, records: [] };
    if (name === "consent:forContact") return { status: "none", since: null, blockedReason: "x", records: [] };
    if (name === "contactActivity:listByContact")
      return [
        {
          _id: "a1",
          activityType: "open_house_paper_sign_in",
          timestamp: Date.parse("2026-12-12T12:00:00Z"),
          metadata: { address: "31 Sandpiper Drive", propertyAddress: "31 Sandpiper Drive", via: "paper" },
        },
        { _id: "a2", activityType: "listing_view", timestamp: Date.parse("2026-12-10T12:00:00Z") },
      ];
    return [];
  },
}));
afterEach(() => {
  cleanup();
  state.development = true;
});

it("says which open house a paper visit was, and shows every other kind as before", () => {
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  const tab = screen.getByRole("tab", { name: "Activity" });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
  expect(screen.getByText("open house visit (paper sign-in): 31 Sandpiper Drive")).toBeInTheDocument();
  // The tab capitalizes each word on screen: "Open House Visit (Paper Sign-In): 31 Sandpiper Drive".
  expect(screen.getByText("open house visit (paper sign-in): 31 Sandpiper Drive").className).toContain("capitalize");
  expect(screen.getByText("listing view")).toBeInTheDocument();
});

it("with the development switch off (as the site runs today), the contact page has no Activity tab at all", () => {
  state.development = false;
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(screen.queryByRole("tab", { name: "Activity" })).toBeNull();
  expect(screen.queryByText(/open house visit/)).toBeNull();
});
