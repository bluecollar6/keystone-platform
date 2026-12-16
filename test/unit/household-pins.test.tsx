import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { ContactDetails } from "@/components/dashboard/contact-details";
import { ContactForm } from "@/components/dashboard/contact-form";
import type { Id } from "../../convex/_generated/dataModel";

/**
 * A household of more than two is new; a contact with no household member, or with one, is shown and edited word for
 * word as before it. The pages below were written out before any of it was built (test/unit/__pins__), with the tabs
 * on and off; the only thing added since for one member is the block that adds more (marked data-household-more).
 */

const state = vi.hoisted(() => ({ on: [] as string[], contact: {} as Record<string, unknown> }));
vi.mock("@/lib/feature-readiness", () => ({ developmentFeaturesEnabled: false, featureOn: (key: string) => state.on.includes(key) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "member" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@/components/dashboard/verification-badges", () => ({ VerificationBadges: () => null }));
vi.mock("@/components/dashboard/contact-activity", () => ({ ContactActivity: () => <p>Their activity</p> }));
vi.mock("@/components/dashboard/communication-timeline", () => ({ CommunicationTimeline: () => <p>Timeline</p> }));
const BASE = {
  _id: "contact", primaryName: "Maria Alvarez", primaryEmail: "maria@example.test", primaryPhone: "(239) 555-0100", createdAt: 1, tags: ["SOI"],
  mailingAddress: { street: "1 Main Street", city: "Sampletown", state: "NY", zip: "10001" }, source: "referral",
};
const ONE = { spouseName: "Tom Alvarez", spouseEmail: "tom@example.test", spousePhone: "(239) 555-0101" };
vi.mock("@/hooks/use-authed-query", () => ({
  useAuthedQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "contacts:get") return { ...BASE, ...state.contact };
    if (name === "transactions:forContact") return { deals: [], more: false };
    if (name === "dealPeople:forContact") return { rows: [], more: false };
    if (name === "communicationLog:recentNotes") return [];
    if (name === "organizations:getCurrent") return { ownerId: "owner" };
    if (name === "users:getCurrent") return { role: "agent" };
    if (name === "emailOptOut:forContact") return { unsubscribed: false, since: null, records: [] };
    if (name === "openHouseVisits:forContact") return { visits: [], more: false };
    if (name === "consent:forContact") return { status: "none", since: null, blockedReason: "Not yet.", records: [] };
    if (name === "tags:list") return { tags: [] };
    return [];
  },
}));
afterEach(() => {
  cleanup();
  state.on = [];
  state.contact = {};
});

/** The page as written out, less the ids made afresh at each drawing and what was added for more members. */
function written(root: HTMLElement) {
  const copy = root.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("[data-household-more]").forEach((added) => added.remove());
  return copy.innerHTML.replace(/base-ui-_r_[a-z0-9]+_/g, "base-ui-id").replace(/_r_[a-z0-9]+_/g, "react-id").replace(/«r[^»]*»/g, "react-id");
}

const id = "contact" as Id<"contacts">;
for (const [members, household] of [["none", {}], ["one", ONE]] as const) {
  for (const tabs of [false, true]) {
    it(`the contact page with ${members} household member, tabs ${tabs ? "on" : "off"}, is as it was`, async () => {
      state.on = tabs ? ["contactTabs"] : [];
      state.contact = household;
      const { container } = render(<ContactDetails contactId={id} />);
      await expect(written(container)).toMatchFileSnapshot(`./__pins__/household-page-${members}-tabs-${tabs ? "on" : "off"}.html`);
    });
  }
  it(`Edit contact with ${members} household member is as it was`, async () => {
    const { container } = render(<ContactForm contact={{ ...BASE, ...household, _id: id, source: "referral" }} />);
    await expect(written(container)).toMatchFileSnapshot(`./__pins__/household-form-${members}.html`);
  });
}
it("a new contact's form is as it was", async () => {
  const { container } = render(<ContactForm />);
  await expect(written(container)).toMatchFileSnapshot("./__pins__/household-form-new.html");
});
