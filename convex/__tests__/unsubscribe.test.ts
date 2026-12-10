import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  LEGACY_STOP_NOTE,
  LINK_ADDRESS_NOTE,
  LINK_AGENT_RESTART_NOTE,
  LINK_NOTE,
  LINK_CARRIED_NOTE,
  LINK_RESTART_NOTE,
  LINK_RESTART_REFUSAL,
  LINK_SAME_ADDRESS_NOTE,
  SPAM_CARRIED_NOTE,
  SPAM_RESTART_REFUSAL,
  CARRIED_NOTE,
  SAME_ADDRESS_STOP_NOTE,
  backfillRecord,
  carryEmailStop,
  recordSpamComplaint,
} from "../lib/emailOptOut";
import { BACKFILL_NEEDS_NORMALIZED_EMAILS, CONFIRM_EMAIL_SERVICE_REFUSAL } from "../emailOptOut";
import { AGAIN_NOT_SENT_MESSAGE } from "../lib/marketingReady";
import { AGAIN_PERSON_MS, linkKeysFromEnv, signAgain, signUnsubscribe } from "../lib/unsubscribeToken";
import { isUnsubscribePath } from "../../src/lib/agent-site-routing";
import {
  TEST_LINK_SECRET,
  createTestContact,
  createTestConvex,
  createTestOrg,
  makeIdentity,
  stubMarketingEnv, newsletterReaches } from "./helpers.test";

// The product's own web address, set up: while it is the stand-in, no marketing email goes.
vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));

type T = ReturnType<typeof createTestConvex>;
type Sent = { url: string; body: { to: string[]; subject: string; html: string } };

// The rate limiter starts each fixed window at a random point (now - random × period): pinned to "now", so a
// window cannot end in the middle of a test that counts requests.
beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function setup() {
  stubMarketingEnv();
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", name: "Sunrise Realty" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam-signs-in@example.test", createdAt: 1,
    });
    // The email the owner chose to print (Personalize), which is not the one they sign in with.
    await ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId: "user_test_default", email: "sam@example.test", updatedAt: 1 });
  });
  const dana = await createTestContact(t, orgA, { primaryName: "Dana Seller", primaryEmail: "dana@example.com" });
  // The same person entered twice: the stop belongs to the address.
  const dana2 = await createTestContact(t, orgA, { primaryName: "Dana S", primaryEmail: "dana@example.com" });
  const bo = await createTestContact(t, orgB, { primaryName: "Bo Buyer", primaryEmail: "dana@example.com" });
  return { t, orgA, orgB, dana, dana2, bo, asA: t.withIdentity(makeIdentity("org_a")) };
}

async function keys() {
  const found = await linkKeysFromEnv({ UNSUBSCRIBE_LINK_SECRET: TEST_LINK_SECRET });
  if (!found) throw new Error("no keys");
  return found;
}
const tokenFor = async (contactId: string, address = "dana@example.com") => await signUnsubscribe(await keys(), contactId, address);

const rowsOf = (t: T, contactId: Id<"contacts">) =>
  t.run((ctx) => ctx.db.query("emailOptOutRecords").withIndex("by_contactId", (q) => q.eq("contactId", contactId)).collect());
const allRows = (t: T) => t.run((ctx) => ctx.db.query("emailOptOutRecords").collect());
const flag = (t: T, contactId: Id<"contacts">) => t.run(async (ctx) => Boolean((await ctx.db.get(contactId))?.unsubscribed));
/** An address's decisions in a workspace, oldest first. */
const decisionsAt = (t: T, organizationId: Id<"organizations">, address: string) =>
  t.run((ctx) =>
    ctx.db
      .query("emailAddressDecisions")
      .withIndex("by_organizationId_address_createdAt", (q) => q.eq("organizationId", organizationId).eq("address", address))
      .collect(),
  );

const oneClick = (t: T, token: string, body: BodyInit | null, ip = "203.0.113.9") =>
  t.fetch(`/unsubscribe/one-click?t=${encodeURIComponent(token)}`, { method: "POST", body, headers: { "x-forwarded-for": ip } });
const oneClickForm = () => new URLSearchParams({ "List-Unsubscribe": "One-Click" });

/** The bot check passes; emails are recorded, never sent. */
function stubServices() {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "turnstile_test");
  const sent: Sent[] = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes("turnstile")) {
      return new Response(JSON.stringify({ success: true, action: "email-again" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    sent.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ id: `re_${sent.length}` }), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, sent };
}
const againTokenIn = (html: string) => /\/unsubscribe\/again\/([A-Za-z0-9._-]+)"/.exec(html)?.[1] ?? "";

describe("the unsubscribe page", () => {
  it("shows who and to which address, and opening it changes nothing", async () => {
    const { t, dana } = await setup();
    const token = await tokenFor(dana);
    expect(await t.query(api.unsubscribe.lookup, { token })).toEqual({ state: "subscribed", orgName: "Sunrise Realty", address: "d•••@example.com" });
    // The one-click URL opened in a browser only redirects to the page with the button.
    const get = await t.fetch(`/unsubscribe/one-click?t=${encodeURIComponent(token)}`, { method: "GET" });
    expect(get.status).toBe(303);
    expect(get.headers.get("location")).toBe(`https://a.platform.test/unsubscribe/${token}`);
    expect(await allRows(t)).toEqual([]);
    expect(await flag(t, dana)).toBe(false);
  });

  it("the button stops this person's emails and the same address in that workspace only, recorded as the link", async () => {
    const { t, orgA, dana, dana2, bo } = await setup();
    const token = await tokenFor(dana);
    expect(await t.mutation(api.unsubscribe.stop, { token })).toBe("stopped");
    expect(await rowsOf(t, dana)).toEqual([
      expect.objectContaining({ organizationId: orgA, action: "stopped", source: "link", note: LINK_NOTE, clerkUserId: "system" }),
    ]);
    expect(await rowsOf(t, dana2)).toEqual([expect.objectContaining({ action: "stopped", source: "link", note: LINK_SAME_ADDRESS_NOTE })]);
    expect(await flag(t, dana2)).toBe(true);
    // Another workspace's contact with the same address is not touched.
    expect(await flag(t, bo)).toBe(false);
    // No email service or bot check set up here: the page is told "Email me again" cannot work.
    expect(await t.query(api.unsubscribe.lookup, { token })).toEqual({
      state: "unsubscribed", orgName: "Sunrise Realty", address: "d•••@example.com", canAskAgain: true, againWorks: false,
    });
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ againWorks: false });
    vi.stubEnv("TURNSTILE_SECRET_KEY", "turnstile_test");
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ againWorks: true });
  });

  it("a repeat writes nothing more, and is never refused, however often", async () => {
    const { t, dana } = await setup();
    const token = await tokenFor(dana);
    for (let i = 0; i < 15; i++) expect(await t.mutation(api.unsubscribe.stop, { token })).toBe("stopped");
    expect(await rowsOf(t, dana)).toHaveLength(1);
  });

  it("a link for an address no longer on the contact records nothing and says so", async () => {
    const { t, dana } = await setup();
    const token = await tokenFor(dana);
    await t.run((ctx) => ctx.db.patch(dana, { primaryEmail: "new@example.com" }));
    expect(await t.query(api.unsubscribe.lookup, { token })).toEqual({ state: "moved", orgName: "Sunrise Realty", contactEmail: "sam@example.test" });
    expect(await t.mutation(api.unsubscribe.stop, { token })).toBe("moved");
    expect((await oneClick(t, token, oneClickForm())).status).toBe(200);
    expect(await allRows(t)).toEqual([]);
    expect(await flag(t, dana)).toBe(false);
  });

  it("offers only the email the owner saved in Personalize: never a sign-in email, another member's, or another workspace's", async () => {
    const { t, orgA, orgB, dana, asA } = await setup();
    const token = await tokenFor(dana);
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    const offered = async () => {
      const page = await t.query(api.unsubscribe.lookup, { token });
      return "contactEmail" in page ? page.contactEmail : "not offered here";
    };
    expect(await offered()).toBe("sam@example.test");
    await t.run(async (ctx) => {
      const saved = await ctx.db.query("agentStyles").first();
      await ctx.db.patch(saved!._id, { email: undefined });
      await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_two", role: "agent", name: "Two", email: "two@example.test", createdAt: 1 });
      await ctx.db.insert("agentStyles", { organizationId: orgA, clerkUserId: "user_two", email: "two-prints@example.test", updatedAt: 1 });
      await ctx.db.insert("agentStyles", { organizationId: orgB, clerkUserId: "user_test_default", email: "elsewhere@example.test", updatedAt: 1 });
    });
    expect(await offered()).toBeNull();
    // The same on the other dead end: the contact's address has changed since.
    await t.run((ctx) => ctx.db.patch(dana, { primaryEmail: "new@example.com" }));
    expect(await offered()).toBeNull();
  });

  it("forged, other-secret and malformed links get the same answer, with nothing read or written", async () => {
    const { t, dana } = await setup();
    const good = await tokenFor(dana);
    const forged = good.slice(0, -2) + (good.endsWith("AA") ? "BB" : "AA");
    const otherKeys = await linkKeysFromEnv({ UNSUBSCRIBE_LINK_SECRET: btoa("z".repeat(32)) });
    const otherSecret = await signUnsubscribe(otherKeys!, dana, "dana@example.com");
    // Validly signed, but naming something that is not a contact.
    const notAContact = await signUnsubscribe(await keys(), "abcdefghijklmnop", "dana@example.com");
    const stopRow = await t.run(async (ctx) =>
      ctx.db.insert("emailOptOutRecords", {
        organizationId: (await ctx.db.get(dana))!.organizationId, contactId: dana, action: "restarted", source: "agent", clerkUserId: "x", createdAt: 1,
      }),
    );
    const otherTable = await signUnsubscribe(await keys(), stopRow, "dana@example.com");
    for (const token of [forged, otherSecret, notAContact, otherTable, "", "nonsense"]) {
      expect(await t.query(api.unsubscribe.lookup, { token })).toEqual({ state: "invalid" });
      expect(await t.mutation(api.unsubscribe.stop, { token })).toBe("invalid");
    }
    expect(await flag(t, dana)).toBe(false);
  });

  it("works without the development switch's pages: no sign-in, and a deleted contact's stop is still recorded", async () => {
    const { t, dana } = await setup();
    await t.run((ctx) => ctx.db.patch(dana, { deletedAt: Date.now() }));
    const token = await tokenFor(dana);
    expect(await t.mutation(api.unsubscribe.stop, { token })).toBe("stopped");
    expect(await flag(t, dana)).toBe(true);
    // No "email me again" for a deleted contact.
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "unsubscribed", canAskAgain: false });
  });

  it("an agent's stop stands: the page says to contact them and offers no email me again, even with the link on top", async () => {
    const { t, dana, asA } = await setup();
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    const token = await tokenFor(dana);
    expect(await t.query(api.unsubscribe.lookup, { token })).toEqual({
      state: "agent", orgName: "Sunrise Realty", address: "d•••@example.com", linkOnTop: false, contactEmail: "sam@example.test",
    });
    expect(await t.mutation(api.unsubscribe.stop, { token })).toBe("stopped");
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "agent", linkOnTop: true });
    // Now the agent cannot lift it either.
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "She called me" })).rejects.toThrow(LINK_RESTART_REFUSAL);
    stubServices();
    expect(await t.mutation(internal.unsubscribe.prepareAgain, { token })).toMatchObject({ ok: false });
  });

  it("a spam complaint: the page says so, with no way back from here", async () => {
    const { t, orgA, dana } = await setup();
    const comm = await t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId: orgA, contactId: dana, channel: "email", direction: "outbound", subject: "Spring", body: "<p>x</p>",
        status: "sent", toEmail: "dana@example.com", createdAt: 1,
      }),
    );
    await t.run(async (ctx) => {
      await recordSpamComplaint(ctx, (await ctx.db.get(comm))!);
    });
    const token = await tokenFor(dana);
    expect(await t.query(api.unsubscribe.lookup, { token })).toEqual({
      state: "spam", orgName: "Sunrise Realty", address: "d•••@example.com", fromThisAddress: true,
    });
    // Pressing the button adds nothing on top of the complaint.
    expect(await t.mutation(api.unsubscribe.stop, { token })).toBe("stopped");
    expect(await rowsOf(t, dana)).toHaveLength(1);
    stubServices();
    expect(await t.mutation(internal.unsubscribe.prepareAgain, { token })).toMatchObject({ ok: false });
  });

  it("the agent cannot switch a link stop back on, and the card says so", async () => {
    const { t, dana, asA } = await setup();
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "She called me" })).rejects.toThrow(LINK_RESTART_REFUSAL);
    expect(await asA.query(api.emailOptOut.forContact, { contactId: dana })).toMatchObject({
      unsubscribed: true, link: true, spam: false, askToConfirm: { available: true, lastAskedAt: null },
    });
  });
});

describe("one-click unsubscribe from the mail service (RFC 8058)", () => {
  it("accepts the form both encodings send, with no redirect", async () => {
    const { t, dana, dana2 } = await setup();
    const urlencoded = await oneClick(t, await tokenFor(dana), oneClickForm());
    expect(urlencoded.status).toBe(200);
    expect(urlencoded.headers.get("location")).toBeNull();
    expect(await flag(t, dana)).toBe(true);
    // multipart/form-data, for the other contact's own link.
    await t.run((ctx) => ctx.db.patch(dana2, { primaryEmail: "dana2@example.com" }));
    const multipart = new FormData();
    multipart.set("List-Unsubscribe", "One-Click");
    expect((await oneClick(t, await tokenFor(dana2, "dana2@example.com"), multipart)).status).toBe(200);
    expect(await flag(t, dana2)).toBe(true);
  });

  it("refuses any other body and changes nothing", async () => {
    const { t, dana } = await setup();
    const token = await tokenFor(dana);
    for (const body of [null, new URLSearchParams({ "List-Unsubscribe": "yes" }), "List-Unsubscribe=One-Click&x", JSON.stringify({ a: 1 })]) {
      expect((await oneClick(t, token, body)).status).toBe(400);
    }
    expect(await allRows(t)).toEqual([]);
  });

  it("limits only links that fail verification by IP; a valid link from the same IP is never refused", async () => {
    const { t, dana } = await setup();
    const statuses: number[] = [];
    for (let i = 0; i < 32; i++) statuses.push((await oneClick(t, "forged.token.value.here", oneClickForm())).status);
    expect(statuses.slice(0, 30).every((status) => status === 400)).toBe(true);
    expect(statuses.slice(30)).toEqual([429, 429]);
    const token = await tokenFor(dana);
    for (let i = 0; i < 12; i++) expect((await oneClick(t, token, oneClickForm())).status).toBe(200);
    expect(await rowsOf(t, dana)).toHaveLength(1);
  });
});

describe("email me again", () => {
  async function stopped() {
    const s = await setup();
    const token = await tokenFor(s.dana);
    await s.t.mutation(api.unsubscribe.stop, { token });
    return { ...s, token };
  }

  it("a filled-in hidden field sends nothing and changes nothing", async () => {
    const { t, token } = await stopped();
    const { fetch } = stubServices();
    expect(await t.action(api.unsubscribeActions.requestAgain, { token, challenge: "ok", website: "http://spam" })).toMatchObject({ ok: true });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("emails one link; its page changes nothing until the button, which restarts the person and their own same-address stops", async () => {
    const { t, orgA, dana, dana2, token } = await stopped();
    const { sent } = stubServices();
    expect(await t.action(api.unsubscribeActions.requestAgain, { token, challenge: "ok" })).toMatchObject({ ok: true });
    expect(sent).toHaveLength(1);
    expect(sent[0].body.to).toEqual(["dana@example.com"]);
    // A confirmation email, not marketing: no unsubscribe footer.
    expect(sent[0].body.html).not.toContain("Unsubscribe");
    expect(sent[0].body.html).toContain("https://a.platform.test/unsubscribe/again/");
    const usage = await t.run((ctx) => ctx.db.query("usageLedger").collect());
    expect(usage.find((row) => row.organizationId === orgA)?.emailsSent).toBe(1);

    const again = againTokenIn(sent[0].body.html);
    // Real links pass the proxy's exact-shape exemption (src/lib/agent-site-routing).
    expect(isUnsubscribePath(`/unsubscribe/again/${again}`)).toBe(true);
    expect(isUnsubscribePath(`/unsubscribe/${token}`)).toBe(true);
    expect(await t.query(api.unsubscribe.lookupAgain, { token: again })).toEqual({
      state: "ready", orgName: "Sunrise Realty", address: "d•••@example.com",
    });
    expect(await flag(t, dana)).toBe(true);
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: again })).toBe("restarted");
    expect(await flag(t, dana)).toBe(false);
    expect(await flag(t, dana2)).toBe(false);
    expect((await rowsOf(t, dana)).at(-1)).toMatchObject({ action: "restarted", source: "link", note: LINK_RESTART_NOTE });
    // Used once only.
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: again })).toBe("used");
  });

  it("with no email service it refuses before using the hourly limit or counting; a retry once it is set up goes", async () => {
    vi.useFakeTimers();
    const { t, token } = await stopped();
    const { sent } = stubServices();
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await t.action(api.unsubscribeActions.requestAgain, { token, challenge: "ok" })).toEqual({ ok: false, message: AGAIN_NOT_SENT_MESSAGE });
    expect(await t.action(api.unsubscribeActions.requestAgain, { token, challenge: "ok" })).toEqual({ ok: false, message: AGAIN_NOT_SENT_MESSAGE });
    expect(sent).toHaveLength(0);
    expect((await t.run((ctx) => ctx.db.query("usageLedger").collect())).reduce((sum, row) => sum + (row.emailsSent ?? 0), 0)).toBe(0);
    // Set up: the same hour, and it is sent (not "a link was sent recently").
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    expect(await t.action(api.unsubscribeActions.requestAgain, { token, challenge: "ok" })).toMatchObject({ ok: true });
    expect(sent).toHaveLength(1);
  });

  it("at most one an hour and three a day per address", async () => {
    vi.useFakeTimers();
    const { t, token } = await stopped();
    const { sent } = stubServices();
    expect((await t.action(api.unsubscribeActions.requestAgain, { token, challenge: "ok" })).ok).toBe(true);
    expect((await t.action(api.unsubscribeActions.requestAgain, { token, challenge: "ok" })).ok).toBe(false);
    for (let hour = 1; hour <= 3; hour++) {
      vi.setSystemTime(Date.now() + 61 * 60 * 1000);
      await t.action(api.unsubscribeActions.requestAgain, { token, challenge: "ok" });
    }
    expect(sent).toHaveLength(3);
  });

  it("refuses an expired link, and one for a stop that was replaced since", async () => {
    const { t, dana, token } = await stopped();
    const stop = (await rowsOf(t, dana))[0];
    const expired = await signAgain(await keys(), { contactId: dana, stopId: stop._id, address: "dana@example.com", expiresAt: Date.now() - 1 });
    expect(await t.query(api.unsubscribe.lookupAgain, { token: expired })).toEqual({ state: "expired", orgName: "Sunrise Realty" });
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: expired })).toBe("expired");
    const valid = await signAgain(await keys(), { contactId: dana, stopId: stop._id, address: "dana@example.com", expiresAt: Date.now() + AGAIN_PERSON_MS });
    // The agent stops them on top: the person's own link no longer undoes it.
    await t.run((ctx) =>
      ctx.db.insert("emailOptOutRecords", {
        organizationId: stop.organizationId, contactId: dana, action: "stopped", source: "agent", clerkUserId: "user_test_default", createdAt: 2,
      }),
    );
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: valid })).toBe("used");
    expect(await flag(t, dana)).toBe(true);
    expect(token).toBeTruthy();
  });

  it("never restarts a same-address contact whose own stop was an agent's", async () => {
    const { t, orgA, dana, dana2 } = await setup();
    // dana2 was stopped by the agent before (on its own), so dana's link adds nothing to it.
    await t.run(async (ctx) => {
      await ctx.db.patch(dana2, { unsubscribed: true });
      await ctx.db.insert("emailOptOutRecords", {
        organizationId: orgA, contactId: dana2, action: "stopped", source: "agent", clerkUserId: "user_test_default", createdAt: 1,
      });
    });
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    const stop = (await rowsOf(t, dana))[0];
    const again = await signAgain(await keys(), { contactId: dana, stopId: stop._id, address: "dana@example.com", expiresAt: Date.now() + AGAIN_PERSON_MS });
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: again })).toBe("restarted");
    expect(await flag(t, dana)).toBe(false);
    expect(await flag(t, dana2)).toBe(true);
  });
});

describe("ask them to confirm (the agent's way back)", () => {
  async function linkStopped() {
    const s = await setup();
    await s.t.mutation(api.unsubscribe.stop, { token: await tokenFor(s.dana) });
    return s;
  }

  it("sends one email with a 7-day link, counted toward usage, and not again for 30 days", async () => {
    vi.useFakeTimers();
    const { t, orgA, dana, asA } = await linkStopped();
    const { sent } = stubServices();
    await asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent).toHaveLength(1);
    expect(sent[0].body.to).toEqual(["dana@example.com"]);
    expect(sent[0].body.html).toContain("seven days");
    expect((await t.run((ctx) => ctx.db.query("usageLedger").collect())).find((row) => row.organizationId === orgA)?.emailsSent).toBe(1);
    // Sending it changed nothing; the person's press does.
    expect(await flag(t, dana)).toBe(true);
    await expect(asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana })).rejects.toThrow("They were asked recently");
    vi.setSystemTime(Date.now() + 31 * 24 * 60 * 60 * 1000);
    await asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana });
    const again = againTokenIn(sent[0].body.html);
    // The first link has expired by now (7 days).
    expect(await t.query(api.unsubscribe.lookupAgain, { token: again })).toMatchObject({ state: "expired" });
  });

  it("with no email service it refuses before locking the button or counting the email", async () => {
    vi.useFakeTimers();
    const { t, dana, asA } = await linkStopped();
    const { sent } = stubServices();
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana })).rejects.toThrow(CONFIRM_EMAIL_SERVICE_REFUSAL);
    expect((await t.run((ctx) => ctx.db.get(dana)))?.emailConfirmAskedAt).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.query("usageLedger").collect())).reduce((sum, row) => sum + (row.emailsSent ?? 0), 0)).toBe(0);
    // Set up: it can be asked at once, and the email goes.
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    await asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent).toHaveLength(1);
  });

  it("refuses while the address is bounced, without the link secret, and for agent or spam stops", async () => {
    const { t, orgA, dana, dana2, asA } = await linkStopped();
    stubServices();
    await t.run((ctx) => ctx.db.patch(dana, { emailBounces: [{ address: "dana@example.com", at: 1, type: "permanent" }] }));
    await expect(asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana })).rejects.toThrow("bounced");
    await t.run((ctx) => ctx.db.patch(dana, { emailBounces: [] }));
    vi.stubEnv("UNSUBSCRIBE_LINK_SECRET", "");
    await expect(asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana })).rejects.toThrow("not set up");
    stubMarketingEnv();
    // An agent's stop: they can switch it back on themselves; there is nothing to ask.
    const carl = await createTestContact(t, orgA, { primaryName: "Carl", primaryEmail: "carl@example.com" });
    await asA.mutation(api.emailOptOut.stop, { contactId: carl });
    await expect(asA.mutation(api.emailOptOut.askToConfirm, { contactId: carl })).rejects.toThrow("Only someone who unsubscribed");
    await t.run(async (ctx) => {
      await ctx.db.insert("emailOptOutRecords", {
        organizationId: orgA, contactId: dana2, action: "stopped", source: "spam_complaint", clerkUserId: "system",
        note: "Marked one of your emails as spam.", createdAt: 3,
      });
    });
    await expect(asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana2 })).rejects.toThrow(SPAM_RESTART_REFUSAL);
    expect((await t.run((ctx) => ctx.db.get(dana)))?.emailConfirmAskedAt).toBeUndefined();
  });
});

/** The again-token the agent's "Ask them to confirm" scheduled last. */
async function askedToken(t: T): Promise<string> {
  const rows = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  return (rows.at(-1)?.args[0] as { againToken: string }).againToken;
}

describe("a stop belongs to the address that unsubscribed", () => {
  it("moving the contact to the agent's own inbox, confirming there and moving back does not switch the person on", async () => {
    const { t, orgA, dana, asA } = await setup();
    stubServices();
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "she asked again" })).rejects.toThrow(LINK_RESTART_REFUSAL);
    await asA.mutation(api.contacts.update, { id: dana, primaryEmail: "agent-own@agent.test" });
    await asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana });
    const again = await askedToken(t);
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: again })).toBe("restarted");
    // Switched on at the agent's address only.
    expect(await flag(t, dana)).toBe(false);
    expect((await decisionsAt(t, orgA, "agent-own@agent.test")).at(-1)).toMatchObject({ decision: "on", lift: "agent_asked" });
    expect((await decisionsAt(t, orgA, "dana@example.com")).at(-1)).toMatchObject({ decision: "stopped", source: "link" });
    await asA.mutation(api.contacts.update, { id: dana, primaryEmail: "dana@example.com" });
    expect(await flag(t, dana)).toBe(true);
    expect((await rowsOf(t, dana)).at(-1)).toMatchObject({ action: "stopped", source: "link", note: LINK_CARRIED_NOTE, address: "dana@example.com" });
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "she asked again" })).rejects.toThrow(LINK_RESTART_REFUSAL);
  });

  it("a person who really moved confirms at the new address: that address is switched on, the old one stays stopped", async () => {
    const { t, dana, dana2, asA } = await setup();
    stubServices();
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    await asA.mutation(api.contacts.update, { id: dana, primaryEmail: "dana.new@example.com" });
    // Still stopped after the move: only they can switch it on, and the agent may ask them at the new address.
    expect(await flag(t, dana)).toBe(true);
    expect(await asA.query(api.emailOptOut.forContact, { contactId: dana })).toMatchObject({ link: true, askToConfirm: { available: true } });
    await asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana });
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: await askedToken(t) })).toBe("restarted");
    expect(await flag(t, dana)).toBe(false);
    // The other contact still at the old address is not switched on.
    expect(await flag(t, dana2)).toBe(true);
  });
});

describe("who can lift what", () => {
  async function agentStop(t: T, orgA: Id<"organizations">, contactId: Id<"contacts">) {
    await t.run(async (ctx) => {
      await ctx.db.patch(contactId, { unsubscribed: true });
      await ctx.db.insert("emailOptOutRecords", {
        organizationId: orgA, contactId, action: "stopped", source: "agent", clerkUserId: "user_test_default", byName: "Sam Agent", createdAt: 5,
      });
    });
  }
  const askAndConfirm = async (t: T, asA: ReturnType<T["withIdentity"]>, contactId: Id<"contacts">) => {
    await asA.mutation(api.emailOptOut.askToConfirm, { contactId });
    return await t.mutation(api.unsubscribe.confirmAgain, { token: await askedToken(t) });
  };

  it("link only: the person can, the agent can ask but not switch on", async () => {
    const { t, dana, asA } = await setup();
    stubServices();
    const token = await tokenFor(dana);
    await t.mutation(api.unsubscribe.stop, { token });
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "unsubscribed", canAskAgain: true });
    expect(await t.mutation(internal.unsubscribe.prepareAgain, { token })).toMatchObject({ ok: true });
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "she called" })).rejects.toThrow(LINK_RESTART_REFUSAL);
    expect(await asA.query(api.emailOptOut.forContact, { contactId: dana })).toMatchObject({ link: true, alsoStopped: false });
    expect(await askAndConfirm(t, asA, dana)).toBe("restarted");
    expect((await rowsOf(t, dana)).at(-1)).toMatchObject({ action: "restarted", note: LINK_AGENT_RESTART_NOTE });
  });

  it("agent then link: only the agent's ask lifts both; the person's own link cannot", async () => {
    const { t, orgA, dana, dana2, asA } = await setup();
    stubServices();
    await t.run((ctx) => ctx.db.patch(dana2, { primaryEmail: "other@example.com" }));
    await asA.mutation(api.emailOptOut.stop, { contactId: dana, note: "asked by phone" });
    const token = await tokenFor(dana);
    await t.mutation(api.unsubscribe.stop, { token });
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "agent", linkOnTop: true, contactEmail: "sam@example.test" });
    expect(await t.mutation(internal.unsubscribe.prepareAgain, { token })).toMatchObject({ ok: false });
    // A person-kind link for this stop is refused too.
    const newest = (await rowsOf(t, dana)).at(-1)!;
    const personLink = await signAgain(await keys(), { contactId: dana, stopId: newest._id, address: "dana@example.com", expiresAt: Date.now() + AGAIN_PERSON_MS });
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: personLink })).toBe("used");
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "she called" })).rejects.toThrow(LINK_RESTART_REFUSAL);
    expect(await asA.query(api.emailOptOut.forContact, { contactId: dana })).toMatchObject({
      link: true, alsoStopped: true, askToConfirm: { available: true },
    });
    expect(await askAndConfirm(t, asA, dana)).toBe("restarted");
    expect(await flag(t, dana)).toBe(false);
    expect(orgA).toBeTruthy();
  });

  it("link then agent: the same; the agent cannot switch on, their ask can", async () => {
    const { t, orgA, dana, asA } = await setup();
    stubServices();
    const token = await tokenFor(dana);
    await t.mutation(api.unsubscribe.stop, { token });
    await agentStop(t, orgA, dana);
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "agent", linkOnTop: true });
    expect(await t.mutation(internal.unsubscribe.prepareAgain, { token })).toMatchObject({ ok: false });
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "she called" })).rejects.toThrow(LINK_RESTART_REFUSAL);
    expect(await askAndConfirm(t, asA, dana)).toBe("restarted");
    expect(await flag(t, dana)).toBe(false);
  });

  it("agent only: the agent switches on; nothing to ask; the page offers to unsubscribe on top", async () => {
    const { t, dana, asA } = await setup();
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    expect(await t.query(api.unsubscribe.lookup, { token: await tokenFor(dana) })).toMatchObject({ state: "agent", linkOnTop: false });
    await expect(asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana })).rejects.toThrow("Only someone who unsubscribed");
    await asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "she called" });
    expect(await flag(t, dana)).toBe(false);
  });

  it("the flag from before records were kept counts as a stop the person did not make", async () => {
    const { t, dana } = await setup();
    await t.run((ctx) => ctx.db.patch(dana, { unsubscribed: true }));
    const token = await tokenFor(dana);
    await t.mutation(api.unsubscribe.stop, { token });
    expect(await rowsOf(t, dana)).toEqual([
      expect.objectContaining({ action: "stopped", source: "agent", note: LEGACY_STOP_NOTE }),
      expect.objectContaining({ action: "stopped", source: "link", note: LINK_NOTE }),
    ]);
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "agent", linkOnTop: true });
    stubServices();
    expect(await t.mutation(internal.unsubscribe.prepareAgain, { token })).toMatchObject({ ok: false });
  });
});

describe("the page's other cases", () => {
  it("an own complaint left at an earlier main address: stopped, refused, and the page does not say 'you reported' for this address", async () => {
    const { t, orgA, dana, dana2, asA } = await setup();
    const comm = await t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId: orgA, contactId: dana, channel: "email", direction: "outbound", subject: "Spring", body: "<p>x</p>",
        status: "sent", toEmail: "dana@example.com", createdAt: 1,
      }),
    );
    await t.run(async (ctx) => {
      await recordSpamComplaint(ctx, (await ctx.db.get(comm))!);
    });
    await asA.mutation(api.contacts.update, { id: dana, primaryEmail: "dana.new@example.com" });
    // Still stopped by her own complaint, which no one can lift; the new address itself was never stopped.
    expect(await flag(t, dana)).toBe(true);
    expect((await decisionsAt(t, orgA, "dana.new@example.com"))).toEqual([]);
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "she called" })).rejects.toThrow(SPAM_RESTART_REFUSAL);
    await expect(asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana })).rejects.toThrow(SPAM_RESTART_REFUSAL);
    expect(await asA.query(api.emailOptOut.forContact, { contactId: dana })).toMatchObject({ spam: true, link: false });
    const token = await tokenFor(dana, "dana.new@example.com");
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "spam", fromThisAddress: false });
    // At the main address where it was made, the page says so.
    expect(await t.query(api.unsubscribe.lookup, { token: await tokenFor(dana2) })).toMatchObject({ state: "spam", fromThisAddress: true });
  });

  it("a link left at an earlier address: stopped, the person can confirm from the new main address, the agent can ask there", async () => {
    const { t, orgA, dana, asA } = await setup();
    stubServices();
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    await asA.mutation(api.contacts.update, { id: dana, primaryEmail: "dana.new@example.com" });
    expect(await flag(t, dana)).toBe(true);
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "she called" })).rejects.toThrow(LINK_RESTART_REFUSAL);
    expect(await asA.query(api.emailOptOut.forContact, { contactId: dana })).toMatchObject({ link: true, askToConfirm: { available: true } });
    // The person, from a link sent to the new main address.
    const token = await tokenFor(dana, "dana.new@example.com");
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "unsubscribed", canAskAgain: true });
    const prepared = await t.mutation(internal.unsubscribe.prepareAgain, { token });
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: (prepared as { againToken: string }).againToken })).toBe("restarted");
    expect(await flag(t, dana)).toBe(false);
    // The old address stays stopped.
    expect((await decisionsAt(t, orgA, "dana@example.com")).at(-1)).toMatchObject({ decision: "stopped", source: "link" });
    expect((await decisionsAt(t, orgA, "dana.new@example.com")).at(-1)).toMatchObject({ decision: "on", lift: "person" });
  });

  it("a link for an address the contact has left stops that address's contacts, not the named one", async () => {
    const { t, orgA, dana, dana2 } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId: orgA, contactId: dana, channel: "email", direction: "outbound", subject: "Spring", body: "<p>x</p>",
        status: "sent", toEmail: "dana@example.com", createdAt: 1,
      }),
    );
    const token = await tokenFor(dana);
    await t.run((ctx) => ctx.db.patch(dana, { primaryEmail: "dana.new@example.com" }));
    expect(await t.query(api.unsubscribe.lookup, { token })).toEqual({ state: "subscribed", orgName: "Sunrise Realty", address: "d•••@example.com" });
    expect(await t.mutation(api.unsubscribe.stop, { token })).toBe("stopped");
    expect(await flag(t, dana2)).toBe(true);
    expect(await rowsOf(t, dana2)).toEqual([expect.objectContaining({ source: "link", note: LINK_ADDRESS_NOTE })]);
    expect(await flag(t, dana)).toBe(false);
    expect(await rowsOf(t, dana)).toEqual([]);
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "unsubscribed", canAskAgain: false });
  });

  it("limits bad links by the last forwarded address, which the caller cannot choose", async () => {
    const { t } = await setup();
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) {
      const response = await t.fetch("/unsubscribe/one-click?t=bad.token.value.here", {
        method: "POST", body: oneClickForm(), headers: { "x-forwarded-for": `198.51.100.${i}, 203.0.113.9` },
      });
      statuses.push(response.status);
    }
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("a decision stays with the address, not with the contacts that hold it", () => {
  const newContact = (asA: ReturnType<T["withIdentity"]>, email: string, name = "New Person") =>
    asA.mutation(api.contacts.create, { primaryName: name, primaryEmail: email });

  it("a link stop: the contact moves away, then a new contact at that address is stopped (P1)", async () => {
    const { t, dana, dana2, asA } = await setup();
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    await asA.mutation(api.contacts.update, { id: dana, primaryEmail: "dana.new@example.com" });
    await asA.mutation(api.contacts.update, { id: dana2, primaryEmail: "dana2.new@example.com" });
    const fresh = (await newContact(asA, "dana@example.com")) as Id<"contacts">;
    expect(await flag(t, fresh)).toBe(true);
    expect(await rowsOf(t, fresh)).toEqual([expect.objectContaining({ source: "link", note: LINK_CARRIED_NOTE })]);
    // An existing contact edited to that address too.
    const other = await createTestContact(t, (await t.run((ctx) => ctx.db.get(dana)))!.organizationId, { primaryName: "Edited", primaryEmail: "x@example.com" });
    await asA.mutation(api.contacts.update, { id: other, primaryEmail: "dana@example.com" });
    expect(await flag(t, other)).toBe(true);
  });

  it("a link stop: the contact's email cleared, then a new contact at that address is stopped (P1b)", async () => {
    const { t, dana, dana2, asA } = await setup();
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    await asA.mutation(api.contacts.update, { id: dana, clearFields: ["primaryEmail"] });
    await asA.mutation(api.contacts.update, { id: dana2, clearFields: ["primaryEmail"] });
    const fresh = (await newContact(asA, "dana@example.com")) as Id<"contacts">;
    expect(await flag(t, fresh)).toBe(true);
  });

  it("a spam complaint and an agent's stop stay with the address too, each as what it was (P1c)", async () => {
    const { t, orgA, dana, dana2, asA } = await setup();
    const comm = await t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId: orgA, contactId: dana, channel: "email", direction: "outbound", subject: "Spring", body: "<p>x</p>",
        status: "sent", toEmail: "dana@example.com", createdAt: 1,
      }),
    );
    await t.run(async (ctx) => {
      await recordSpamComplaint(ctx, (await ctx.db.get(comm))!);
    });
    for (const id of [dana, dana2]) await asA.mutation(api.contacts.update, { id, primaryEmail: `${id}@moved.test` });
    const fresh = (await newContact(asA, "dana@example.com")) as Id<"contacts">;
    expect(await rowsOf(t, fresh)).toEqual([expect.objectContaining({ source: "spam_complaint", note: SPAM_CARRIED_NOTE })]);
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: fresh, reason: "she called" })).rejects.toThrow(SPAM_RESTART_REFUSAL);

    const sam = await createTestContact(t, orgA, { primaryName: "Sam Seller", primaryEmail: "sam@seller.test" });
    await asA.mutation(api.emailOptOut.stop, { contactId: sam, note: "asked by phone" });
    await asA.mutation(api.contacts.update, { id: sam, primaryEmail: "sam.new@seller.test" });
    const samAgain = (await newContact(asA, "sam@seller.test", "Sam S")) as Id<"contacts">;
    expect(await rowsOf(t, samAgain)).toEqual([expect.objectContaining({ source: "carried", note: CARRIED_NOTE })]);
    // An agent's stop: the agent may switch it back on, with a reason; that switches the address on too.
    await asA.mutation(api.emailOptOut.restart, { contactId: samAgain, reason: "Sam called to ask" });
    expect(await flag(t, samAgain)).toBe(false);
    expect((await decisionsAt(t, orgA, "sam@seller.test")).at(-1)).toMatchObject({ decision: "on", lift: "agent" });
  });

  it("an old link pressed when no contact holds its address any more records the stop and says so truthfully (P2)", async () => {
    const { t, orgA, dana, dana2, asA } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId: orgA, contactId: dana, channel: "email", direction: "outbound", subject: "Spring", body: "<p>x</p>",
        status: "sent", toEmail: "dana@example.com", createdAt: 1,
      }),
    );
    const token = await tokenFor(dana);
    await t.run(async (ctx) => {
      await ctx.db.patch(dana, { primaryEmail: "dana.new@example.com" });
      await ctx.db.patch(dana2, { primaryEmail: "dana2.new@example.com" });
    });
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "subscribed" });
    expect(await t.mutation(api.unsubscribe.stop, { token })).toBe("stopped");
    expect(await decisionsAt(t, orgA, "dana@example.com")).toEqual([expect.objectContaining({ decision: "stopped", source: "link" })]);
    expect(await t.query(api.unsubscribe.lookup, { token })).toMatchObject({ state: "unsubscribed", canAskAgain: false });
    // Nothing on the contacts that left; a contact added at that address later is stopped.
    expect(await flag(t, dana)).toBe(false);
    const later = (await newContact(asA, "dana@example.com")) as Id<"contacts">;
    expect(await flag(t, later)).toBe(true);
  });

  it("link, then a spam complaint, then an email edit: the card follows the complaint and offers no switch back (P3, S-1)", async () => {
    const { t, orgA, dana, asA } = await setup();
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    const comm = await t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId: orgA, contactId: dana, channel: "email", direction: "outbound", subject: "Spring", body: "<p>x</p>",
        status: "sent", toEmail: "dana@example.com", createdAt: 1,
      }),
    );
    await t.run(async (ctx) => {
      await recordSpamComplaint(ctx, (await ctx.db.get(comm))!);
    });
    const before = (await rowsOf(t, dana)).length;
    await asA.mutation(api.contacts.update, { id: dana, primaryEmail: "dana.new@example.com" });
    // Nothing written over the complaint.
    expect((await rowsOf(t, dana)).length).toBe(before);
    expect(await asA.query(api.emailOptOut.forContact, { contactId: dana })).toMatchObject({
      spam: true, link: false, askToConfirm: { available: false },
    });
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "she called" })).rejects.toThrow(SPAM_RESTART_REFUSAL);
    await expect(asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana })).rejects.toThrow(SPAM_RESTART_REFUSAL);
  });

  it("the press limit is per link, and a limited press still makes sure the stop stands (P5, S-2)", async () => {
    const { t, orgA, dana } = await setup();
    stubServices();
    await t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId: orgA, contactId: dana, channel: "email", direction: "outbound", subject: "Old", body: "<p>x</p>",
        status: "sent", toEmail: "dana.old@example.com", createdAt: 1,
      }),
    );
    const old = await tokenFor(dana, "dana.old@example.com");
    for (let i = 0; i < 11; i++) expect(await t.mutation(api.unsubscribe.stop, { token: old })).toBe("stopped");
    // The current link is not held back by the old one's presses.
    const current = await tokenFor(dana);
    expect(await t.mutation(api.unsubscribe.stop, { token: current })).toBe("stopped");
    expect(await flag(t, dana)).toBe(true);
    // Spend the current link's limit, switch back on, and press once more: the stop is written again.
    for (let i = 0; i < 10; i++) await t.mutation(api.unsubscribe.stop, { token: current });
    await t.run(async (ctx) => {
      const { recordLinkRestart } = await import("../lib/emailOptOut");
      await recordLinkRestart(ctx, (await ctx.db.get(dana))!, "person");
    });
    expect(await flag(t, dana)).toBe(false);
    expect(await t.mutation(api.unsubscribe.stop, { token: current })).toBe("stopped");
    expect(await flag(t, dana)).toBe(true);
    expect((await decisionsAt(t, orgA, "dana@example.com")).at(-1)).toMatchObject({ decision: "stopped", source: "link" });
  });

  it("the card names the press, its date and whose it was, not a later carry (P6, S-3)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-02T12:00:00Z"));
    const { t, dana, asA } = await setup();
    await t.run((ctx) => ctx.db.patch(dana, {}));
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    const pressedAt = Date.now();
    vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
    const later = (await asA.mutation(api.contacts.create, { primaryName: "Dana Again", primaryEmail: "dana@example.com" })) as Id<"contacts">;
    expect(await asA.query(api.emailOptOut.forContact, { contactId: later })).toMatchObject({ link: true, linkByOther: true, linkAt: pressedAt });
    expect(await asA.query(api.emailOptOut.forContact, { contactId: dana })).toMatchObject({ link: true, linkByOther: false, linkAt: pressedAt });
  });

  it("a contact with no email stopped by an agent: the stop stays on it, and its new address gets that stop (case a)", async () => {
    const { t, orgA, asA } = await setup();
    const nomail = await createTestContact(t, orgA, { primaryName: "No Mail" });
    await t.run((ctx) => ctx.db.patch(nomail, { primaryEmail: undefined }));
    await asA.mutation(api.emailOptOut.stop, { contactId: nomail, note: "asked in person" });
    expect(await rowsOf(t, nomail)).toEqual([expect.objectContaining({ source: "agent", address: "" })]);
    await asA.mutation(api.contacts.update, { id: nomail, primaryEmail: "nomail.now@example.com" });
    expect(await flag(t, nomail)).toBe(true);
    expect(await decisionsAt(t, orgA, "nomail.now@example.com")).toEqual([expect.objectContaining({ decision: "stopped", source: "agent", contactId: nomail })]);
    const fresh = (await newContact(asA, "nomail.now@example.com")) as Id<"contacts">;
    expect(await flag(t, fresh)).toBe(true);
  });

  it("a stop on a household address does not stop the contact, and cannot be lifted through it (M-1)", async () => {
    const { t, orgA, asA } = await setup();
    stubServices();
    const wanda = await createTestContact(t, orgA, { primaryName: "Wanda", primaryEmail: "wanda@example.com" });
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(wanda, "wanda@example.com") });
    const xavier = (await asA.mutation(api.contacts.create, {
      primaryName: "Xavier", primaryEmail: "xavier@example.com", spouseEmail: "wanda@example.com",
    })) as Id<"contacts">;
    expect(await flag(t, xavier)).toBeFalsy();
    expect(await asA.query(api.emailOptOut.forContact, { contactId: xavier })).toMatchObject({ unsubscribed: false, link: false });
    // Xavier's own unsubscribe and confirmation concern xavier@ only: wanda@ stays stopped.
    const token = await tokenFor(xavier, "xavier@example.com");
    await t.mutation(api.unsubscribe.stop, { token });
    const prepared = await t.mutation(internal.unsubscribe.prepareAgain, { token });
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: (prepared as { againToken: string }).againToken })).toBe("restarted");
    expect((await decisionsAt(t, orgA, "wanda@example.com")).at(-1)).toMatchObject({ decision: "stopped", source: "link" });
    expect(await flag(t, wanda)).toBe(true);
    // A new contact at wanda@ is stopped.
    const fresh = (await asA.mutation(api.contacts.create, { primaryName: "Wanda Again", primaryEmail: "wanda@example.com" })) as Id<"contacts">;
    expect(await flag(t, fresh)).toBe(true);
  });

  it("under the agent's ask, a same-address contact with its own agent stop stays stopped; fan-out copies are lifted (S-4)", async () => {
    const { t, orgA, dana, dana2, asA } = await setup();
    stubServices();
    const dana3 = await createTestContact(t, orgA, { primaryName: "Dana Three", primaryEmail: "dana@example.com" });
    // The agent records dana2's own request; then the person unsubscribes with the link (dana3 gets a copy).
    await asA.mutation(api.emailOptOut.stop, { contactId: dana2, note: "Dana's partner asked by phone" });
    await t.run((ctx) => ctx.db.patch(dana3, { unsubscribed: false }));
    await t.run(async (ctx) => {
      const rows = await ctx.db.query("emailOptOutRecords").withIndex("by_contactId", (q) => q.eq("contactId", dana3)).collect();
      for (const row of rows) await ctx.db.delete(row._id);
    });
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    expect((await rowsOf(t, dana3)).at(-1)).toMatchObject({ note: LINK_SAME_ADDRESS_NOTE });
    await asA.mutation(api.emailOptOut.askToConfirm, { contactId: dana });
    expect(await t.mutation(api.unsubscribe.confirmAgain, { token: await askedToken(t) })).toBe("restarted");
    expect(await flag(t, dana)).toBe(false);
    expect(await flag(t, dana3)).toBe(false);
    expect(await flag(t, dana2)).toBe(true);
    expect(orgA).toBeTruthy();
  });

  it("a rotation of the link secret never turns a confirmed address back into a stopped one (P4)", async () => {
    const { t, dana, asA } = await setup();
    stubServices();
    const token = await tokenFor(dana);
    await t.mutation(api.unsubscribe.stop, { token });
    const prepared = await t.mutation(internal.unsubscribe.prepareAgain, { token });
    await t.mutation(api.unsubscribe.confirmAgain, { token: (prepared as { againToken: string }).againToken });
    for (const secret of [btoa("y".repeat(32)), btoa("z".repeat(32))]) {
      vi.stubEnv("UNSUBSCRIBE_LINK_SECRET", secret);
      vi.stubEnv("UNSUBSCRIBE_LINK_SECRET_PREVIOUS", "");
      await asA.mutation(api.contacts.update, { id: dana, spouseEmail: `spouse-${secret.slice(0, 4)}@example.com` });
      expect(await flag(t, dana)).toBe(false);
    }
  });
});

describe("the backfill of address decisions", () => {
  it("files each older record by what was sent and the main email now (both when they differ); a lift follows its stop; a rerun does nothing", async () => {
    const { t, orgA, dana, dana2 } = await setup();
    const asA = t.withIdentity(makeIdentity("org_a"));
    const sam = await createTestContact(t, orgA, { primaryName: "Sam", primaryEmail: "sam@seller.test" });
    const lee = await createTestContact(t, orgA, { primaryName: "Lee", primaryEmail: "lee.new@example.com" });
    const amanda = await createTestContact(t, orgA, { primaryName: "Amanda", primaryEmail: "amanda@example.com" });
    const email = (contactId: Id<"contacts">, toEmail: string, createdAt: number, status: "sent" | "complained" = "sent") =>
      ({ organizationId: orgA, contactId, channel: "email" as const, direction: "outbound" as const, subject: "Hi", body: "<p>x</p>", status, toEmail, createdAt });
    await t.run(async (ctx) => {
      // What was sent: Dana at her address; Sam at an address he has since changed; Lee complained at his old one.
      await ctx.db.insert("communications", email(dana, "dana@example.com", 5));
      await ctx.db.insert("communications", email(sam, "sam.old@seller.test", 15));
      // Sent after Sam's stop: it does not decide where the stop or its lift goes.
      await ctx.db.insert("communications", email(sam, "sam.third@seller.test", 25));
      await ctx.db.insert("communications", email(lee, "lee.old@example.com", 40, "complained"));
      await ctx.db.insert("communications", email(lee, "lee.new@example.com", 50));
      // Rows from before addresses were kept.
      await ctx.db.patch(dana, { unsubscribed: true });
      await ctx.db.patch(dana2, { unsubscribed: true });
      await ctx.db.patch(lee, { unsubscribed: true });
      await ctx.db.insert("emailOptOutRecords", { organizationId: orgA, contactId: dana, action: "stopped", source: "link", clerkUserId: "system", note: LINK_NOTE, createdAt: 10 });
      // Never emailed: its main email now.
      await ctx.db.insert("emailOptOutRecords", { organizationId: orgA, contactId: dana2, action: "stopped", source: "link", clerkUserId: "system", note: LINK_SAME_ADDRESS_NOTE, createdAt: 10 });
      await ctx.db.insert("emailOptOutRecords", { organizationId: orgA, contactId: sam, action: "stopped", source: "agent", clerkUserId: "u", createdAt: 20 });
      await ctx.db.insert("emailOptOutRecords", { organizationId: orgA, contactId: sam, action: "restarted", source: "agent", clerkUserId: "u", note: "called", createdAt: 30 });
      await ctx.db.insert("emailOptOutRecords", { organizationId: orgA, contactId: lee, action: "stopped", source: "spam_complaint", clerkUserId: "system", note: "Marked one of your emails as spam.", createdAt: 60 });
      // Seed data: the flag with no record.
      await ctx.db.patch(amanda, { unsubscribed: true });
    });
    expect(await t.mutation(internal.emailOptOut.backfillAddressDecisions, { phase: "emails", cursor: null })).toMatchObject({ phase: "emails", isDone: false });
    expect(await t.mutation(internal.emailOptOut.backfillAddressDecisions, { phase: "records", cursor: null, checked: true })).toMatchObject({ phase: "records", done: 5, isDone: false });
    expect(await t.mutation(internal.emailOptOut.backfillAddressDecisions, { phase: "contacts", cursor: null })).toMatchObject({ phase: "contacts", done: 1, isDone: false });
    expect(await t.mutation(internal.emailOptOut.backfillAddressDecisions, { phase: "states", cursor: null })).toMatchObject({ phase: "states", done: 0, isDone: true });
    expect(await decisionsAt(t, orgA, "dana@example.com")).toEqual([
      expect.objectContaining({ decision: "stopped", source: "link", createdAt: 10, contactId: dana }),
      expect.objectContaining({ decision: "stopped", source: "link", createdAt: 10, contactId: dana2 }),
    ]);
    expect((await rowsOf(t, dana2))[0]).toMatchObject({ address: "dana@example.com" });
    // Sam: emailed at an address he has since changed, so both; the record names his main email. His lift
    // follows the stop, so neither address is left stopped.
    for (const address of ["sam.old@seller.test", "sam@seller.test"]) {
      expect(await decisionsAt(t, orgA, address)).toEqual([
        expect.objectContaining({ decision: "stopped", source: "agent", createdAt: 20 }),
        expect.objectContaining({ decision: "on", lift: "agent", createdAt: 30 }),
      ]);
    }
    expect(await decisionsAt(t, orgA, "sam.third@seller.test")).toEqual([]);
    expect((await rowsOf(t, sam)).map((row) => row.address)).toEqual(["sam@seller.test", "sam@seller.test"]);
    // Lee's complaint goes under the address that complained (nearest complained email) only.
    expect(await decisionsAt(t, orgA, "lee.old@example.com")).toEqual([expect.objectContaining({ decision: "stopped", source: "spam_complaint" })]);
    expect(await decisionsAt(t, orgA, "lee.new@example.com")).toEqual([]);
    expect(await decisionsAt(t, orgA, "amanda@example.com")).toEqual([expect.objectContaining({ decision: "stopped", source: "agent" })]);
    expect(await rowsOf(t, amanda)).toEqual([expect.objectContaining({ note: LEGACY_STOP_NOTE, address: "amanda@example.com" })]);
    // The current-state rows agree with the decisions.
    const states = await t.run((ctx) => ctx.db.query("emailAddressStates").collect());
    expect(Object.fromEntries(states.map((row) => [row.address, row.stopped]))).toEqual({
      "dana@example.com": true, "sam.old@seller.test": false, "sam@seller.test": false, "lee.old@example.com": true, "amanda@example.com": true,
    });
    // Afterwards: a new contact at Dana's address is stopped by the link; one at Sam's current address is not.
    await t.run((ctx) => ctx.db.patch(dana, { primaryEmail: "elsewhere@example.com" }));
    const fresh = (await asA.mutation(api.contacts.create, { primaryName: "New", primaryEmail: "dana@example.com" })) as Id<"contacts">;
    expect(await rowsOf(t, fresh)).toEqual([expect.objectContaining({ note: LINK_CARRIED_NOTE })]);
    const samNew = (await asA.mutation(api.contacts.create, { primaryName: "Sam N", primaryEmail: "sam@seller.test" })) as Id<"contacts">;
    expect(await flag(t, samNew)).toBe(false);
    // A rerun changes nothing.
    for (const phase of ["records", "contacts", "states"] as const) {
      expect(await t.mutation(internal.emailOptOut.backfillAddressDecisions, { phase, cursor: null, checked: true })).toMatchObject({ done: 0 });
    }
  });

  const backfillAll = async (t: T) => {
    expect(await t.mutation(internal.emailOptOut.backfillAddressDecisions, { phase: "emails", cursor: null })).not.toHaveProperty("refused");
    for (const phase of ["records", "contacts", "states"] as const) {
      await t.mutation(internal.emailOptOut.backfillAddressDecisions, { phase, cursor: null, checked: true });
    }
  };
  const oldRecord = (t: T, orgA: Id<"organizations">, contactId: Id<"contacts">, action: "stopped" | "restarted", createdAt: number, note: string) =>
    t.run(async (ctx) => {
      await ctx.db.insert("emailOptOutRecords", { organizationId: orgA, contactId, action, source: "agent", clerkUserId: "user_test_default", byName: "Sam Agent", note, createdAt });
      await ctx.db.patch(contactId, { unsubscribed: action === "stopped" });
    });
  const sentTo = (t: T, orgA: Id<"organizations">, contactId: Id<"contacts">, toEmail: string, createdAt: number) =>
    t.run((ctx) =>
      ctx.db.insert("communications", { organizationId: orgA, contactId, channel: "email", direction: "outbound", subject: "s", body: "<p>x</p>", status: "sent", toEmail, createdAt }),
    );

  it("A1: an agent's stop on a contact never emailed still carries to a new contact at its address, before and after the backfill", async () => {
    const { t, orgA } = await setup();
    const asA = t.withIdentity(makeIdentity("org_a"));
    const xena = await createTestContact(t, orgA, { primaryName: "Xena", primaryEmail: "x@example.com" });
    await oldRecord(t, orgA, xena, "stopped", 1000, "phoned: no emails");
    const before = (await asA.mutation(api.contacts.create, { primaryName: "Before", primaryEmail: "x@example.com" })) as Id<"contacts">;
    await backfillAll(t);
    const after = (await asA.mutation(api.contacts.create, { primaryName: "After", primaryEmail: "x@example.com" })) as Id<"contacts">;
    expect([await flag(t, before), await flag(t, after), await flag(t, xena)]).toEqual([true, true, true]);
    expect((await rowsOf(t, xena))[0]).toMatchObject({ address: "x@example.com" });
  });

  it("A2: emailed at an old address, then an agent's stop after the email changed: both addresses are stopped", async () => {
    const { t, orgA } = await setup();
    const asA = t.withIdentity(makeIdentity("org_a"));
    const xena = await createTestContact(t, orgA, { primaryName: "Xena", primaryEmail: "x@example.com" });
    await sentTo(t, orgA, xena, "x.old@example.com", 500);
    await oldRecord(t, orgA, xena, "stopped", 1000, "phoned after changing her email");
    await backfillAll(t);
    expect(await decisionsAt(t, orgA, "x@example.com")).toEqual([expect.objectContaining({ decision: "stopped", source: "agent" })]);
    expect(await decisionsAt(t, orgA, "x.old@example.com")).toEqual([expect.objectContaining({ decision: "stopped", source: "agent" })]);
    expect(await flag(t, (await asA.mutation(api.contacts.create, { primaryName: "Dup", primaryEmail: "x@example.com" })) as Id<"contacts">)).toBe(true);
    expect(await flag(t, (await asA.mutation(api.contacts.create, { primaryName: "Someone", primaryEmail: "x.old@example.com" })) as Id<"contacts">)).toBe(true);
  });

  it("A3 (Xena and Yuri): a switch back on lands under the same address as the stop it lifts, so flag, list and card agree", async () => {
    const { t, orgA } = await setup();
    const asA = t.withIdentity(makeIdentity("org_a"));
    const xena = await createTestContact(t, orgA, { primaryName: "Xena", primaryEmail: "x@example.com" });
    const yuri = await createTestContact(t, orgA, { primaryName: "Yuri", primaryEmail: "x@example.com" });
    await sentTo(t, orgA, xena, "x@example.com", 500);
    await oldRecord(t, orgA, xena, "stopped", 1000, "Xena phoned");
    await oldRecord(t, orgA, yuri, "stopped", 1000, SAME_ADDRESS_STOP_NOTE);
    await oldRecord(t, orgA, yuri, "restarted", 2000, "Yuri asked for the newsletter again");
    await backfillAll(t);
    const recipients = (await newsletterReaches(t, { organizationId: orgA, recipientFilter: "all" })).recipients;
    expect(await flag(t, yuri)).toBe(false);
    expect(recipients.some((contact: { _id: Id<"contacts"> }) => contact._id === yuri)).toBe(true);
    expect(await asA.query(api.emailOptOut.forContact, { contactId: yuri })).toMatchObject({ unsubscribed: false });
    expect((await decisionsAt(t, orgA, "x@example.com")).at(-1)).toMatchObject({ decision: "on", lift: "agent", createdAt: 2000 });
    expect(await flag(t, xena)).toBe(true);
  });

  it("A3, then a change to Yuri's email that lands back on x@ (a carry): Yuri's own later switch back on still holds for him", async () => {
    const { t, orgA } = await setup();
    const xena = await createTestContact(t, orgA, { primaryName: "Xena", primaryEmail: "x@example.com" });
    const yuri = await createTestContact(t, orgA, { primaryName: "Yuri", primaryEmail: "x@example.com" });
    await sentTo(t, orgA, xena, "x@example.com", 500);
    await oldRecord(t, orgA, xena, "stopped", 1000, "Xena phoned");
    await oldRecord(t, orgA, yuri, "stopped", 1000, SAME_ADDRESS_STOP_NOTE);
    await oldRecord(t, orgA, yuri, "restarted", 2000, "Yuri asked for the newsletter again");
    await backfillAll(t);
    expect(await t.run((ctx) => carryEmailStop(ctx, yuri, null))).toBe(false);
    expect(await flag(t, yuri)).toBe(false);
    expect(await flag(t, xena)).toBe(true);
  });

  it("the Delgado walk: a copied stop says whose it was; a contact newly at the address starts stopped though Luis was switched back on", async () => {
    const { t, orgA, asA } = await setup();
    const rosa = await createTestContact(t, orgA, { primaryName: "Rosa Delgado", primaryEmail: "delgado.family@example.com" });
    const luis = await createTestContact(t, orgA, { primaryName: "Luis Delgado", primaryEmail: "delgado.family@example.com" });
    await asA.mutation(api.emailOptOut.stop, { contactId: rosa, note: "On a call today" });
    // Luis was stopped because Rosa asked: the card says so, and names her.
    expect(await asA.query(api.emailOptOut.forContact, { contactId: luis })).toMatchObject({
      unsubscribed: true, copied: true, carried: false, stoppedBy: "Rosa Delgado", note: null,
      sameAddress: { count: 1, sharing: ["Rosa Delgado"] },
    });
    // Rosa's own stop: what is known, and the agent's note.
    expect(await asA.query(api.emailOptOut.forContact, { contactId: rosa })).toMatchObject({
      copied: false, stoppedBy: null, note: "On a call today", noteBy: "Sam Agent", sameAddress: { sharing: ["Luis Delgado"] },
    });
    await asA.mutation(api.emailOptOut.restart, { contactId: luis, reason: "Luis asked on a call to get the newsletter" });
    expect(await flag(t, luis)).toBe(false);
    // The address now reads on (Luis's lift), but Rosa's own stop stands: a new contact there starts stopped.
    expect((await decisionsAt(t, orgA, "delgado.family@example.com")).at(-1)).toMatchObject({ decision: "on" });
    const rosaD = await asA.mutation(api.contacts.create, { primaryName: "Rosa D.", primaryEmail: "Delgado.Family@example.com" });
    expect(await flag(t, rosaD)).toBe(true);
    expect((await rowsOf(t, rosaD)).at(-1)).toMatchObject({ action: "stopped", source: "carried", note: CARRIED_NOTE });
    expect(await asA.query(api.emailOptOut.forContact, { contactId: rosaD })).toMatchObject({
      unsubscribed: true, carried: true, stoppedBy: "Rosa Delgado",
    });
    // An agent's stop: the agent may switch the new contact on with a reason, as for any carried stop.
    await asA.mutation(api.emailOptOut.restart, { contactId: rosaD, reason: "Rosa D. is a different person" });
    expect(await flag(t, rosaD)).toBe(false);
    // Luis keeps his own switch back on.
    expect(await flag(t, luis)).toBe(false);
  });

  /** Rosa stopped by the agent, Luis (same address) switched back on: the address reads on, Rosa's own stop stands. */
  async function delgados() {
    const s = await setup();
    const rosa = await createTestContact(s.t, s.orgA, { primaryName: "Rosa Delgado", primaryEmail: "delgado@example.com" });
    const luis = await createTestContact(s.t, s.orgA, { primaryName: "Luis Delgado", primaryEmail: "delgado@example.com" });
    await s.asA.mutation(api.emailOptOut.stop, { contactId: rosa });
    await s.asA.mutation(api.emailOptOut.restart, { contactId: luis, reason: "Luis asked to get the newsletter" });
    return { ...s, rosa, luis };
  }

  it("R3 (Ana): the email normaliser, or re-saving the same email, never applies the other-holder rule: her mailbox did not change", async () => {
    const { t, orgA, asA } = await delgados();
    // Saved before emails were normalised, so the fan-out of Rosa's stop never saw her.
    const ana = await t.run((ctx) => ctx.db.insert("contacts", { organizationId: orgA, primaryName: "Ana Delgado", primaryEmail: "Delgado@Example.com", createdAt: 1 }));
    await t.mutation(internal.contacts.normalizeLegacyEmails, { cursor: null });
    expect((await t.run((ctx) => ctx.db.get(ana)))?.primaryEmail).toBe("delgado@example.com");
    expect(await flag(t, ana)).toBe(false);
    // Saving her card with the same email (or only a household email) is not a move either.
    await asA.mutation(api.contacts.update, { id: ana, primaryEmail: "delgado@example.com", primaryPhone: "239-555-0101" });
    await asA.mutation(api.contacts.update, { id: ana, spouseEmail: "home@example.com" });
    expect(await flag(t, ana)).toBe(false);
    expect(await rowsOf(t, ana)).toEqual([]);
    // Moving onto the address is: someone else newly at it starts stopped.
    const tia = await createTestContact(t, orgA, { primaryName: "Tia Delgado", primaryEmail: "tia@example.com" });
    await asA.mutation(api.contacts.update, { id: tia, primaryEmail: "delgado@example.com" });
    expect(await flag(t, tia)).toBe(true);
  });

  it("R4 (Nina): only a switch back on filed for this address exempts a contact newly at it", async () => {
    const { t, orgA, asA } = await delgados();
    const nina = await createTestContact(t, orgA, { primaryName: "Nina Park", primaryEmail: "nina@example.com" });
    await asA.mutation(api.emailOptOut.stop, { contactId: nina });
    await asA.mutation(api.emailOptOut.restart, { contactId: nina, reason: "Nina asked to get the newsletter" });
    // Her switch back on was about nina@, newer than Rosa's stop: it does not cover the Delgado address.
    await asA.mutation(api.contacts.update, { id: nina, primaryEmail: "delgado@example.com" });
    expect(await flag(t, nina)).toBe(true);
    expect((await rowsOf(t, nina)).at(-1)).toMatchObject({ action: "stopped", source: "carried", address: "delgado@example.com" });
  });

  it("R7: a lift filled by the lazy path lands under every address its stop was filed under", async () => {
    const { t, orgA, asA } = await setup();
    const alice = await createTestContact(t, orgA, { primaryName: "Alice Couple", primaryEmail: "couple@example.com" });
    await sentTo(t, orgA, alice, "couple@example.com", 500);
    await t.run((ctx) => ctx.db.patch(alice, { primaryEmail: "alice@example.com" }));
    await oldRecord(t, orgA, alice, "stopped", 1000, "Alice phoned");
    await oldRecord(t, orgA, alice, "restarted", 2000, "Alice asked again");
    // The batch filed the stop under both addresses (nobody else holds couple@)...
    const [stopRow] = await rowsOf(t, alice);
    await t.run((ctx) => backfillRecord(ctx, stopRow));
    expect((await decisionsAt(t, orgA, "couple@example.com")).map((row) => row.decision)).toEqual(["stopped"]);
    // ...and the lazy path, run by a contact added at Alice's address, fills the lift: both addresses read on.
    await asA.mutation(api.contacts.create, { primaryName: "Alice C", primaryEmail: "alice@example.com" });
    expect((await decisionsAt(t, orgA, "couple@example.com")).at(-1)).toMatchObject({ decision: "on" });
    expect((await decisionsAt(t, orgA, "alice@example.com")).at(-1)).toMatchObject({ decision: "on" });
  });

  it("the lazy path files an older stop under the main address only, so a holder stored as Couple@Example.com is never stopped by it", async () => {
    const { t, orgA, asA } = await setup();
    const bob = await t.run((ctx) => ctx.db.insert("contacts", { organizationId: orgA, primaryName: "Bob Couple", primaryEmail: "Couple@Example.com", createdAt: 1 }));
    const alice = await createTestContact(t, orgA, { primaryName: "Alice Couple", primaryEmail: "couple@example.com" });
    await sentTo(t, orgA, alice, "couple@example.com", 500);
    await t.run((ctx) => ctx.db.patch(alice, { primaryEmail: "alice@example.com" }));
    await oldRecord(t, orgA, alice, "stopped", 1000, "Alice phoned");
    // A contact added at Alice's address brings her older record up to date (the lazy path).
    const other = await asA.mutation(api.contacts.create, { primaryName: "Alice C", primaryEmail: "alice@example.com" });
    expect((await rowsOf(t, alice))[0].address).toBe("alice@example.com");
    expect(await decisionsAt(t, orgA, "alice@example.com")).toEqual([expect.objectContaining({ decision: "stopped" })]);
    expect(await decisionsAt(t, orgA, "couple@example.com")).toEqual([]);
    expect(await flag(t, other)).toBe(true);
    const list = await newsletterReaches(t, { organizationId: orgA, recipientFilter: "all" });
    expect(list.stoppedButOn).toEqual([]);
    expect(await flag(t, bob)).toBe(false);
  });

  it("B2: a couple shared an address; one moved away and then asked to stop: the other, still at it, keeps getting emails", async () => {
    const { t, orgA } = await setup();
    const asA = t.withIdentity(makeIdentity("org_a"));
    const bob = await createTestContact(t, orgA, { primaryName: "Bob Couple", primaryEmail: "couple@example.com" });
    const alice = await createTestContact(t, orgA, { primaryName: "Alice Couple", primaryEmail: "couple@example.com" });
    await sentTo(t, orgA, bob, "couple@example.com", 400);
    await sentTo(t, orgA, alice, "couple@example.com", 500);
    await t.run((ctx) => ctx.db.patch(alice, { primaryEmail: "alice@example.com" }));
    await oldRecord(t, orgA, alice, "stopped", 1000, "Alice phoned: no more emails to her");
    await backfillAll(t);
    expect(await decisionsAt(t, orgA, "alice@example.com")).toEqual([expect.objectContaining({ decision: "stopped", source: "agent" })]);
    expect(await decisionsAt(t, orgA, "couple@example.com")).toEqual([]);
    const list = await newsletterReaches(t, { organizationId: orgA, recipientFilter: "all" });
    expect(list.recipients.some((contact: { _id: Id<"contacts"> }) => contact._id === bob)).toBe(true);
    expect(list.stoppedButOn).toEqual([]);
    expect(await flag(t, bob)).toBe(false);
    expect(await flag(t, alice)).toBe(true);
    // Had nobody held the old address, it would have been stopped as well (A2).
    expect(await asA.query(api.emailOptOut.forContact, { contactId: bob })).toMatchObject({ unsubscribed: false });
  });

  it("B6: the backfill will not start while an email is not yet normalised (Bob saved as Couple@Example.com); after the normaliser, Bob is kept", async () => {
    const { t, orgA } = await setup();
    const bob = await t.run((ctx) => ctx.db.insert("contacts", { organizationId: orgA, primaryName: "Bob Couple", primaryEmail: "Couple@Example.com", createdAt: 1 }));
    const alice = await createTestContact(t, orgA, { primaryName: "Alice Couple", primaryEmail: "couple@example.com" });
    await sentTo(t, orgA, alice, "couple@example.com", 500);
    await t.run((ctx) => ctx.db.patch(alice, { primaryEmail: "alice@example.com" }));
    await oldRecord(t, orgA, alice, "stopped", 1000, "Alice phoned");
    const refused = await t.mutation(internal.emailOptOut.backfillAddressDecisions, { phase: "emails", cursor: null });
    expect(refused).toMatchObject({ refused: BACKFILL_NEEDS_NORMALIZED_EMAILS });
    expect(refused.refused).toContain("contacts:normalizeLegacyEmails");
    // Starting at the records phase without the check is refused too; nothing was written.
    expect(await t.mutation(internal.emailOptOut.backfillAddressDecisions, { phase: "records", cursor: null })).toHaveProperty("refused");
    expect((await rowsOf(t, alice))[0].address).toBeUndefined();
    await t.mutation(internal.contacts.normalizeLegacyEmails, { cursor: null });
    await backfillAll(t);
    expect(await decisionsAt(t, orgA, "couple@example.com")).toEqual([]);
    expect(await decisionsAt(t, orgA, "alice@example.com")).toEqual([expect.objectContaining({ decision: "stopped" })]);
    const list = await newsletterReaches(t, { organizationId: orgA, recipientFilter: "all" });
    expect(list.recipients.some((contact: { _id: Id<"contacts"> }) => contact._id === bob)).toBe(true);
    expect(list.stoppedButOn).toEqual([]);
  });

  it("B3: a lift backfilled after its stop reuses the addresses the stop was filed under, even after an email change", async () => {
    const { t, orgA } = await setup();
    const asA = t.withIdentity(makeIdentity("org_a"));
    const xena = await createTestContact(t, orgA, { primaryName: "Xena", primaryEmail: "x@example.com" });
    await oldRecord(t, orgA, xena, "stopped", 1000, "phoned");
    await oldRecord(t, orgA, xena, "restarted", 2000, "changed her mind");
    const [stop, lift] = await rowsOf(t, xena);
    await t.run(async (ctx) => {
      await backfillRecord(ctx, (await ctx.db.get(stop._id))!);
    });
    await asA.mutation(api.contacts.update, { id: xena, primaryEmail: "x.new@example.com" });
    await t.run(async (ctx) => {
      await backfillRecord(ctx, (await ctx.db.get(lift._id))!);
    });
    expect(await decisionsAt(t, orgA, "x@example.com")).toEqual([
      expect.objectContaining({ decision: "stopped", createdAt: 1000 }),
      expect.objectContaining({ decision: "on", lift: "agent", createdAt: 2000 }),
    ]);
    expect(await decisionsAt(t, orgA, "x.new@example.com")).toEqual([]);
    expect((await rowsOf(t, xena)).map((row) => row.address)).toEqual(["x@example.com", "x@example.com"]);
    const fresh = (await asA.mutation(api.contacts.create, { primaryName: "New at x", primaryEmail: "x@example.com" })) as Id<"contacts">;
    expect(await flag(t, fresh)).toBe(false);
  });

  it("a carry brings older rows at the address up to date by the same rule (bringUpToDate)", async () => {
    const { t, orgA, dana, dana2 } = await setup();
    const asA = t.withIdentity(makeIdentity("org_a"));
    await t.run(async (ctx) => {
      await ctx.db.insert("communications", {
        organizationId: orgA, contactId: dana, channel: "email", direction: "outbound", subject: "Hi", body: "<p>x</p>",
        status: "sent", toEmail: "dana@example.com", createdAt: 5,
      });
      await ctx.db.patch(dana, { unsubscribed: true });
      await ctx.db.insert("emailOptOutRecords", { organizationId: orgA, contactId: dana, action: "stopped", source: "link", clerkUserId: "system", note: LINK_NOTE, createdAt: 10 });
      await ctx.db.patch(dana2, { primaryEmail: "dana2@example.com" });
    });
    await asA.mutation(api.contacts.update, { id: dana2, primaryEmail: "dana@example.com" });
    expect(await rowsOf(t, dana2)).toEqual([expect.objectContaining({ note: LINK_CARRIED_NOTE })]);
    expect((await rowsOf(t, dana))[0]).toMatchObject({ address: "dana@example.com" });
  });

  it("the legacy email backfill carries a stop to a contact whose email it changes", async () => {
    const { t, orgA, dana } = await setup();
    await t.mutation(api.unsubscribe.stop, { token: await tokenFor(dana) });
    const legacy = await createTestContact(t, orgA, { primaryName: "Old Entry", primaryEmail: "x@example.com" });
    await t.run((ctx) => ctx.db.patch(legacy, { primaryEmail: " Dana@Example.com " }));
    await t.mutation(internal.contacts.normalizeLegacyEmails, { cursor: null });
    expect(await flag(t, legacy)).toBe(true);
    expect(await rowsOf(t, legacy)).toEqual([expect.objectContaining({ source: "link", note: LINK_CARRIED_NOTE, clerkUserId: "system" })]);
  });
});
