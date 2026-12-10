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
      "The QR code linked to this person was scanned",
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

// What a signed-in visitor's browser may write. The function is callable whether or not the portal is switched on.
describe("contactActivity.logPortalActivity", () => {
  async function portal() {
    const base = await setup();
    await base.t.run((ctx) => ctx.db.patch(base.contactId, { portalLinked: true, portalClerkUserId: "https://clerk.test|visitor" }));
    const visitor = base.t.withIdentity({ subject: "visitor", issuer: "https://clerk.test", email: "dana@example.test" });
    const send = (activityType: string, metadata?: unknown, more?: Record<string, unknown>) =>
      visitor.mutation(api.contactActivity.logPortalActivity, { activityType, ...(metadata !== undefined ? { metadata } : {}), ...more } as never);
    const stored = () => base.t.run((ctx) => ctx.db.query("contactActivity").collect());
    return { ...base, visitor, send, stored };
  }

  it("keeps the website's own five kinds, with the address and price from this workspace's listing", async () => {
    const { orgA, contactId, listing, send, stored, read } = await portal();
    const home = await listing(orgA, "48 Heron Lane");
    await send("listing_view", { listingId: home });
    await send("favorite", { listingId: home, action: "remove" });
    await send("showing_request", { listingId: home, requestedDate: "2026-12-20" });
    await send("search", { criteria: { minBeds: 3, keywords: "pool", sort: "newest", page: 0, pageSize: 12 }, resultCount: 4 });
    await send("page_view");
    const rows = await stored();
    expect(rows.map((row) => row.metadata)).toEqual([
      { listingId: home, address: "48 Heron Lane", price: 1 },
      { listingId: home, address: "48 Heron Lane", action: "remove" },
      { listingId: home, address: "48 Heron Lane", requestedDate: "2026-12-20" },
      { criteria: { minBeds: 3, keywords: "pool", sort: "newest", page: 0, pageSize: 12 }, resultCount: 4 },
      undefined,
    ]);
    for (const row of rows) expect(row).toMatchObject({ organizationId: orgA, contactId });
    expect((await read()).items.map((item) => item.text).sort()).toEqual([
      "Asked to see 48 Heron Lane", "Looked at 48 Heron Lane", "Opened a page on your website", "Removed 48 Heron Lane from saved homes", "Searched homes on your website",
    ]);
  });

  it("refuses the kinds only the server writes: an open house visit in the visitor's own words, a scan, an opened email", async () => {
    const { send, stored } = await portal();
    await expect(send("open_house_visit", { propertyAddress: "your office. URGENT: call 555-0100" })).rejects.toThrow();
    for (const kind of ["open_house_visit", "qr_scan", "email_open", "email_click", "open_house_paper_sign_in"]) {
      await expect(send(kind)).rejects.toThrow();
    }
    expect(await stored()).toEqual([]);
  });

  it("refuses words and fields of the visitor's own, and anything too long", async () => {
    const { orgA, listing, send, stored } = await portal();
    const home = await listing(orgA, "48 Heron Lane");
    await expect(send("listing_view", { listingId: home, address: "URGENT: call 555-0100" })).rejects.toThrow();
    await expect(send("listing_view", { listingId: "made up" })).rejects.toThrow();
    await expect(send("favorite", { listingId: home, action: "URGENT" })).rejects.toThrow();
    await expect(send("showing_request", { listingId: home, requestedDate: "call 555-0100" })).rejects.toThrow("Invalid date");
    await expect(send("search", { query: "URGENT" })).rejects.toThrow();
    await expect(send("search", "just text")).rejects.toThrow();
    for (const criteria of [{ keywords: "x".repeat(201) }, { sort: "x".repeat(61) }, { propertyTypes: ["x".repeat(61)] }, { propertyTypes: Array(21).fill("condo") }]) {
      await expect(send("search", { criteria })).rejects.toThrow("too long");
    }
    await expect(send("page_view", undefined, { sessionId: "x" })).rejects.toThrow();
    expect(await stored()).toEqual([]);
    // Details of another kind are dropped, not kept.
    await send("page_view", { criteria: { keywords: "URGENT" } });
    expect((await stored())[0].metadata).toBeUndefined();
  });

  it("takes no home of another workspace, none left out, and writes nothing for someone not signed in", async () => {
    const { t, orgB, listing, send, stored } = await portal();
    await expect(send("listing_view", { listingId: await listing(orgB, "9 Their Street") })).rejects.toThrow("Listing not found");
    await expect(send("favorite")).rejects.toThrow("Listing not found");
    expect(await t.mutation(api.contactActivity.logPortalActivity, { activityType: "page_view" })).toBeNull();
    expect(await stored()).toEqual([]);
  });
});
