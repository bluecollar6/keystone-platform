import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, openHouseToday } from "./helpers.test";
import * as openHouseModule from "../openHouseSignIn";
import { SIGN_IN_CLOSED, SIGN_IN_MESSAGES } from "../lib/openHouseSignIn";
import * as portalDataModule from "../portalData";
import * as listingsModule from "../listings";
import {
  CONTACT_LIMIT_MESSAGE,
  OPEN_HOUSE_LIMIT_MESSAGE,
  OPEN_HOUSE_SIGN_INS_ACROSS_PER_MINUTE,
  OPEN_HOUSE_SIGN_INS_PER_MINUTE,
  PUBLIC_TOO_LARGE_MESSAGE,
  SEARCH_LIMIT_MESSAGE,
  SEARCH_NOT_RUN_MESSAGE,
  SITE_NOT_SET_UP_MESSAGE,
  submissionLimits,
  visitorLimits,
} from "../lib/publicForms";
// What the public sign-in page imports for its own count (the page cannot load the rate limiter itself).
import { OPEN_HOUSE_LIMIT_MESSAGE as PAGE_LIMIT_MESSAGE, OPEN_HOUSE_SIGN_INS_PER_MINUTE as PAGE_SIGN_INS_PER_MINUTE } from "../lib/openHouseLimits";
import { limitKeyAddress } from "../lib/callerIp";
import { publicListing } from "../lib/publicListing";
import { api, internal } from "../_generated/api";

// Per-IP limits on the public forms and portal search (CLAUDE.md rule 5), through the HTTP routes in http.ts.
// Nothing is sent anywhere: the bot check (Turnstile) is a stubbed fetch.

let turnstile: { success: boolean };
beforeEach(() => {
  // One fixed moment, so no one-minute window rolls over part way through.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-08T10:00:05Z") });
  vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");
  turnstile = { success: true };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: URLSearchParams }) =>
      // Answers for whichever form asked: the token names it ("open-house" or "contact").
      new Response(JSON.stringify({ success: turnstile.success, action: init.body.get("response") }), { status: 200 }),
    ),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type T = ReturnType<typeof createTestConvex>;

const post = (t: Pick<T, "fetch">, path: string, body: unknown, ip = "203.0.113.7") =>
  t.fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });

const openHouse = (t: T, org: Id<"organizations">, code: string) => openHouseToday(t, org, code);

const signIn = (n: number, extra: Record<string, unknown> = {}) => ({
  name: `Visitor ${n}`, email: `visitor${n}@example.test`, phone: `239-555-${1000 + n}`, challengeToken: "open-house", ...extra,
});
const message = (n: number, organizationId: string, extra: Record<string, unknown> = {}) => ({
  organizationId, name: `Visitor ${n}`, email: `visitor${n}@example.test`, message: "Hello", challengeToken: "contact", ...extra,
});
const contacts = (t: T) => t.run((ctx) => ctx.db.query("contacts").collect());

it("open house: the limit per device address and open house holds at its number; the sign-in past it is refused in plain words", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  await openHouse(t, org, "oh-1");
  await openHouse(t, org, "oh-2");
  for (let i = 0; i < OPEN_HOUSE_SIGN_INS_PER_MINUTE; i++) {
    expect((await post(t, "/public/open-house", { code: "oh-1", ...signIn(i) })).status).toBe(200);
  }
  const refused = await post(t, "/public/open-house", { code: "oh-1", ...signIn(99) });
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({ ok: false, message: OPEN_HOUSE_LIMIT_MESSAGE });
  expect(await contacts(t)).toHaveLength(OPEN_HOUSE_SIGN_INS_PER_MINUTE);
  // Another device, or the same device at another open house, is not held back.
  expect((await post(t, "/public/open-house", { code: "oh-1", ...signIn(100) }, "198.51.100.4")).status).toBe(200);
  expect((await post(t, "/public/open-house", { code: "oh-2", ...signIn(101) })).status).toBe(200);
  // A minute later the device can sign people in again.
  vi.setSystemTime(new Date("2026-12-08T10:01:10Z"));
  expect((await post(t, "/public/open-house", { code: "oh-1", ...signIn(102) })).status).toBe(200);
});

it("open house: one address is capped at 60 sign-ins a minute across all of a workspace's open houses", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  const perCode = OPEN_HOUSE_SIGN_INS_PER_MINUTE;
  const codes = Math.ceil(OPEN_HOUSE_SIGN_INS_ACROSS_PER_MINUTE / perCode) + 1;
  for (let c = 0; c < codes; c++) await openHouse(t, org, `oh-${c}`);
  let accepted = 0;
  let refusedAt = -1;
  // The hidden field keeps this quick (nothing written) and still counts toward the limit.
  for (let c = 0; c < codes && refusedAt < 0; c++) {
    for (let i = 0; i < perCode; i++) {
      const response = await post(t, "/public/open-house", { code: `oh-${c}`, ...signIn(i, { honeypot: "x" }) });
      if (response.status === 429) {
        refusedAt = accepted;
        break;
      }
      accepted++;
    }
  }
  expect(refusedAt).toBe(60);
});

it("A18: the owner's numbers, 20 sign-ins a minute per open house and 60 across, are the ones the limiter and the page use", () => {
  expect(OPEN_HOUSE_SIGN_INS_PER_MINUTE).toBe(20);
  expect(OPEN_HOUSE_SIGN_INS_ACROSS_PER_MINUTE).toBe(60);
  expect(OPEN_HOUSE_SIGN_INS_PER_MINUTE).toBe(PAGE_SIGN_INS_PER_MINUTE);
  expect(OPEN_HOUSE_LIMIT_MESSAGE).toBe(PAGE_LIMIT_MESSAGE);
});

it("open house: the workspace comes from the link's code, never from what the page sends", async () => {
  const t = createTestConvex();
  const a = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const b = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b" });
  await openHouse(t, a, "oh-a");
  expect((await post(t, "/public/open-house", { code: "oh-a", organizationId: b, ...signIn(1) })).status).toBe(200);
  const saved = await contacts(t);
  expect(saved.map((contact) => contact.organizationId)).toEqual([a]);
  const unknown = await post(t, "/public/open-house", { code: "no-such-code", ...signIn(2) });
  expect(unknown.status).toBe(404);
  expect((await unknown.json()).message).toBe("This open house link is unavailable.");
});

it("contact form: 3 a minute per address on one site; the fourth is refused; another workspace's site is not affected", async () => {
  const t = createTestConvex();
  const a = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const b = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b" });
  for (let i = 0; i < 3; i++) expect((await post(t, "/public/contact", message(i, a))).status).toBe(200);
  const refused = await post(t, "/public/contact", message(3, a));
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({ ok: false, message: CONTACT_LIMIT_MESSAGE });
  // The same address on workspace B's site still gets through.
  expect((await post(t, "/public/contact", message(4, b))).status).toBe(200);
  const saved = await contacts(t);
  expect(saved.filter((contact) => contact.organizationId === a)).toHaveLength(3);
  expect(saved.filter((contact) => contact.organizationId === b)).toHaveLength(1);
});

it("an unknown workspace (contact) or none (search, similar) is refused without counting anything at all", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  // Every count, under any limit and any key, goes through one of the two limiters' limit(): none may happen.
  const counted = vi.spyOn(visitorLimits, "limit");
  const countedShared = vi.spyOn(submissionLimits, "limit");
  for (let i = 0; i < 10; i++) {
    const response = await post(t, "/public/contact", message(i, i % 2 ? "not-an-id" : `${org}x`));
    expect(response.status).toBe(404);
    expect((await response.json()).message).toBe(SITE_NOT_SET_UP_MESSAGE);
    expect((await post(t, "/public/search", {})).status).toBe(200);
    expect((await post(t, "/public/similar", { id: "anything" })).status).toBe(200);
  }
  expect(counted).not.toHaveBeenCalled();
  expect(countedShared).not.toHaveBeenCalled();
  // The check can see a count: a real workspace's message is counted, under today's UTC day.
  expect((await post(t, "/public/contact", message(20, org))).status).toBe(200);
  expect(counted).toHaveBeenCalledWith(expect.anything(), "contactIp", { key: `2026-12-08:${org}:203.0.113.7` });
  for (let i = 1; i < 3; i++) expect((await post(t, "/public/contact", message(20 + i, org))).status).toBe(200);
  expect(await contacts(t)).toHaveLength(3);
  counted.mockRestore();
  countedShared.mockRestore();
});

it("a filled hidden field is answered as a success, writes nothing, and still counts toward the limit", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  await openHouse(t, org, "oh-1");
  for (let i = 0; i < 3; i++) {
    const response = await post(t, "/public/contact", message(i, org, { honeypot: "bot" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  }
  expect((await post(t, "/public/contact", message(9, org))).status).toBe(429);
  const signedIn = await post(t, "/public/open-house", { code: "oh-1", ...signIn(1, { honeypot: "bot" }) });
  expect(await signedIn.json()).toEqual({ ok: true });
  expect(await contacts(t)).toHaveLength(0);
});

it("the bot check is still verified: a failed check is refused in plain words and nothing is written", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  await openHouse(t, org, "oh-1");
  turnstile.success = false;
  const contact = await post(t, "/public/contact", message(1, org));
  expect(contact.status).toBe(400);
  expect(await contact.json()).toEqual({ ok: false, message: "Verification failed. Please try again." });
  const signedIn = await post(t, "/public/open-house", { code: "oh-1", ...signIn(1) });
  expect(await signedIn.json()).toEqual({ ok: false, message: "Verification failed. Please try again." });
  expect(await contacts(t)).toHaveLength(0);
});

it("open house: which form it is and which sending reach the list through the page's own route; the answer does not change", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  await openHouse(t, org, "oh-1");
  const send = async (formPress: unknown, marketingConsent: boolean, formKey: unknown = "a".repeat(32)) =>
    await (await post(t, "/public/open-house", { code: "oh-1", ...signIn(1, { formKey, formPress, marketingConsent }) })).text();
  const agreed = async () => (await contacts(t)).map((contact) => contact.emailAgreedAt !== undefined);
  expect(await send(1, false)).toBe('{"ok":true}');
  expect(await agreed()).toEqual([false]);
  expect(await send(2, true)).toBe('{"ok":true}');
  expect(await agreed()).toEqual([true]);
  vi.setSystemTime(Date.now() + 11 * 60_000);
  // Not what the page sends: passed over, and agreeing to less still wins.
  expect(await send("3", false, { not: "a key" })).toBe('{"ok":true}');
  expect(await agreed()).toEqual([false]);
});

it("portal search: 60 a minute per address on one site; the 61st is refused; another site is not affected", async () => {
  const t = createTestConvex();
  const a = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const b = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b" });
  await t.run((ctx) =>
    ctx.db.insert("listings", {
      organizationId: a, mlsId: "L1", address: "1 Shore Rd", price: 500000, beds: 3, baths: 2, sqft: 2000,
      propertyType: "singleFamily", mlsStatus: "active", lastSyncedAt: Date.now(),
    }),
  );
  for (let i = 0; i < 60; i++) {
    const response = await post(t, "/public/search", { organizationId: a, minPrice: i });
    expect(response.status).toBe(200);
    if (i === 0) expect((await response.json()).results.listings.map((l: { mlsId: string }) => l.mlsId)).toEqual(["L1"]);
  }
  const refused = await post(t, "/public/search", { organizationId: a });
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({ ok: false, message: SEARCH_LIMIT_MESSAGE });
  expect((await post(t, "/public/search", { organizationId: b })).status).toBe(200);
});

it("portal search with no workspace and no signed-in client returns nothing, as before", async () => {
  const t = createTestConvex();
  const response = await post(t, "/public/search", {});
  expect(await response.json()).toEqual({ ok: true, results: { listings: [], total: 0, page: 0, pageSize: 20 } });
});

it("the old public functions cannot be called directly around the limits: they are registered as internal", () => {
  // The deployment refuses a client call to an internal function ("Could not find public function"); convex-test
  // runs any function by name, so what is checked here is how each one is registered.
  for (const fn of [
    openHouseModule.signIn,
    openHouseModule.store,
    openHouseModule.workspaceOf,
    portalDataModule.submitContactForm,
    listingsModule.portalSearch,
    listingsModule.getSimilar,
    listingsModule.getCommunities,
  ]) {
    const registered = fn as unknown as { isInternal?: boolean; isPublic?: boolean };
    expect(registered.isInternal).toBe(true);
    expect(registered.isPublic).toBeFalsy();
  }
  // The check tells the two apart: the open-house page's lookup by code stays public.
  expect((openHouseModule.page as unknown as { isPublic?: boolean }).isPublic).toBe(true);
});

it("open house: what is refused is said in the visitor's words, and the answer never says who is known", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  await openHouse(t, org, "oh-1");
  const send = async (extra: Record<string, unknown>) => {
    const response = await post(t, "/public/open-house", { code: "oh-1", ...signIn(1, extra) });
    return [response.status, await response.json()];
  };
  expect(await send({ email: "", phone: "" })).toEqual([400, { ok: false, message: SIGN_IN_MESSAGES.neither }]);
  const first = await send({ phone: "" });
  expect(first).toEqual([200, { ok: true }]);
  // The same person again, and their email under another name: word for word the same answer.
  expect(await send({ phone: "" })).toEqual(first);
  expect(await send({ phone: "", name: "Someone Else" })).toEqual(first);
  vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
  expect(await send({ email: "late@example.test" })).toEqual([400, { ok: false, message: SIGN_IN_CLOSED }]);
});

it("agent sites on other domains may call the routes: the preflight is answered", async () => {
  const t = createTestConvex();
  for (const path of ["/public/open-house", "/public/contact", "/public/search", "/public/similar"]) {
    const response = await t.fetch(path, { method: "OPTIONS" });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  }
});

// ─── Review round: similar listings, search input, the MLS record, IPv6, body size ──

async function insertListings(t: T, org: Id<"organizations">, n: number, status: "active" | "pending" = "active") {
  return await t.run(async (ctx) => {
    const ids: Id<"listings">[] = [];
    for (let i = 0; i < n; i++) {
      ids.push(
        await ctx.db.insert("listings", {
          organizationId: org, mlsId: `${status}-${i}`, address: `${i} Shore Rd`, price: 500000 + i, beds: 3, baths: 2,
          propertyType: "singleFamily", mlsStatus: status, lastSyncedAt: i, rawData: { PrivateRemarks: "lockbox 1234" },
        }),
      );
    }
    return ids;
  });
}

it("similar listings count under the same search limit, and at most 8 come back", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  const [first] = await insertListings(t, org, 20);
  const similar = await post(t, "/public/similar", { organizationId: org, id: first, limit: 8 });
  expect((await similar.json()).results).toHaveLength(8);
  expect((await post(t, "/public/similar", { organizationId: org, id: first, limit: 9 })).status).toBe(400);
  // The internal function holds the cap whatever it is asked for.
  expect(await t.query(internal.listings.getSimilar, { organizationId: org, id: first, limit: 100_000 })).toHaveLength(8);
  // The refused request above was not counted: one similar call so far, so 59 searches reach the 60.
  for (let i = 0; i < 59; i++) expect((await post(t, "/public/search", { organizationId: org })).status).toBe(200);
  const refused = await post(t, "/public/similar", { organizationId: org, id: first });
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({ ok: false, message: SEARCH_LIMIT_MESSAGE });
  expect((await post(t, "/public/search", { organizationId: org })).status).toBe(429);
});

it("search refuses page sizes and pages that are not whole numbers in range, in plain words", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  await insertListings(t, org, 3);
  for (const bad of [{ pageSize: -1 }, { pageSize: 0 }, { pageSize: 2.5 }, { pageSize: 51 }, { pageSize: "20" }, { page: -1 }, { page: 1.5 }]) {
    const response = await post(t, "/public/search", { organizationId: org, ...bad });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, message: SEARCH_NOT_RUN_MESSAGE });
  }
  const fine = await (await post(t, "/public/search", { organizationId: org, pageSize: 2, page: 1 })).json();
  expect(fine.results.listings).toHaveLength(1);
});

it("search refuses filter lists past 20 items or 100 characters, and lists that are not lists of words", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  for (const bad of [
    { zips: Array.from({ length: 21 }, (_, i) => `339${i}`) },
    { communities: ["x".repeat(101)] },
    { propertyTypes: "condo" },
    { zips: [33901] },
  ]) {
    expect((await post(t, "/public/search", { organizationId: org, ...bad })).status).toBe(400);
  }
  expect((await post(t, "/public/search", { organizationId: org, zips: Array.from({ length: 20 }, (_, i) => `339${i}`) })).status).toBe(200);
});

it("the full MLS record never goes out: not through search, similar listings, or one listing", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  const [first] = await insertListings(t, org, 3);
  const searched = await (await post(t, "/public/search", { organizationId: org })).json();
  const similar = await (await post(t, "/public/similar", { organizationId: org, id: first })).json();
  const one = await t.query(api.listings.portalGet, { id: first, organizationId: org });
  for (const listing of [...searched.results.listings, ...similar.results, one]) {
    expect(listing).toBeTruthy();
    expect(listing).not.toHaveProperty("rawData");
    expect(JSON.stringify(listing)).not.toContain("PrivateRemarks");
  }
  expect(Object.keys(publicListing({ ...one!, rawData: { PrivateRemarks: "x" } } as never))).not.toContain("rawData");
});

it("one listing carries only the fields the page prints, however much is stored, and nothing empty", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  const [bare, full] = await insertListings(t, org, 2);
  await t.run((ctx) =>
    ctx.db.patch(full, {
      city: "Naples", state: "FL", zip: "34102", sqft: 2000, description: "Near the water", photoUrls: ["https://x.example/1.jpg"],
      openHouses: [{ date: "2026-12-12", startTime: "1 pm", endTime: "3 pm" }], isNewConstruction: false, yearBuilt: 1999,
      lotSize: 0.2, communityName: "Park Shore", latitude: 26.1, longitude: -81.8,
    }),
  );
  // Listed here on purpose: a new one must be a decision to show it to strangers.
  expect(Object.keys((await t.query(api.listings.portalGet, { id: full, organizationId: org }))!).sort()).toEqual([
    "_id", "address", "baths", "beds", "city", "communityName", "description", "isNewConstruction", "lotSize", "mlsId",
    "mlsStatus", "openHouses", "photoUrls", "price", "propertyType", "sqft", "state", "yearBuilt", "zip",
  ]);
  expect(Object.keys((await t.query(api.listings.portalGet, { id: bare, organizationId: org }))!).sort()).toEqual([
    "_id", "address", "baths", "beds", "mlsId", "mlsStatus", "price", "propertyType",
  ]);
});

it("one listing: a visitor sees only active ones; a signed-in client of that workspace also sees the rest", async () => {
  const t = createTestConvex();
  const a = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const b = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b" });
  const [pending] = await insertListings(t, a, 1, "pending");
  const [active] = await insertListings(t, a, 1);
  await t.run(async (ctx) => {
    await ctx.db.insert("contacts", { organizationId: a, primaryName: "Client A", portalClerkUserId: "issuer|client-a", createdAt: 1 });
    await ctx.db.insert("contacts", { organizationId: b, primaryName: "Client B", portalClerkUserId: "issuer|client-b", createdAt: 1 });
  });
  const clientA = t.withIdentity({ subject: "client-a", tokenIdentifier: "issuer|client-a" });
  const clientB = t.withIdentity({ subject: "client-b", tokenIdentifier: "issuer|client-b" });
  expect((await t.query(api.listings.portalGet, { id: active, organizationId: a }))?.mlsStatus).toBe("active");
  expect(await t.query(api.listings.portalGet, { id: pending, organizationId: a })).toBeNull();
  expect((await clientA.query(api.listings.portalGet, { id: pending, organizationId: a }))?.mlsStatus).toBe("pending");
  expect(await clientB.query(api.listings.portalGet, { id: pending, organizationId: a })).toBeNull();
});

it("search: a signed-in portal client with no workspace named gets their own agent's listings; a visitor gets nothing, uncounted", async () => {
  const t = createTestConvex();
  const a = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const b = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b" });
  await insertListings(t, a, 3);
  await insertListings(t, b, 5);
  await t.run((ctx) => ctx.db.insert("contacts", { organizationId: a, primaryName: "Client", portalClerkUserId: "issuer|client1", createdAt: 1 }));
  const client = t.withIdentity({ subject: "client1", tokenIdentifier: "issuer|client1" });
  expect((await (await post(client, "/public/search", {})).json()).results.total).toBe(3);
  // A visitor naming no workspace: nothing, and not counted however often.
  for (let i = 0; i < 70; i++) expect((await (await post(t, "/public/search", {})).json()).results.total).toBe(0);
  expect((await post(t, "/public/search", { organizationId: b })).status).toBe(200);
});

it("bodies over 64 KB are refused before anything else, declared or not", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  const big = JSON.stringify(message(1, org, { message: "m".repeat(70_000) }));
  for (const path of ["/public/contact", "/public/open-house", "/public/search", "/public/similar"]) {
    const response = await t.fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.7" }, body: big });
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ ok: false, message: PUBLIC_TOO_LARGE_MESSAGE });
  }
  const declared = await t.fetch("/public/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": "70000", "x-forwarded-for": "203.0.113.7" },
    body: "{}",
  });
  expect(declared.status).toBe(413);
  // None of that counted: the address still has its three messages.
  for (let i = 0; i < 3; i++) expect((await post(t, "/public/contact", message(10 + i, org))).status).toBe(200);
});

it("IPv6 addresses are limited by their /64 network; IPv4 written in IPv6 form is its IPv4 address", () => {
  expect(limitKeyAddress("2001:0db8:85a3:0000:0000:8a2e:0370:7334")).toBe("2001:db8:85a3:0::/64");
  expect(limitKeyAddress("2001:db8:85a3::8a2e:370:7334")).toBe("2001:db8:85a3:0::/64");
  expect(limitKeyAddress("2001:DB8:85A3:0:ffff:1:2:3")).toBe("2001:db8:85a3:0::/64");
  expect(limitKeyAddress("2001:db8::1")).toBe("2001:db8:0:0::/64");
  expect(limitKeyAddress("::1")).toBe("0:0:0:0::/64");
  expect(limitKeyAddress("[2001:db8:85a3::1]")).toBe("2001:db8:85a3:0::/64");
  expect(limitKeyAddress("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  expect(limitKeyAddress("::ffff:203.0.113.7")).toBe("203.0.113.7");
  expect(limitKeyAddress("::ffff:cb00:7107")).toBe("203.0.113.7");
  expect(limitKeyAddress("0:0:0:0:0:ffff:203.0.113.7")).toBe("203.0.113.7");
  expect(limitKeyAddress("203.0.113.7")).toBe("203.0.113.7");
  // A port never makes a fresh key.
  expect(limitKeyAddress("203.0.113.7:5678")).toBe("203.0.113.7");
  expect(limitKeyAddress("[::1]:443")).toBe("0:0:0:0::/64");
  expect(limitKeyAddress("[2001:db8:85a3::1]:8080")).toBe("2001:db8:85a3:0::/64");
  expect(limitKeyAddress("[::ffff:203.0.113.7]:443")).toBe("203.0.113.7");
  // Not an address: used as it is.
  expect(limitKeyAddress("1:2:3::4::5")).toBe("1:2:3::4::5");
  expect(limitKeyAddress("unknown")).toBe("unknown");
});

it("addresses in one IPv6 /64 share one limit; another /64 does not", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  for (let i = 0; i < 3; i++) expect((await post(t, "/public/contact", message(i, org), `2001:db8:1:2::${i + 1}`)).status).toBe(200);
  expect((await post(t, "/public/contact", message(9, org), "2001:db8:1:2:ffff::9")).status).toBe(429);
  expect((await post(t, "/public/contact", message(10, org), "2001:db8:1:3::1")).status).toBe(200);
});

it("a portal client's favorites and showing requests never carry the full MLS record", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  const [listing] = await insertListings(t, org, 1);
  await t.run(async (ctx) => {
    const contactId = await ctx.db.insert("contacts", { organizationId: org, primaryName: "Client", portalClerkUserId: "issuer|client1", createdAt: 1 });
    await ctx.db.insert("favorites", { organizationId: org, contactId, listingId: listing, createdAt: 2 });
    await ctx.db.insert("showingRequests", { organizationId: org, contactId, listingId: listing, preferredDateTime: 3, status: "pending", createdAt: 3 });
  });
  const client = t.withIdentity({ subject: "client1", tokenIdentifier: "issuer|client1" });
  const favorites = await client.query(api.favorites.listByClient, {});
  const showings = await client.query(api.showings.listByClient, {});
  expect(favorites).toHaveLength(1);
  expect(showings).toHaveLength(1);
  for (const answer of [favorites[0], showings[0]]) {
    expect(answer.listing?.address).toBe("0 Shore Rd");
    expect(answer.listing).not.toHaveProperty("rawData");
    expect(JSON.stringify(answer)).not.toContain("PrivateRemarks");
  }
});

it("a port on the address shares the address's limit", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  for (let i = 0; i < 3; i++) expect((await post(t, "/public/contact", message(i, org), `203.0.113.9:${5000 + i}`)).status).toBe(200);
  expect((await post(t, "/public/contact", message(9, org), "203.0.113.9")).status).toBe(429);
});
