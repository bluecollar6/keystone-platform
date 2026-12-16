import type { ChangeEvent } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ContactDetails } from "@/components/dashboard/contact-details";
import type { Id } from "../../convex/_generated/dataModel";

/**
 * The contact page's tabs (hidden, contactTabs): the tab open is in the address (?show=), so Back from a deal opened
 * on the Deals tab lands there; the first tab is called Details; the Timeline gets the person's name and keeps a
 * half-typed call across tabs. With the tabs off the page is as it was, word for word, and the address is never written.
 */

const state = vi.hoisted(() => ({ on: ["contactTabs", "transactions"] as string[], push: vi.fn() }));
vi.mock("@/lib/feature-readiness", () => ({ developmentFeaturesEnabled: false, featureOn: (key: string) => state.on.includes(key) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/components/dashboard/verification-badges", () => ({ VerificationBadges: () => null }));
vi.mock("@/components/dashboard/contact-activity", () => ({ ContactActivity: () => <p>Their activity</p> }));
vi.mock("@/components/dashboard/communication-timeline", () => ({
  CommunicationTimeline: ({ name, draft, onDraft }: { name?: string; draft?: { about: string } | null; onDraft?: (draft: unknown) => void }) => (
    <div>
      <p>Timeline for {name}</p>
      <input
        aria-label="Call words"
        value={draft?.about ?? ""}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onDraft?.({ direction: "outbound", at: "2026-12-09T10:15", about: event.target.value })}
      />
    </div>
  ),
}));
const CONTACT = {
  _id: "contact", primaryName: "Maria Lopez", primaryEmail: "maria@example.test", createdAt: 1, tags: [],
  mailingAddress: { street: "1 Main Street", city: "Sampletown", state: "NY", zip: "10001" },
};
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "contacts:get") return CONTACT;
    if (name === "transactions:forContact") return { deals: [], more: false };
    if (name === "dealPeople:forContact") return { rows: [], more: false };
    if (name === "communicationLog:recentNotes") return [{ _id: "n1", body: "Likes blue", createdAt: 1 }];
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "agent" };
    if (name === "emailOptOut:forContact") return { unsubscribed: false, since: null, records: [] };
    if (name === "openHouseVisits:forContact") return { visits: [], more: false };
    if (name === "consent:forContact") return { status: "none", since: null, blockedReason: "Not yet.", records: [] };
    return [];
  },
}));

let replace: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/contacts/contact?tag=SOI&page=2");
  replace = vi.spyOn(window.history, "replaceState");
});
afterEach(() => {
  cleanup();
  replace.mockRestore();
  vi.restoreAllMocks();
  state.on = ["contactTabs", "transactions"];
});

const id = "contact" as Id<"contacts">;
const tabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent);
const selected = () => screen.getAllByRole("tab").find((tab) => tab.getAttribute("aria-selected") === "true")?.textContent;
const address = () => `${window.location.pathname}${window.location.search}`;
/** The page as written out, less the ids made afresh at each drawing. */
const wordForWord = (root: HTMLElement) => root.innerHTML.replace(/base-ui-_r_[a-z0-9]+_/g, "base-ui-id");

it("the first tab is called Details", () => {
  render(<ContactDetails contactId={id} />);
  expect(tabs()).toEqual(["Details", "Timeline", "Activity", "Deals"]);
  expect(selected()).toBe("Details");
  expect(replace).not.toHaveBeenCalled();
});

it("each tab opened puts itself in the address, keeping the rest of it, and never adds a step to Back", () => {
  const push = vi.spyOn(window.history, "pushState");
  render(<ContactDetails contactId={id} />);
  for (const [tab, show] of [["Timeline", "timeline"], ["Activity", "activity"], ["Deals", "deals"], ["Details", "details"]]) {
    fireEvent.click(screen.getByRole("tab", { name: tab }));
    expect(address()).toBe(`/dashboard/contacts/contact?tag=SOI&page=2&show=${show}`);
  }
  expect(replace).toHaveBeenCalledTimes(4);
  expect(push).not.toHaveBeenCalled();
});

it("See all notes puts the Timeline in the address too", () => {
  render(<ContactDetails contactId={id} />);
  fireEvent.click(screen.getByRole("button", { name: "See all notes" }));
  expect(selected()).toBe("Timeline");
  expect(address()).toBe("/dashboard/contacts/contact?tag=SOI&page=2&show=timeline");
});

it.each([
  ["details", "Details"],
  ["household", "Details"],
  ["timeline", "Timeline"],
  ["activity", "Activity"],
  ["deals", "Deals"],
  ["nonsense", "Details"],
  ["constructor", "Details"],
  [null, "Details"],
])("opened with show=%s it is on %s", (show, tab) => {
  render(<ContactDetails contactId={id} show={show} />);
  expect(selected()).toBe(tab);
  expect(replace).not.toHaveBeenCalled();
});

it("show=deals with Deals switched off opens on the first tab; Back from starting a deal still opens on Deals", () => {
  state.on = ["contactTabs"];
  const view = render(<ContactDetails contactId={id} show="deals" />);
  expect(selected()).toBe("Details");
  view.unmount();
  state.on = ["contactTabs", "transactions"];
  render(<ContactDetails contactId={id} onDeals />);
  expect(selected()).toBe("Deals");
});

it("the Timeline gets the person's name, and a half-typed call is still there after another tab and back", async () => {
  render(<ContactDetails contactId={id} show="timeline" />);
  expect(await screen.findByText("Timeline for Maria Lopez")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Call words"), { target: { value: "Wants to see homes in January" } });
  fireEvent.click(screen.getByRole("tab", { name: "Details" }));
  expect(screen.queryByLabelText("Call words")).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Timeline" }));
  expect(await screen.findByLabelText("Call words")).toHaveValue("Wants to see homes in January");
});

it("with the tabs off the page is word for word as without an address, and the address is never written", () => {
  state.on = ["transactions"];
  const plain = render(<ContactDetails contactId={id} />);
  const before = wordForWord(plain.container);
  plain.unmount();
  for (const show of ["timeline", "deals", "details"]) {
    const view = render(<ContactDetails contactId={id} show={show} />);
    expect(wordForWord(view.container)).toBe(before);
    expect(screen.queryByRole("tablist")).toBeNull();
    view.unmount();
  }
  const back = render(<ContactDetails contactId={id} onDeals />);
  expect(wordForWord(back.container)).toBe(before);
  expect(replace).not.toHaveBeenCalled();
  expect(address()).toBe("/dashboard/contacts/contact?tag=SOI&page=2");
});

