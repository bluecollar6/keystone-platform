import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Webhook } from "svix";
import { internal } from "../_generated/api";
import { WEBHOOK_RECEIPT_KEEP_MS } from "../lib/webhookReceipt";
import { createTestContact, createTestConvex, createTestOrg } from "./helpers.test";

// The same stand-in the other webhook tests use: events signed with a test secret, sent to the real route.
const secret = "whsec_" + Buffer.from("test-secret-with-sufficient-length").toString("base64");
beforeEach(() => vi.stubEnv("RESEND_WEBHOOK_SECRET", secret));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

type T = ReturnType<typeof createTestConvex>;

/** Deliver one signed event with this svix id; `tamper` changes the body after signing. */
function deliver(t: T, svixId: string, type: string, emailId = "email_1", tamper = false) {
  const body = JSON.stringify({ type, data: { email_id: emailId } });
  const time = new Date();
  const signature = new Webhook(secret).sign(svixId, time, body);
  return t.fetch("/resend-webhook", {
    method: "POST",
    body: tamper ? body.replace(type, `${type}x`) : body,
    headers: { "svix-id": svixId, "svix-timestamp": String(Math.floor(time.getTime() / 1000)), "svix-signature": signature },
  });
}

async function setup() {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  const contactId = await createTestContact(t, org, { primaryName: "Dana Seller", primaryEmail: "dana@example.com" });
  await t.run((ctx) =>
    ctx.db.insert("communications", {
      organizationId: org, contactId, channel: "email", direction: "outbound", subject: "Hi", body: "Hi", status: "sent",
      externalId: "email_1", createdAt: 1,
    }),
  );
  return { t, contactId };
}
const activity = (t: T) => t.run((ctx) => ctx.db.query("contactActivity").collect());
const status = (t: T) => t.run(async (ctx) => (await ctx.db.query("communications").first())?.status);
const receipts = (t: T) => t.run((ctx) => ctx.db.query("webhookReceipts").collect());
const optOutRows = (t: T) => t.run((ctx) => ctx.db.query("emailOptOutRecords").collect());

describe("a Resend event delivered again", () => {
  it("is applied once: one engagement row for a retried open, and one receipt", async () => {
    const { t } = await setup();
    expect((await deliver(t, "msg_open", "email.opened")).status).toBe(200);
    expect((await deliver(t, "msg_open", "email.opened")).status).toBe(200);
    expect(await status(t)).toBe("opened");
    expect(await activity(t)).toHaveLength(1);
    expect((await receipts(t)).map((r) => [r.provider, r.eventId])).toEqual([["resend", "msg_open"]]);
  });

  it("does not let a retried open undo a later click", async () => {
    const { t } = await setup();
    await deliver(t, "msg_open", "email.opened");
    await deliver(t, "msg_click", "email.clicked");
    await deliver(t, "msg_open", "email.opened");
    expect(await status(t)).toBe("clicked");
    expect((await activity(t)).map((row) => row.activityType)).toEqual(["email_open", "email_click"]);
  });

  it("applies two different events, even of the same kind", async () => {
    const { t } = await setup();
    await deliver(t, "msg_open_1", "email.opened");
    await deliver(t, "msg_open_2", "email.opened");
    expect(await activity(t)).toHaveLength(2);
    expect(await receipts(t)).toHaveLength(2);
  });

  it("records a retried complaint's stop once", async () => {
    const { t, contactId } = await setup();
    await deliver(t, "msg_spam", "email.complained");
    await deliver(t, "msg_spam", "email.complained");
    expect(await status(t)).toBe("complained");
    const rows = await optOutRows(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ contactId, source: "spam_complaint" });
  });

  it("records no receipt for an event that fails the signature check, so the real one still applies", async () => {
    const { t } = await setup();
    expect((await deliver(t, "msg_open", "email.opened", "email_1", true)).status).toBe(401);
    expect(await receipts(t)).toHaveLength(0);
    expect(await activity(t)).toHaveLength(0);
    expect((await deliver(t, "msg_open", "email.opened")).status).toBe(200);
    expect(await activity(t)).toHaveLength(1);
  });
});

describe("old webhook receipts", () => {
  it("are deleted after the keeping time, a batch at a time, and newer ones are kept", async () => {
    vi.useFakeTimers();
    const t = createTestConvex();
    const now = Date.now();
    await t.run(async (ctx) => {
      for (let i = 0; i < 501; i++) {
        await ctx.db.insert("webhookReceipts", { provider: "resend", eventId: `old_${i}`, createdAt: now - WEBHOOK_RECEIPT_KEEP_MS - 1000 });
      }
      await ctx.db.insert("webhookReceipts", { provider: "stripe", eventId: "evt_recent", createdAt: now - 60_000 });
    });
    expect(await t.mutation(internal.webhookReceipts.prune, {})).toBe(500);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await receipts(t)).map((r) => r.eventId)).toEqual(["evt_recent"]);
  });
});
