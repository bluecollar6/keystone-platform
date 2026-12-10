import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// The contact page's Activity: finished sentences in date order, bounded, and only this workspace's own contact.

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 9, 12);

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "act-a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "act-b" });
  const contactId = await createTestContact(t, orgA, { primaryName: "Dana", primaryEmail: "dana@example.test" });
  const theirs = await createTestContact(t, orgB, { primaryName: "Theirs", primaryEmail: "theirs@example.test" });
  const listing = (organizationId: Id<"organizations">, address: string) =>
    t.run((ctx) => ctx.db.insert("listings", { organizationId, mlsId: address, address, price: 1, mlsStatus: "active", lastSyncedAt: 1 }));
  const log = (
    activityType: Doc<"contactActivity">["activityType"],
    timestamp: number,
    metadata?: unknown,
    to: { organizationId: Id<"organizations">; contactId: Id<"contacts"> } = { organizationId: orgA, contactId },
  ) => t.run((ctx) => ctx.db.insert("contactActivity", { ...to, activityType, timestamp, sessionId: "secret-session", metadata }));
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
  const read = (limit?: number) => asA.query(api.contactActivity.listByContact, { contactId, ...(limit !== undefined ? { limit } : {}) });
  return { t, orgA, orgB, contactId, theirs, listing, log, asA, asB, read };
}

describe("contactActivity.listByContact", () => {
  it("says each kind in plain words, newest first by when it happened, not by when it was written down", async () => {
    const { orgA, listing, log, read } = await setup();
    const home = await listing(orgA, "48 Heron Lane");
    await log("qr_scan", NOW - 1 * DAY, { qrCode: "abc" });
    await log("listing_view", NOW - 6 * DAY, { listingId: home });
    await log("favorite", NOW - 5 * DAY, { listingId: home, action: "add" });
    await log("favorite", NOW - 4 * DAY, { listingId: home, action: "remove" });
    await log("showing_request", NOW - 3 * DAY, { listingId: home });
    await log("search", NOW - 2 * DAY, { criteria: {} });
    await log("open_house_visit", NOW, { propertyAddress: "7 Egret Court" });
    await log("page_view", NOW - 7 * DAY);
    expect((await read()).items.map((item) => item.text)).toEqual([
      "Signed in online at your open house at 7 Egret Court",
      "Scanned one of your QR codes",
      "Searched homes on your website",
      "Asked to see 48 Heron Lane",
      "Removed 48 Heron Lane from saved homes",
      "Saved 48 Heron Lane",
      "Looked at 48 Heron Lane",
      "Opened a page on your website",
    ]);
  });

  it("leaves out opened emails and paper visits, and forty opens of one email never crowd the rest out", async () => {
    const { log, read } = await setup();
    await log("listing_view", NOW - 30 * DAY);
    for (let at = 0; at < 40; at++) await log(at % 2 ? "email_open" : "email_click", NOW - at);
    await log("open_house_paper_sign_in", NOW, { address: "31 Sandpiper Drive" });
    expect(await read()).toMatchObject({ items: [{ text: "Looked at a home" }], more: false });
  });

  it("gives finished fields only, and takes no address from the browser or from another workspace's listing", async () => {
    const { orgB, listing, log, read } = await setup();
    const foreign = await listing(orgB, "9 Their Street");
    await log("listing_view", NOW, { listingId: foreign, address: "<b>made up</b>", price: 5 });
    await log("listing_view", NOW - 1, { listingId: "not-an-id", address: "made up" });
    await log("listing_view", NOW - 2, "just text");
    const { items } = await read();
    expect(items.map((item) => item.text)).toEqual(["Looked at a home", "Looked at a home", "Looked at a home"]);
    for (const item of items) expect(Object.keys(item).sort()).toEqual(["_id", "at", "text"]);
    expect(JSON.stringify(items)).not.toMatch(/secret-session|made up|Their Street/);
  });

  it("shows 20 at first, never more than 100 or fewer than 1 whatever is asked, and says when there are older ones", async () => {
    const { log, read } = await setup();
    for (let at = 0; at < 105; at++) await log(at % 2 ? "search" : "page_view", NOW - at);
    expect((await read()).items).toHaveLength(20);
    expect((await read()).more).toBe(true);
    expect((await read(5_000)).items).toHaveLength(100);
    expect((await read(5_000)).more).toBe(true);
    for (const odd of [0, -3]) expect((await read(odd)).items).toHaveLength(1);
    expect((await read(2.9)).items).toHaveLength(2);
  });

  it("exactly twenty: nothing older is promised", async () => {
    const { log, read } = await setup();
    for (let at = 0; at < 20; at++) await log("search", NOW - at);
    expect((await read()).more).toBe(false);
  });

  it("gives nothing for another workspace's contact, a deleted one, or a row another workspace wrote on this contact", async () => {
    const { t, orgB, contactId, theirs, log, asA, asB, read } = await setup();
    await log("search", NOW);
    await log("search", NOW, undefined, { organizationId: orgB, contactId: theirs });
    expect(await asB.query(api.contactActivity.listByContact, { contactId })).toEqual({ items: [], more: false });
    expect(await asA.query(api.contactActivity.listByContact, { contactId: theirs })).toEqual({ items: [], more: false });
    await log("qr_scan", NOW + 1, undefined, { organizationId: orgB, contactId });
    expect((await read()).items.map((item) => item.text)).toEqual(["Searched homes on your website"]);
    await expect(t.query(api.contactActivity.listByContact, { contactId })).rejects.toThrow();
    await t.run((ctx) => ctx.db.patch(contactId, { deletedAt: NOW }));
    expect(await read()).toEqual({ items: [], more: false });
  });
});
