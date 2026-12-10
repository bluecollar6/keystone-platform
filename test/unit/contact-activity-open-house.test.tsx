import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ContactDetails } from "@/components/dashboard/contact-details";
import type { Id } from "../../convex/_generated/dataModel";

// A visit typed in from a paper open house sheet: on the contact's page under Open houses, never again in Activity.

type Visit = { _id: string; propertyId: string; address: string; archived: boolean; visitedOn: string; day: string };
const state = vi.hoisted(() => ({
  development: true,
  visits: { visits: [] as Visit[], more: false },
  activity: { items: [{ _id: "a2", at: Date.parse("2026-12-10T12:00:00Z"), text: "Looked at 48 Heron Lane" }], more: false },
}));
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
    if (name === "openHouseVisits:forContact") return state.visits;
    if (name === "contactActivity:listByContact") return state.activity;
    return [];
  },
}));
afterEach(() => {
  cleanup();
  state.development = true;
  state.visits = { visits: [], more: false };
});

it("a paper visit is said once, under Open houses; Activity says the rest", () => {
  state.visits = { visits: [{ _id: "v1", propertyId: "p1", address: "31 Sandpiper Drive", archived: false, visitedOn: "2026-12-12", day: "Saturday, December 12, 2026" }], more: false };
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  const tab = screen.getByRole("tab", { name: "Activity" });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
  expect(within(screen.getByRole("list", { name: "Activity, newest first" })).getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByText("Looked at 48 Heron Lane")).toBeInTheDocument();
  expect(screen.getAllByText(/31 Sandpiper Drive/)).toHaveLength(1);
});

it("with the development switch off (as the site runs today), the contact page has no Activity tab at all", () => {
  state.development = false;
  render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
  expect(screen.queryByRole("tab", { name: "Activity" })).toBeNull();
  expect(screen.queryByText(/open house visit/)).toBeNull();
});

describe("A14: the open houses this person came to, on the contact's main page", () => {
  const visit = (n: number, address: string, day: string, archived = false): Visit => ({
    _id: `v${n}`, propertyId: `p${n}`, address, archived, visitedOn: "2026-12-12", day,
  });

  it("shows on the main page (no tab, the switch off as the site runs), each house a link to its open house tool", () => {
    state.development = false;
    state.visits = { visits: [visit(1, "48 Heron Lane", "Saturday, December 12, 2026"), visit(2, "7 Egret Court", "Sunday, November 8, 2026", true)], more: false };
    render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
    const block = screen.getByRole("region", { name: "Open houses" });
    expect(within(block).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Came to an open house: 48 Heron Lane, Saturday, December 12, 2026",
      "Came to an open house: 7 Egret Court, Sunday, November 8, 2026 (archived house)",
    ]);
    expect(within(block).getByRole("link", { name: "48 Heron Lane" })).toHaveAttribute("href", "/dashboard/properties/p1?show=openHouse");
    expect(within(block).queryByRole("button")).toBeNull();
  });

  it("the newest three first, then a button for the rest; past twenty it says where the older ones are", () => {
    state.visits = { visits: Array.from({ length: 20 }, (_, i) => visit(i, `${i + 1} Palm Way`, "a day")), more: true };
    render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
    const block = screen.getByRole("region", { name: "Open houses" });
    expect(within(block).getAllByRole("listitem")).toHaveLength(3);
    // Past twenty there are older ones too, so the button does not call these "the other" visits.
    fireEvent.click(within(block).getByRole("button", { name: "Show 17 more" }));
    expect(within(block).getAllByRole("listitem")).toHaveLength(20);
    expect(within(block).getByText("These are the newest 20; older visits are on each house's list.")).toBeInTheDocument();
  });

  it("up to twenty, the button names the rest as the other visits (one: the other visit)", () => {
    state.visits = { visits: Array.from({ length: 5 }, (_, i) => visit(i, `${i + 1} Palm Way`, "a day")), more: false };
    const { unmount } = render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
    fireEvent.click(within(screen.getByRole("region", { name: "Open houses" })).getByRole("button", { name: "Show the other 2 visits" }));
    expect(screen.queryByText(/older visits/)).toBeNull();
    unmount();
    state.visits = { visits: Array.from({ length: 4 }, (_, i) => visit(i, `${i + 1} Palm Way`, "a day")), more: false };
    render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
    expect(within(screen.getByRole("region", { name: "Open houses" })).getByRole("button", { name: "Show the other visit" })).toBeInTheDocument();
  });

  it("nothing at all for a contact who came to none", () => {
    render(<ContactDetails contactId={"contact" as Id<"contacts">} />);
    expect(screen.queryByRole("region", { name: "Open houses" })).toBeNull();
    expect(screen.queryByText(/Came to an open house/)).toBeNull();
  });
});
