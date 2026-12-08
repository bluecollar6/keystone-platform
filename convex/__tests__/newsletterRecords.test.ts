import { afterEach, describe, expect, it, vi } from "vitest";
import { Webhook } from "svix";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { countsAsContact } from "../lib/lastContacted";
import { createTestContact, createTestConvex, createTestOrg, stubMarketingEnv } from "./helpers.test";

/** These tests seed hundreds or thousands of rows: on a loaded machine they can take longer than the 5 s default. */
const HEAVY_TEST_MS = 60_000;

// The email service is a stubbed fetch and the webhook the usual signed stand-in: nothing is sent to anyone.
const secret = "whsec_" + Buffer.from("test-secret-with-sufficient-length").toString("base64");
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type T = ReturnType<typeof createTestConvex>;
type Behaviour = "ok" | "refuse" | "drop" | "short";

/** Answers each batch by its number (from the idempotency key): ids in the order sent, unless told otherwise. */
function stubResend(byBatch: Record<number, Behaviour> = {}) {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  const sent: Array<Array<{ to: string; tags?: Array<{ name: string; value: string }> }>> = [];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    const key = new Headers(init?.headers).get("Idempotency-Key") ?? "";
    const batch = Number(key.split("-batch-")[1]);
    const behaviour = byBatch[batch] ?? "ok";
    if (behaviour === "drop") throw new TypeError("fetch failed: connection reset");
    if (behaviour === "refuse") {
      return new Response(JSON.stringify({ name: "validation_error", message: "Invalid `to` field.", statusCode: 422 }), {
        status: 422, headers: { "content-type": "application/json" },
      });
    }
    const emails = JSON.parse(String(init?.body)) as Array<{ to: string; tags?: Array<{ name: string; value: string }> }>;
    sent.push(emails);
    const ids = emails.map((_, index) => ({ id: `re_b${batch}_${index}` }));
    // "short": the middle email's id is missing, as when the service leaves out one it refused.
    const middle = Math.floor(ids.length / 2);
    return new Response(JSON.stringify({ data: behaviour === "short" ? ids.filter((_, index) => index !== middle) : ids }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, sent };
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
      status: "sending", createdAt: 1,
    }),
  );
  const send = () => t.action(internal.newsletterActions.sendNewsletter, { newsletterId });
  return { t, orgA, orgB, contacts, newsletterId, send };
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

describe("a newsletter keeps one record per recipient", () => {
  it("records every accepted email with its id, address and newsletter, counts them, and moves no one's Last contacted", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, orgA, contacts, newsletterId, send } = await setup(120);
    const { sent } = stubResend();
    await send();
    const recorded = await rows(t);
    expect(recorded).toHaveLength(120);
    // Each id is matched to the email at the same place in its batch.
    const byContact = new Map(recorded.map((row) => [row.contactId, row]));
    expect(byContact.get(contacts[0])).toMatchObject({
      organizationId: orgA, channel: "email", direction: "outbound", status: "sent", subject: "March market update",
      externalId: "re_b0_0", toEmail: "p0@example.com", newsletterId,
    });
    expect(byContact.get(contacts[0])?.body).toBeUndefined();
    expect(byContact.get(contacts[119])).toMatchObject({ externalId: "re_b2_19", toEmail: "p119@example.com" });
    // Each email carried its contact as a tag, to cross-check later events.
    expect(sent[0][0].tags).toEqual([{ name: "contact", value: contacts[0] }]);
    expect(await emailsUsed(t, orgA)).toBe(120);
    expect(await lastContacted(t)).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get(newsletterId))).toMatchObject({ status: "sent", stats: { sent: 120 } });
  });

  it("records only the batches the service accepted", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, orgA, send, newsletterId } = await setup(120);
    stubResend({ 1: "refuse", 2: "drop" });
    await send();
    const recorded = await rows(t);
    expect(recorded).toHaveLength(50);
    expect(recorded.every((row) => row.externalId?.startsWith("re_b0_"))).toBe(true);
    expect(await emailsUsed(t, orgA)).toBe(50);
    expect(await t.run((ctx) => ctx.db.get(newsletterId))).toMatchObject({ status: "sent", stats: { sent: 50 } });
  });

  it("keeps no records for a batch whose ids do not match its emails one for one, but still counts it", async () => {
    const { t, orgA, send, newsletterId } = await setup(53);
    stubResend({ 0: "short" });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await send();
    expect(error.mock.calls.some((call) => String(call[0]).includes("so no per-recipient records were kept for it"))).toBe(true);
    error.mockRestore();
    // Batch 1 (50 emails, its middle id missing): no rows, so no one can get the next person's id. Batch 2: its 3 rows.
    expect((await rows(t)).map((row) => row.externalId).sort()).toEqual(["re_b1_0", "re_b1_1", "re_b1_2"]);
    expect(await emailsUsed(t, orgA)).toBe(53);
    expect(await t.run((ctx) => ctx.db.get(newsletterId))).toMatchObject({ status: "sent", stats: { sent: 53 } });
  });

  it("never records a contact from another workspace", async () => {
    const { t, orgB, newsletterId } = await setup(0);
    const stranger = await createTestContact(t, orgB, { primaryName: "Stranger", primaryEmail: "s@example.com" });
    const recorded = await t.mutation(internal.newsletters.recordSends, {
      newsletterId, accepted: 1, sends: [{ contactId: stranger, toEmail: "s@example.com", externalId: "re_x" }],
    });
    expect(recorded).toBe(0);
    expect(await rows(t)).toHaveLength(0);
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
    await post(t, "email.delivered", { email_id: "re_b0_0" });
    await post(t, "email.opened", { email_id: "re_b0_0", tags: { contact: contacts[0] } });
    expect((await rows(t))[0].status).toBe("opened");
    expect(await t.run((ctx) => ctx.db.query("contactActivity").collect())).toEqual([
      expect.objectContaining({ contactId: contacts[0], activityType: "email_open" }),
    ]);
    expect(await lastContacted(t)).toEqual([]);
  });

  it("a complaint stops that person's marketing emails, and only in the newsletter's workspace", async () => {
    const { t, orgB, contacts } = await sentOne();
    const inB = await createTestContact(t, orgB, { primaryName: "Same address in B", primaryEmail: "p0@example.com" });
    await post(t, "email.complained", { email_id: "re_b0_0" });
    expect(await t.run(async (ctx) => (await ctx.db.get(contacts[0]))?.unsubscribed)).toBe(true);
    expect(await t.run(async (ctx) => (await ctx.db.get(inB))?.unsubscribed)).toBeFalsy();
  });

  it("a permanent bounce marks that person's address", async () => {
    const { t, contacts } = await sentOne();
    await post(t, "email.bounced", { email_id: "re_b0_0", bounce: { type: "Permanent", subType: "General" } });
    expect(await t.run(async (ctx) => (await ctx.db.get(contacts[0]))?.emailBounces)).toEqual([
      expect.objectContaining({ address: "p0@example.com", type: "permanent" }),
    ]);
  });

  it("logs, and does not follow, a contact tag that disagrees with our record", async () => {
    const { t, orgB, contacts } = await sentOne();
    const inB = await createTestContact(t, orgB, { primaryName: "Someone in B", primaryEmail: "b@example.com" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await post(t, "email.complained", { email_id: "re_b0_0", tags: { contact: inB } });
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
