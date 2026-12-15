import { afterEach, describe, expect, it, vi } from "vitest";
import { Webhook } from "svix";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { countsAsContact } from "../lib/lastContacted";
import { PAGE_PEOPLE } from "../newsletters";
import { sendingLine, sentWord } from "../lib/newsletterText";
import { REPLIES_TO, createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

// The product's own web address is set up, so its unsubscribe links are real (lib/marketingReady).
vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));

/** These tests seed hundreds or thousands of rows: on a loaded machine they can take longer than the 5 s default. */
const HEAVY_TEST_MS = 60_000;

// The email service is a stubbed fetch and the webhook the usual signed stand-in: nothing is sent to anyone.
const secret = "whsec_" + Buffer.from("test-secret-with-sufficient-length").toString("base64");
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type T = ReturnType<typeof createTestConvex>;
/** The service's answer to one person's email ("drop": the connection drops, every time). */
type Behaviour = "ok" | "refuse" | "drop" | "busy" | "bad_key" | "key_used";
const ERRORS = {
  refuse: [422, "validation_error"], busy: [429, "daily_quota_exceeded"], bad_key: [401, "invalid_api_key"], key_used: [409, "invalid_idempotent_request"],
} as const;

/** Answers each email by whom it is to (`re_<their name>`), and keeps what it took. Waits between tries are skipped. */
function stubResend(answer: (address: string) => Behaviour = () => "ok") {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  const state = { answer };
  const sent: Array<{ to: string; from: string; reply_to?: string | string[]; key: string }> = [];
  const asked: string[] = [];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    const email = JSON.parse(String(init?.body)) as { to: string[]; from: string; reply_to?: string | string[] };
    const [to] = email.to;
    asked.push(to);
    const behaviour = state.answer(to);
    if (behaviour === "drop") throw new TypeError("fetch failed: connection reset");
    if (behaviour !== "ok") {
      const [statusCode, name] = ERRORS[behaviour];
      return new Response(JSON.stringify({ name, message: name, statusCode }), { status: statusCode, headers: { "content-type": "application/json" } });
    }
    sent.push({ ...email, to, key: new Headers(init?.headers).get("Idempotency-Key") ?? "" });
    return new Response(JSON.stringify({ id: `re_${to.split("@")[0]}` }), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, sent, asked, state };
}

const realSetTimeout = globalThis.setTimeout;
/** Waits for `work` without sitting through the pauses between tries. */
async function quickly<R>(work: () => Promise<R>): Promise<R> {
  vi.stubGlobal("setTimeout", (run: () => void, ms = 0) => realSetTimeout(run, ms >= 20_000 ? ms : 0));
  try {
    return await work();
  } finally {
    vi.stubGlobal("setTimeout", realSetTimeout);
  }
}

async function setup(count: number) {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const contacts: Id<"contacts">[] = [];
  for (let i = 0; i < count; i++) {
    contacts.push(await createTestContact(t, orgA, { primaryName: `Person ${String(i).padStart(3, "0")}`, primaryEmail: `p${i}@example.com` }));
  }
  const newsletterId = await t.run((ctx) =>
    ctx.db.insert("newsletters", {
      organizationId: orgA, name: "March", subject: "March market update", body: "<p>Prices</p>", recipientFilter: "all",
      replyTo: REPLIES_TO, recipientCount: count, status: "sending", createdAt: 1,
    }),
  );
  const send = () => quickly(() => t.action(internal.newsletterActions.sendNewsletter, { newsletterId }));
  const newsletter = () => t.run((ctx) => ctx.db.get(newsletterId));
  return { t, orgA, orgB, contacts, newsletterId, send, newsletter, asA: t.withIdentity(makeIdentity("org_a")) };
}
const rows = (t: T) => t.run(async (ctx) => (await ctx.db.query("communications").collect()).filter((row) => row.newsletterId));
const emailsUsed = (t: T, orgId: Id<"organizations">) =>
  t.run(async (ctx) => (await ctx.db.query("usageLedger").withIndex("by_organizationId", (q) => q.eq("organizationId", orgId)).first())?.emailsSent ?? 0);
const lastContacted = (t: T) => t.run(async (ctx) => (await ctx.db.query("contacts").collect()).map((c) => c.lastContactedAt).filter(Boolean));

let delivered = 0;
function post(t: T, type: string, data: Record<string, unknown>) {
  vi.stubEnv("RESEND_WEBHOOK_SECRET", secret);
  const body = JSON.stringify({ type, data });
  const time = new Date();
  const id = `msg_nl_${++delivered}`;
  return t.fetch("/resend-webhook", {
    method: "POST",
    body,
    headers: {
      "svix-id": id, "svix-timestamp": String(Math.floor(time.getTime() / 1000)), "svix-signature": new Webhook(secret).sign(id, time, body),
    },
  });
}

const alerts = (t: T) => t.run(async (ctx) => (await ctx.db.query("alerts").collect()).map((alert) => alert.message));
const statuses = async (t: T) => (await rows(t)).map((row) => row.status).sort();

describe("a newsletter keeps one record per recipient", () => {
  it("records every accepted email with its id, address and newsletter, counts them, and moves no one's Last contacted", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, orgA, contacts, newsletterId, send, newsletter } = await setup(60);
    const { sent } = stubResend();
    await send();
    const recorded = await rows(t);
    expect(recorded).toHaveLength(60);
    const byContact = new Map(recorded.map((row) => [row.contactId, row]));
    for (const i of [0, 59]) {
      expect(byContact.get(contacts[i])).toMatchObject({
        organizationId: orgA, channel: "email", direction: "outbound", status: "sent", subject: "March market update",
        externalId: `re_p${i}`, toEmail: `p${i}@example.com`, newsletterId,
      });
    }
    expect(byContact.get(contacts[0])?.body).toBeUndefined();
    // Each email's key is its record's, replies go to the agent, and nobody got it twice.
    expect(new Set(sent.map((email) => email.key))).toEqual(new Set(recorded.map((row) => `newsletter-${row._id}`)));
    expect([sent[0].reply_to].flat()).toEqual([REPLIES_TO]);
    expect(new Set(sent.map((email) => email.to)).size).toBe(60);
    expect(await emailsUsed(t, orgA)).toBe(60);
    expect(await lastContacted(t)).toEqual([]);
    expect(await newsletter()).toMatchObject({ status: "sent", recipientCount: 60, stats: { sent: 60 }, unconfirmed: 0, refused: 0 });
    expect(await alerts(t)).toEqual([]);
  });

  it("a workspace's name cannot break the From line", async () => {
    const { t, orgA, send } = await setup(1);
    await t.run((ctx) => ctx.db.patch(orgA, { name: 'Smith, Jones <x@evil.test> "Homes"' }));
    const { sent } = stubResend();
    await send();
    expect(sent[0].from).toMatch(/^[^<>"@,]+ <[^<>\s]+@[^<>\s]+>$/);
  });

  it("refused, unanswered and sent are told apart, and only what went is counted", async () => {
    const { t, orgA, send, newsletter } = await setup(8);
    const { asked } = stubResend((to) => (to === "p1@example.com" ? "refuse" : to === "p2@example.com" ? "drop" : to === "p3@example.com" ? "key_used" : "ok"));
    await send();
    expect(await statuses(t)).toEqual(["failed", "sent", "sent", "sent", "sent", "sent", "unconfirmed", "unconfirmed"]);
    // The unanswered one was tried three times, all with one key.
    expect(asked.filter((to) => to === "p2@example.com")).toHaveLength(3);
    expect(await newsletter()).toMatchObject({ status: "sent", recipientCount: 8, stats: { sent: 5 }, refused: 1, unconfirmed: 2 });
    expect(await emailsUsed(t, orgA)).toBe(5);
  });

  it("never sends to a contact from another workspace, whoever is named", async () => {
    const { t, orgB, newsletterId, send, newsletter } = await setup(0);
    const stranger = await createTestContact(t, orgB, { primaryName: "Stranger", primaryEmail: "s@example.com" });
    await t.run((ctx) => ctx.db.patch(newsletterId, { recipientFilter: "manual", recipientContactIds: [stranger] }));
    const { fetch } = stubResend();
    await send();
    expect(fetch).not.toHaveBeenCalled();
    expect(await rows(t)).toHaveLength(0);
    expect(await newsletter()).toMatchObject({ status: "failed", failedReason: "no_recipients" });
  });

  it("someone named twice gets it once", async () => {
    const { t, contacts, newsletterId, send } = await setup(2);
    await t.run((ctx) => ctx.db.patch(newsletterId, { recipientFilter: "manual", recipientContactIds: [contacts[0], contacts[1], contacts[0]] }));
    const { asked } = stubResend();
    await send();
    expect(asked.sort()).toEqual(["p0@example.com", "p1@example.com"]);
  });
});

describe("what stops everyone stops the send, and it can carry on", () => {
  it("too many emails for now: stops, says so once, keeps no record of those not tried, and carries on to only them", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, orgA, newsletterId, send, newsletter, asA } = await setup(40);
    let taken = 0;
    const { sent, asked, state } = stubResend(() => (taken++ < 30 ? "ok" : "busy"));
    await send();
    expect(await newsletter()).toMatchObject({ status: "sent", stoppedEarly: true, stopReason: "busy", recipientCount: 40, stats: { sent: 30 }, unconfirmed: 0, refused: 0 });
    expect(await rows(t)).toHaveLength(30);
    expect(asked.length).toBeLessThanOrEqual(45);
    expect(await alerts(t)).toEqual([
      'Your newsletter "March" did not go to everyone. 30 of 40 were sent. The rest were not sent. The email service would not take more emails for now, which can be its limit for the day.',
    ]);

    state.answer = () => "ok";
    await asA.mutation(api.newsletters.carryOn, { id: newsletterId });
    expect(await newsletter()).toMatchObject({ status: "sending" });
    await send();
    expect(new Set(sent.map((email) => email.to)).size).toBe(40);
    expect(sent).toHaveLength(40);
    const done = await newsletter();
    expect(done).toMatchObject({ status: "sent", recipientCount: 40, stats: { sent: 40 } });
    expect(done?.stoppedEarly).toBeUndefined();
    expect(done?.stopReason).toBeUndefined();
    expect(await emailsUsed(t, orgA)).toBe(40);
    await expect(asA.mutation(api.newsletters.carryOn, { id: newsletterId })).rejects.toThrow("Only a newsletter that stopped part-way can carry on.");
  });

  it("hands over at most five at once, and no more than five a second", async () => {
    const { t, newsletterId } = await setup(11);
    const pauses: number[] = [];
    let now = 0;
    let most = 0;
    let inHand = 0;
    const { fetch } = stubResend();
    const answer = fetch.getMockImplementation()!;
    fetch.mockImplementation(async (...args) => {
      most = Math.max(most, ++inHand);
      await new Promise((resolve) => realSetTimeout(resolve, 1));
      inHand--;
      return await answer(...args);
    });
    vi.spyOn(Date, "now").mockImplementation(() => 1_800_000_000_000 + now);
    vi.stubGlobal("setTimeout", (run: () => void, ms = 0) => {
      const pause = ms > 0 && ms < 20_000;
      if (pause) {
        pauses.push(ms);
        now += ms;
      }
      return realSetTimeout(run, pause ? 0 : ms);
    });
    await t.action(internal.newsletterActions.sendNewsletter, { newsletterId });
    vi.restoreAllMocks();
    expect(most).toBe(5);
    expect(pauses).toEqual([1000, 1000]);
  });

  it("the account not accepted: nothing went, so it failed, and nobody has a record", async () => {
    const { t, send, newsletter } = await setup(7);
    const { fetch } = stubResend(() => "bad_key");
    await send();
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(await rows(t)).toHaveLength(0);
    expect(await newsletter()).toMatchObject({ status: "failed", failedReason: "not_sent", stopReason: "not_set_up" });
  });

  it("no answer to a whole group: stops, and carrying on never sends to those who may have got it", async () => {
    const { t, newsletterId, send, newsletter, asA } = await setup(8);
    const { asked, sent, state } = stubResend(() => "drop");
    await send();
    expect(new Set(asked).size).toBe(5);
    expect(await newsletter()).toMatchObject({ status: "sent", stoppedEarly: true, stopReason: "no_answer", stats: { sent: 0 }, unconfirmed: 5 });
    state.answer = () => "ok";
    await asA.mutation(api.newsletters.carryOn, { id: newsletterId });
    await send();
    expect(sent.map((email) => email.to).sort()).toEqual(["p5@example.com", "p6@example.com", "p7@example.com"]);
    expect(await newsletter()).toMatchObject({ status: "sent", recipientCount: 8, stats: { sent: 3 }, unconfirmed: 5 });
  });

  it("ten refusals in a row stop it; carrying on tries the refused ones again", async () => {
    const { t, newsletterId, send, newsletter, asA } = await setup(16);
    const { asked, state } = stubResend((to) => (to === "p0@example.com" ? "ok" : "refuse"));
    await send();
    expect(asked.length).toBeLessThanOrEqual(15);
    expect(await newsletter()).toMatchObject({ status: "sent", stoppedEarly: true, stopReason: "refused", stats: { sent: 1 } });
    state.answer = () => "ok";
    await asA.mutation(api.newsletters.carryOn, { id: newsletterId });
    await send();
    expect(await newsletter()).toMatchObject({ status: "sent", recipientCount: 16, stats: { sent: 16 }, refused: 0, unconfirmed: 0 });
    expect(await rows(t)).toHaveLength(16);
  });

  it("stopped by hand while it sends: the emails in hand finish, the rest are not sent, and no alert says what they know", async () => {
    const { t, orgA, newsletterId, send, newsletter, asA } = await setup(40);
    let stop: Promise<unknown> | undefined;
    const { asked } = stubResend(() => {
      stop ??= asA.mutation(api.newsletters.stop, { id: newsletterId });
      return "ok";
    });
    await send();
    await stop;
    expect(asked).toHaveLength(PAGE_PEOPLE);
    expect(await newsletter()).toMatchObject({ status: "sent", stoppedEarly: true, stopReason: "stopped", stats: { sent: PAGE_PEOPLE }, unconfirmed: 0 });
    expect(await emailsUsed(t, orgA)).toBe(PAGE_PEOPLE);
    expect(await alerts(t)).toEqual([]);
    await expect(asA.mutation(api.newsletters.stop, { id: newsletterId })).rejects.toThrow("This newsletter is not sending any more.");
  });

  it("stop and carry on are only for this workspace's members who may change things", async () => {
    const { t, newsletterId } = await setup(1);
    const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
    await expect(asB.mutation(api.newsletters.stop, { id: newsletterId })).rejects.toThrow("This newsletter is gone.");
    await expect(asB.mutation(api.newsletters.carryOn, { id: newsletterId })).rejects.toThrow("This newsletter is gone.");
    await expect(asB.mutation(api.newsletters.unschedule, { id: newsletterId })).rejects.toThrow("This newsletter is gone.");
  });

  it("a sender that died part-way: the end is told, and the page names those in doubt", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, newsletterId, send, newsletter, asA } = await setup(PAGE_PEOPLE + 10);
    stubResend();
    // It took a page and was never heard of again; the next sender goes on from there.
    await t.mutation(internal.newsletters.claimPage, { newsletterId });
    await send();
    expect(await newsletter()).toMatchObject({ status: "sent", stats: { sent: 10 }, unconfirmed: PAGE_PEOPLE });
    expect((await newsletter())?.stoppedEarly).toBeUndefined();
    expect(await alerts(t)).toEqual([
      `Your newsletter "March" may not have reached everyone. 10 of ${PAGE_PEOPLE + 10} were sent. ${PAGE_PEOPLE} could not be confirmed, so they may or may not have got it. The newsletter's page says who.`,
    ]);
    const missed = await asA.query(api.newsletters.notReached, { id: newsletterId });
    expect(missed?.people).toHaveLength(PAGE_PEOPLE);
    expect(missed?.people.every((person) => person.why === "unconfirmed")).toBe(true);
  });

  it("stopped and carried on while a page was in hand, which then comes back untried: it can carry on to them", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, newsletterId, send, newsletter, asA } = await setup(PAGE_PEOPLE + 30);
    const { sent } = stubResend();
    const inHand = async () => {
      const page = await t.mutation(internal.newsletters.claimPage, { newsletterId });
      if (page.is !== "page") throw new Error("no page");
      return page.people.map((person) => ({ rowId: person.rowId, is: "not_tried" as const }));
    };
    const first = await inHand();
    await asA.mutation(api.newsletters.stop, { id: newsletterId });
    await asA.mutation(api.newsletters.carryOn, { id: newsletterId });
    await send();
    expect(sent).toHaveLength(30);
    // The first sender met "too many for now": its people go back, after the second had ended the send.
    await t.mutation(internal.newsletters.settle, { newsletterId, results: first });
    await t.mutation(internal.newsletters.giveUp, { newsletterId, reason: "busy" });
    expect(await newsletter()).toMatchObject({ status: "sent", stoppedEarly: true, stopReason: "interrupted", stats: { sent: 30 }, unconfirmed: 0 });
    await asA.mutation(api.newsletters.carryOn, { id: newsletterId });
    await send();
    expect(await newsletter()).toMatchObject({ status: "sent", stats: { sent: PAGE_PEOPLE + 30 }, unconfirmed: 0 });
    expect(new Set(sent.map((email) => email.to)).size).toBe(PAGE_PEOPLE + 30);
    expect(sent).toHaveLength(PAGE_PEOPLE + 30);
  });

  it("people put back while it is still sending are gone back for, even when their sender died before it could say so", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, newsletterId, send, newsletter } = await setup(PAGE_PEOPLE + 5);
    const { sent } = stubResend();
    const page = await t.mutation(internal.newsletters.claimPage, { newsletterId });
    if (page.is !== "page") throw new Error("no page");
    await t.mutation(internal.newsletters.settle, { newsletterId, results: page.people.map(({ rowId }) => ({ rowId, is: "not_tried" as const })) });
    await send();
    expect(sent).toHaveLength(PAGE_PEOPLE + 5);
    expect(await newsletter()).toMatchObject({ status: "sent", stats: { sent: PAGE_PEOPLE + 5 }, unconfirmed: 0, recipientCount: PAGE_PEOPLE + 5 });
  });

  describe("its tag changes while it is under way", () => {
    const PEOPLE = PAGE_PEOPLE * 2 + 5;
    /** Aimed at Buyers, whom everyone is; its first page has gone. */
    const underWay = async () => {
      const all = await setup(PEOPLE);
      const stub = stubResend();
      await all.t.run(async (ctx) => {
        for (const id of all.contacts) await ctx.db.patch(id, { tags: ["Buyers"] });
        await ctx.db.patch(all.newsletterId, { recipientFilter: "tags", recipientTags: ["Buyers"], sendStartedAt: Date.now() });
      });
      const page = await all.t.mutation(internal.newsletters.claimPage, { newsletterId: all.newsletterId });
      if (page.is !== "page") throw new Error("nobody was taken");
      await all.t.mutation(internal.newsletters.settle, { newsletterId: all.newsletterId, results: page.people.map(({ rowId }) => ({ rowId, is: "sent" as const })) });
      const reached = async () => new Set((await rows(all.t)).map((row) => row.contactId)).size;
      return { ...all, ...stub, reached };
    };

    it("renamed while it is sending: it goes on to the rest, once each", { timeout: HEAVY_TEST_MS }, async () => {
      const { t, send, sent, newsletter, reached, asA } = await underWay();
      await asA.mutation(api.tags.rename, { oldName: "Buyers", newName: "Clients" });
      await send();
      expect(sent).toHaveLength(PEOPLE - PAGE_PEOPLE);
      expect([await reached(), (await rows(t)).length]).toEqual([PEOPLE, PEOPLE]);
      expect(await newsletter()).toMatchObject({ status: "sent", recipientTags: ["Clients"], recipientCount: PEOPLE, stats: { sent: PEOPLE } });
      expect(await alerts(t)).toEqual([]);
    });

    it("removed while it is sending: it reaches nobody else, says how many were not sent, and tells the agent", { timeout: HEAVY_TEST_MS }, async () => {
      const { t, send, sent, newsletter, asA } = await underWay();
      await asA.mutation(api.tags.remove, { tagName: "Buyers" });
      await send();
      expect(sent).toEqual([]);
      const line = `${PAGE_PEOPLE} of ${PEOPLE} were sent. The rest were not sent. They were not sent it: since it was counted they may have asked to stop, been deleted, lost the tag, or no longer have an address that works.`;
      const ended = (await newsletter())!;
      expect(ended).toMatchObject({ status: "sent", recipientTags: [], removedTags: ["Buyers"], recipientCount: PEOPLE, stats: { sent: PAGE_PEOPLE } });
      expect([sendingLine(ended), sentWord(ended)]).toEqual([line, "Sent to some"]);
      expect(await alerts(t)).toEqual([`Your newsletter "March" did not go to everyone. ${line}`]);
    });

    it("removed with its people moved to another tag: it goes on to them", { timeout: HEAVY_TEST_MS }, async () => {
      const { send, newsletter, reached, asA } = await underWay();
      await asA.mutation(api.tags.remove, { tagName: "Buyers", reassignTo: "Clients" });
      await send();
      expect(await reached()).toBe(PEOPLE);
      expect(await newsletter()).toMatchObject({ recipientTags: ["Clients"], stats: { sent: PEOPLE } });
    });

    it("stopped, renamed, then carried on: only the rest get it", { timeout: HEAVY_TEST_MS }, async () => {
      const { t, newsletterId, sent, newsletter, reached, asA } = await underWay();
      await asA.mutation(api.newsletters.stop, { id: newsletterId });
      await asA.mutation(api.tags.rename, { oldName: "Buyers", newName: "Clients" });
      // Carrying on starts the sender itself: a second one beside it would find the first one's page still in hand.
      await quickly(async () => {
        await asA.mutation(api.newsletters.carryOn, { id: newsletterId });
        await vi.waitFor(async () => expect((await newsletter())?.status).toBe("sent"), { timeout: 10_000 });
      });
      expect(sent).toHaveLength(PEOPLE - PAGE_PEOPLE);
      expect([await reached(), (await rows(t)).length]).toEqual([PEOPLE, PEOPLE]);
      expect(await newsletter()).toMatchObject({ status: "sent", recipientTags: ["Clients"], stats: { sent: PEOPLE } });
      expect((await newsletter())?.stoppedEarly).toBeUndefined();
      expect(await alerts(t)).toEqual([]);
    });
  });

  it("one mailbox gets one copy, whatever its capitals and however far apart, also after carrying on; another newsletter still reaches it", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, orgA, contacts, newsletterId, send, newsletter, asA } = await setup(PAGE_PEOPLE + 5);
    const { sent, state } = stubResend((to) => (to === "p3@example.com" ? "refuse" : "ok"));
    await t.run(async (ctx) => {
      await ctx.db.patch(contacts[1], { primaryEmail: "P0@Example.com" }); // beside the first
      await ctx.db.patch(contacts[PAGE_PEOPLE + 2], { primaryEmail: " p0@example.com " }); // a page later
      await ctx.db.patch(contacts[PAGE_PEOPLE + 3], { primaryEmail: "p3@example.com" }); // of one that is refused
    });
    const people = PAGE_PEOPLE + 5 - 3;
    expect(await asA.query(api.newsletters.getSendCount, { id: newsletterId })).toEqual({ count: people, more: false, sharing: 3 });
    await t.run((ctx) => ctx.db.patch(newsletterId, { recipientCount: people })); // as Send counts it
    await send();
    const toFirst = () => sent.filter((email) => email.to.trim().toLowerCase() === "p0@example.com");
    expect(toFirst().map((email) => email.to)).toEqual(["p0@example.com"]);
    expect(await newsletter()).toMatchObject({ stats: { sent: people - 1 }, refused: 1, recipientCount: people });
    const copies = await rows(t);
    expect(copies.filter((row) => row.toEmail === "p0@example.com").map((row) => row.contactId)).toEqual([contacts[0]]);
    expect(copies.filter((row) => row.toEmail === "p3@example.com").map((row) => row.contactId)).toEqual([contacts[3]]);

    // Carrying on tries the refused address again, for the same person, and nobody else's mailbox twice.
    state.answer = () => "ok";
    await t.run((ctx) => ctx.db.patch(newsletterId, { stoppedEarly: true, stopReason: "stopped" }));
    await asA.mutation(api.newsletters.carryOn, { id: newsletterId });
    await send();
    expect(sent).toHaveLength(people);
    expect(toFirst()).toHaveLength(1);

    const other = await t.run((ctx) =>
      ctx.db.insert("newsletters", {
        organizationId: orgA, name: "April", subject: "April", body: "<p>Prices</p>", recipientFilter: "manual",
        recipientContactIds: [contacts[1], contacts[0]], replyTo: REPLIES_TO, status: "sending", createdAt: 1,
      }),
    );
    await quickly(() => t.action(internal.newsletterActions.sendNewsletter, { newsletterId: other }));
    expect(toFirst()).toHaveLength(2);
    expect(sent.at(-1)?.to).toBe("P0@Example.com");
    expect(sent).toHaveLength(people + 1);
  });

  it("too long for Gmail once filled in, for one of the first five: nobody is sent it and it says so", async () => {
    const { t, contacts, newsletterId, send, newsletter } = await setup(5);
    const { fetch } = stubResend();
    await t.run(async (ctx) => {
      await ctx.db.patch(contacts[4], { primaryName: "N".repeat(300) });
      await ctx.db.patch(newsletterId, { body: `<p>${"{{firstName}}".repeat(400)}</p>` });
    });
    await send();
    expect(fetch).not.toHaveBeenCalled();
    expect(await newsletter()).toMatchObject({ status: "failed", failedReason: "too_long" });
    expect(await rows(t)).toEqual([]);
  });

  it("two senders at once never take the same person", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, newsletterId, newsletter } = await setup(60);
    const { asked } = stubResend();
    const run = () => t.action(internal.newsletterActions.sendNewsletter, { newsletterId });
    await quickly(() => Promise.all([run(), run()]));
    expect(asked).toHaveLength(60);
    expect(new Set(asked).size).toBe(60);
    expect(await newsletter()).toMatchObject({ status: "sent", stats: { sent: 60 }, unconfirmed: 0 });
  });
});

describe("the email service's events on a newsletter copy", () => {
  async function sentOne() {
    const base = await setup(1);
    stubResend();
    await base.send();
    vi.unstubAllGlobals();
    return base;
  }

  it("an open feeds the engagement score, and still does not move Last contacted", async () => {
    const { t, contacts } = await sentOne();
    await post(t, "email.delivered", { email_id: "re_p0" });
    await post(t, "email.opened", { email_id: "re_p0", tags: { contact: contacts[0] } });
    expect((await rows(t))[0].status).toBe("opened");
    expect(await t.run((ctx) => ctx.db.query("contactActivity").collect())).toEqual([
      expect.objectContaining({ contactId: contacts[0], activityType: "email_open" }),
    ]);
    expect(await lastContacted(t)).toEqual([]);
  });

  it("a complaint stops that person's marketing emails, and only in the newsletter's workspace", async () => {
    const { t, orgB, contacts } = await sentOne();
    const inB = await createTestContact(t, orgB, { primaryName: "Same address in B", primaryEmail: "p0@example.com" });
    await post(t, "email.complained", { email_id: "re_p0" });
    expect(await t.run(async (ctx) => (await ctx.db.get(contacts[0]))?.unsubscribed)).toBe(true);
    expect(await t.run(async (ctx) => (await ctx.db.get(inB))?.unsubscribed)).toBeFalsy();
  });

  it("a permanent bounce marks that person's address", async () => {
    const { t, contacts } = await sentOne();
    await post(t, "email.bounced", { email_id: "re_p0", bounce: { type: "Permanent", subType: "General" } });
    expect(await t.run(async (ctx) => (await ctx.db.get(contacts[0]))?.emailBounces)).toEqual([
      expect.objectContaining({ address: "p0@example.com", type: "permanent" }),
    ]);
  });

  it("logs, and does not follow, a contact tag that disagrees with our record", async () => {
    const { t, orgB, contacts } = await sentOne();
    const inB = await createTestContact(t, orgB, { primaryName: "Someone in B", primaryEmail: "b@example.com" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await post(t, "email.complained", { email_id: "re_p0", tags: { contact: inB } });
    expect(warn.mock.calls.some((call) => String(call[0]).includes("contact tag does not match"))).toBe(true);
    warn.mockRestore();
    expect(await t.run(async (ctx) => (await ctx.db.get(contacts[0]))?.unsubscribed)).toBe(true);
    expect(await t.run(async (ctx) => (await ctx.db.get(inB))?.unsubscribed)).toBeFalsy();
  });
});

describe("Last contacted", () => {
  it("does not count a newsletter copy, and still counts an ordinary sent email", () => {
    const newsletterId = "n1" as Id<"newsletters">;
    expect(countsAsContact({ channel: "email", direction: "outbound", status: "sent", newsletterId })).toBe(false);
    expect(countsAsContact({ channel: "email", direction: "outbound", status: "opened", newsletterId })).toBe(false);
    expect(countsAsContact({ channel: "email", direction: "outbound", status: "sent" })).toBe(true);
  });
});
