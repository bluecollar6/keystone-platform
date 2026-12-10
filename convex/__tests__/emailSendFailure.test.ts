import { describe, it, expect, vi, afterEach } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
  stubMarketingEnv,
} from "./helpers.test";
import {
  emailNotSentMessage,
  isTransientResendError,
  sendWithRetry,
  type ResendError,
} from "../lib/resendSend";
import { EMAIL_NOT_SET_UP_ALERT } from "../dripProcessor";
import { COMPOSE_EMAIL_SERVICE_REFUSAL } from "../lib/marketingReady";

type T = ReturnType<typeof createTestConvex>;

const refused = () =>
  new Response(JSON.stringify({ name: "validation_error", message: "Invalid `to` field.", statusCode: 422 }), {
    status: 422,
    headers: { "content-type": "application/json" },
  });
const serviceDown = () =>
  new Response(JSON.stringify({ name: "internal_server_error", message: "Internal error", statusCode: 500 }), {
    status: 500,
    headers: { "content-type": "application/json" },
  });
const accepted = (id = "re_ok_1") =>
  new Response(JSON.stringify({ id }), { status: 200, headers: { "content-type": "application/json" } });
// The request reached the service, but the connection dropped before the answer came back.
const dropped = (): Response => {
  throw new TypeError("fetch failed: connection reset");
};

function stubResend(...responses: Array<() => Response>) {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  let call = 0;
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => responses[Math.min(call++, responses.length - 1)]());
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

/** The Idempotency-Key header of every request Resend made. */
const idempotencyKeys = (fetch: ReturnType<typeof stubResend>) =>
  fetch.mock.calls.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const emailRecords = (t: T, contactId: Id<"contacts">) =>
  t.run(async (ctx) =>
    (await ctx.db.query("communications").withIndex("by_contactId", (q) => q.eq("contactId", contactId)).collect())
      .filter((c) => c.channel === "email"),
  );
const emailsSent = (t: T, orgId: Id<"organizations">) =>
  t.run(async (ctx) =>
    (await ctx.db.query("usageLedger").withIndex("by_organizationId", (q) => q.eq("organizationId", orgId)).collect())
      .reduce((sum, row) => sum + row.emailsSent, 0),
  );
const lastContacted = (t: T, contactId: Id<"contacts">) =>
  t.run(async (ctx) => (await ctx.db.get(contactId))?.lastContactedAt ?? null);

// ─── The retry helper ────────────────────────────────────────────────────────

describe("sendWithRetry", () => {
  const error = (statusCode: number | null): ResendError => ({ name: "x", message: "x", statusCode });

  it("retries a busy, down or unreachable service, never a refusal", () => {
    expect(isTransientResendError(error(429))).toBe(true);
    expect(isTransientResendError(error(500))).toBe(true);
    expect(isTransientResendError(error(503))).toBe(true);
    expect(isTransientResendError(error(null))).toBe(true);
    expect(isTransientResendError(error(400))).toBe(false);
    expect(isTransientResendError(error(401))).toBe(false);
    expect(isTransientResendError(error(403))).toBe(false);
    expect(isTransientResendError(error(422))).toBe(false);
  });

  it("returns a refusal after one try", async () => {
    const send = vi.fn(async () => ({ data: null, error: error(422) }));
    const result = await sendWithRetry("key-1", send, { baseDelayMs: 1 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.error?.statusCode).toBe(422);
  });

  it("tries a service that stays down three times, then returns its error", async () => {
    const send = vi.fn(async () => ({ data: null, error: error(500) }));
    const result = await sendWithRetry("key-1", send, { baseDelayMs: 1 });
    expect(send).toHaveBeenCalledTimes(3);
    expect(result.error?.statusCode).toBe(500);
  });

  it("returns the email once the service takes it, with the same key on every try", async () => {
    const send = vi
      .fn<(options: { idempotencyKey: string }) => Promise<{ data: { id: string } | null; error: ResendError | null }>>()
      .mockResolvedValueOnce({ data: null, error: error(null) })
      .mockResolvedValueOnce({ data: null, error: error(429) })
      .mockResolvedValueOnce({ data: { id: "re_1" }, error: null });
    const result = await sendWithRetry("key-1", send, { baseDelayMs: 1 });
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls.map(([options]) => options.idempotencyKey)).toEqual(["key-1", "key-1", "key-1"]);
    expect(result).toEqual({ data: { id: "re_1" }, error: null });
  });

  it("explains in plain words why an email was not sent", () => {
    for (const status of [422, 400, 401, 403, 429, 500, null]) {
      const message = emailNotSentMessage(error(status));
      expect(message).toMatch(/^The email was not sent because /);
      expect(message).not.toMatch(/\d{3}|resend|error|api/i);
    }
    expect(emailNotSentMessage(error(422))).toContain("Check the email address");
  });
});

// ─── Sending an email from a contact ─────────────────────────────────────────

describe("communicationActions.sendEmail when the email is refused", () => {
  async function setup() {
    const t = createTestConvex();
    const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
    const contactId = await createTestContact(t, orgA, { primaryEmail: "maria@example.test" });
    const asA = t.withIdentity(makeIdentity("org_a"));
    const email = { contactId, to: "maria@example.test", subject: "Saturday showing", body: "<p>See you at 10.</p>" };
    return { t, orgA, contactId, asA, email };
  }

  it("with no email service: refused in plain words before anything is recorded or counted", async () => {
    const { t, orgA, contactId, asA, email } = await setup();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await asA.action(api.communicationActions.sendEmail, email)).toEqual({ ok: false, message: COMPOSE_EMAIL_SERVICE_REFUSAL });
    expect(fetch).not.toHaveBeenCalled();
    expect(await emailRecords(t, contactId)).toHaveLength(0);
    expect(await lastContacted(t, contactId)).toBeNull();
    expect(await emailsSent(t, orgA)).toBe(0);
  });

  it("records it as failed, says why, and does not count it as contact or toward the plan", async () => {
    const { t, orgA, contactId, asA, email } = await setup();
    const fetch = stubResend(refused);

    const result = await asA.action(api.communicationActions.sendEmail, email);

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ message: expect.stringContaining("not sent") });
    expect(fetch).toHaveBeenCalledTimes(1); // a refusal is not retried
    const records = await emailRecords(t, contactId);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ status: "failed", subject: "Saturday showing", direction: "outbound" });
    expect(await lastContacted(t, contactId)).toBeNull();
    expect(await emailsSent(t, orgA)).toBe(0);
  });

  it("tries again when the service is down, and counts the email once it goes", async () => {
    const { t, orgA, contactId, asA, email } = await setup();
    const fetch = stubResend(serviceDown, () => accepted("re_after_retry"));

    const result = await asA.action(api.communicationActions.sendEmail, email);

    expect(result).toEqual({ ok: true, messageId: "re_after_retry" });
    expect(fetch).toHaveBeenCalledTimes(2);
    const records = await emailRecords(t, contactId);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ status: "sent", externalId: "re_after_retry" });
    expect(await lastContacted(t, contactId)).toBeTypeOf("number");
    expect(await emailsSent(t, orgA)).toBe(1);
  });

  it("retries a dropped connection with the same key, so the email cannot go twice", async () => {
    const { t, orgA, contactId, asA, email } = await setup();
    const fetch = stubResend(dropped, () => accepted("re_once"));

    expect(await asA.action(api.communicationActions.sendEmail, email)).toEqual({ ok: true, messageId: "re_once" });

    const [first, second] = idempotencyKeys(fetch);
    expect(first).toMatch(/^email-.{8,}/);
    expect(second).toBe(first);
    expect(await emailRecords(t, contactId)).toHaveLength(1);
    expect(await emailsSent(t, orgA)).toBe(1);

    // Pressing Send again is a new email, with its own key.
    await asA.action(api.communicationActions.sendEmail, email);
    expect(idempotencyKeys(fetch)[2]).not.toBe(first);
  });
});

describe("communications.createRecord usage count", () => {
  it("counts a sent email once, whatever order its delivery reports arrive in", async () => {
    const t = createTestConvex();
    const orgA = await createTestOrg(t, { clerkOrgId: "org_a" });
    const contactId = await createTestContact(t, orgA);

    await t.mutation(internal.communications.createRecord, { contactId, channel: "email", direction: "outbound", status: "sent", externalId: "re_a" });
    for (const status of ["delivered", "complained", "opened"] as const) {
      await t.mutation(internal.communications.updateStatus, { externalId: "re_a", status });
    }
    expect(await emailsSent(t, orgA)).toBe(1);

    await t.mutation(internal.communications.createRecord, { contactId, channel: "email", direction: "outbound", status: "sent", externalId: "re_b" });
    for (const status of ["bounced", "delivered"] as const) {
      await t.mutation(internal.communications.updateStatus, { externalId: "re_b", status });
    }
    expect(await emailsSent(t, orgA)).toBe(2);
  });

  it("counts only messages that went out; a queued one counts once it is delivered", async () => {
    const t = createTestConvex();
    const orgA = await createTestOrg(t, { clerkOrgId: "org_a" });
    const contactId = await createTestContact(t, orgA);

    await t.mutation(internal.communications.createRecord, { contactId, channel: "email", direction: "outbound", status: "failed" });
    await t.mutation(internal.communications.createRecord, { contactId, channel: "email", direction: "outbound", status: "queued", externalId: "re_q" });
    expect(await emailsSent(t, orgA)).toBe(0);

    await t.mutation(internal.communications.updateStatus, { externalId: "re_q", status: "delivered" });
    expect(await emailsSent(t, orgA)).toBe(1);
    await t.mutation(internal.communications.updateStatus, { externalId: "re_q", status: "opened" });
    expect(await emailsSent(t, orgA)).toBe(1);

    await t.mutation(internal.communications.createRecord, { contactId, channel: "email", direction: "outbound", status: "sent" });
    expect(await emailsSent(t, orgA)).toBe(2);
  });
});

// ─── Drip emails ─────────────────────────────────────────────────────────────

describe("drip emails that are refused", () => {
  async function setup() {
    const t = createTestConvex();
    const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    const contactId = await createTestContact(t, orgA, { primaryName: "Maria Lopez", primaryEmail: "maria@example.test" });
    const enrollmentId = await t.run(async (ctx) => {
      const templateId = await ctx.db.insert("emailTemplates", {
        organizationId: orgA, name: "Welcome", subject: "Welcome, {{firstName}}", body: "<p>Hello</p>", createdAt: Date.now(),
      });
      const campaignId = await ctx.db.insert("dripCampaigns", {
        organizationId: orgA, name: "New buyer welcome", isActive: true, createdAt: Date.now(),
        steps: [
          { delayDays: 0, templateId, channel: "email" },
          { delayDays: 3, templateId, channel: "email" },
        ],
      });
      return await ctx.db.insert("dripEnrollments", {
        organizationId: orgA, campaignId, contactId, status: "active", currentStep: 0,
        nextActionAt: Date.now() - 1000, enrolledAt: Date.now() - 1000,
      });
    });
    const run = () => t.action(internal.dripProcessorActions.processDueEnrollments, {});
    const enrollment = () => t.run((ctx) => ctx.db.get(enrollmentId));
    const alerts = () => t.run((ctx) => ctx.db.query("alerts").collect());
    /** A later morning's run: everyone waiting is due again. */
    const nextRun = async () => {
      await t.run(async (ctx) => {
        for (const row of await ctx.db.query("dripEnrollments").collect()) {
          if (row.status === "active") await ctx.db.patch(row._id, { nextActionAt: Date.now() - 1000 });
        }
      });
      await run();
    };
    return { t, orgA, contactId, enrollmentId, run, nextRun, enrollment, alerts };
  }

  it("stays on the step to be tried again on the next run, without counting it as sent", async () => {
    const { t, orgA, contactId, enrollmentId, run, nextRun, enrollment, alerts } = await setup();
    const fetch = stubResend(refused);

    await run();

    expect(await enrollment()).toMatchObject({ status: "active", currentStep: 0, failedSends: 1 });
    expect((await emailRecords(t, contactId)).map((r) => r.status)).toEqual(["failed"]);
    expect(await lastContacted(t, contactId)).toBeNull();
    expect(await emailsSent(t, orgA)).toBe(0);
    expect(await alerts()).toHaveLength(0);

    // Moved to the next morning: not tried twice in one.
    expect((await enrollment())?.nextActionAt).toBeGreaterThan(Date.now());
    await run();
    expect(fetch).toHaveBeenCalledTimes(1);

    // The next morning's run tries the same step again, as a new try with its own key.
    await nextRun();
    expect(await enrollment()).toMatchObject({ status: "active", currentStep: 0, failedSends: 2 });
    expect(await emailRecords(t, contactId)).toHaveLength(2);
    expect(idempotencyKeys(fetch)).toEqual([`drip-${enrollmentId}-step-0-try-0`, `drip-${enrollmentId}-step-0-try-1`]);
  });

  it("retries a dropped connection with the same key, so the step cannot go twice", async () => {
    const { t, contactId, enrollmentId, run, enrollment } = await setup();
    const fetch = stubResend(dropped, () => accepted("re_drip_once"));

    await run();

    expect(idempotencyKeys(fetch)).toEqual([`drip-${enrollmentId}-step-0-try-0`, `drip-${enrollmentId}-step-0-try-0`]);
    expect(await enrollment()).toMatchObject({ status: "active", currentStep: 1 });
    expect((await emailRecords(t, contactId)).map((r) => r.status)).toEqual(["sent"]);
  });

  it("does not hold a busy or unreachable service against the contact", async () => {
    const { run, enrollment, alerts } = await setup();
    const fetch = stubResend(serviceDown);

    await run();

    expect(fetch).toHaveBeenCalledTimes(3);
    const waiting = await enrollment();
    expect(waiting).toMatchObject({ status: "active", currentStep: 0 });
    expect(waiting?.failedSends).toBeUndefined();
    expect(await alerts()).toHaveLength(0);
  });

  it("when sending is not set up, does not count it against anyone and tells the agent once a day", async () => {
    const { t, orgA, run, nextRun, enrollment, alerts } = await setup();
    // A second contact on the same drip.
    const second = await createTestContact(t, orgA, { primaryName: "Sam Reed", primaryEmail: "sam@example.test" });
    const { campaignId } = (await enrollment())!;
    const secondEnrollment = await t.run((ctx) =>
      ctx.db.insert("dripEnrollments", {
        organizationId: orgA, campaignId, contactId: second, status: "active", currentStep: 0,
        nextActionAt: Date.now() - 1000, enrolledAt: Date.now() - 1000,
      }),
    );
    stubResend(() =>
      new Response(JSON.stringify({ name: "invalid_api_key", message: "API key is invalid", statusCode: 401 }), {
        status: 401, headers: { "content-type": "application/json" },
      }),
    );

    await run();
    await nextRun();

    for (const row of [await enrollment(), await t.run((ctx) => ctx.db.get(secondEnrollment))]) {
      expect(row).toMatchObject({ status: "active", currentStep: 0, held: { step: 0, why: "not_set_up" } });
      expect(row?.failedSends).toBeUndefined();
    }
    // Nothing went and nothing piles up in anyone's history, a row a day for as long as it lasts.
    expect(await t.run((ctx) => ctx.db.query("communications").collect())).toEqual([]);
    const sent = await alerts();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ organizationId: orgA, type: "system", message: EMAIL_NOT_SET_UP_ALERT });
    expect(sent[0].contactId).toBeUndefined();
    expect(sent[0].message).not.toContain("email address");
  });

  it("after three refusals, pauses the drip for that contact and tells only that agent", async () => {
    const { t, orgA, contactId, run, nextRun, enrollment, alerts } = await setup();
    stubResend(refused);

    await run();
    await nextRun();
    await nextRun();

    const paused = await enrollment();
    expect(paused).toMatchObject({ status: "paused", currentStep: 0 });
    expect(paused?.failedSends).toBeUndefined();
    const [alert] = await alerts();
    expect(alert).toMatchObject({ organizationId: orgA, contactId, type: "system", isRead: false });
    expect(alert.message).toContain("Maria Lopez");
    expect(alert.message).toContain("New buyer welcome");
    expect(alert.message).toContain("because the email service refused it");

    // A paused drip is not tried again.
    await nextRun();
    expect(await emailRecords(t, contactId)).toHaveLength(3);

    // The alert is visible to this agent only.
    expect(await t.withIdentity(makeIdentity("org_a")).query(api.alerts.list, {})).toHaveLength(1);
    expect(await t.withIdentity(makeIdentity("org_b", "user_b")).query(api.alerts.list, {})).toHaveLength(0);
  });

  it("moves on, and clears the count of refusals, once the email goes", async () => {
    const { t, orgA, contactId, enrollmentId, run, enrollment } = await setup();
    await t.run((ctx) => ctx.db.patch(enrollmentId, { failedSends: 2 }));
    stubResend(() => accepted("re_drip_1"));

    await run();

    const moved = await enrollment();
    expect(moved).toMatchObject({ status: "active", currentStep: 1 });
    expect(moved?.failedSends).toBeUndefined();
    expect((await emailRecords(t, contactId)).map((r) => r.status)).toEqual(["sent"]);
    expect(await lastContacted(t, contactId)).toBeTypeOf("number");
    expect(await emailsSent(t, orgA)).toBe(1);
  });
});

// ─── Newsletters ─────────────────────────────────────────────────────────────

describe("newsletters that are refused", () => {
  const batchAccepted = () =>
    new Response(JSON.stringify({ data: [{ id: "re_b1" }] }), { status: 200, headers: { "content-type": "application/json" } });

  async function setup(contactCount: number) {
    const t = createTestConvex();
    const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
    const newsletterId = await t.run(async (ctx) => {
      for (let i = 0; i < contactCount; i++) {
        await ctx.db.insert("contacts", {
          organizationId: orgA, primaryName: `Reader ${i}`, primaryEmail: `reader${i}@example.test`, createdAt: Date.now(),
        });
      }
      return await ctx.db.insert("newsletters", {
        organizationId: orgA, name: "December", subject: "Market update", body: "<p>Hello</p>",
        recipientFilter: "all", recipientCount: contactCount, status: "sending", createdAt: Date.now(),
      });
    });
    const send = () => t.action(internal.newsletterActions.sendNewsletter, { newsletterId });
    const newsletter = () => t.run((ctx) => ctx.db.get(newsletterId));
    return { t, newsletterId, send, newsletter };
  }

  it("retries a dropped connection with the same key, so a batch cannot go twice", async () => {
    const { newsletterId, send, newsletter } = await setup(3);
    const fetch = stubResend(dropped, batchAccepted);

    await send();

    expect(idempotencyKeys(fetch)).toEqual([`newsletter-${newsletterId}-batch-0`, `newsletter-${newsletterId}-batch-0`]);
    expect((await newsletter())?.stats?.sent).toBe(3);
  });

  it("records how many it was actually sent to, not the count taken when it was scheduled", async () => {
    const { t, newsletterId, send, newsletter } = await setup(3);
    await t.run((ctx) => ctx.db.patch(newsletterId, { recipientCount: 99 }));
    stubResend(batchAccepted);

    await send();

    expect(await newsletter()).toMatchObject({ status: "sent", recipientCount: 3, stats: { sent: 3 } });
  });

  it("is marked failed, not sent, when every batch is refused", async () => {
    const { send, newsletter } = await setup(3);
    const fetch = stubResend(refused);

    await send();

    const result = await newsletter();
    expect(result?.status).toBe("failed");
    expect(result?.stats).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1); // a refusal is not retried
  });

  it("counts only the batches that went out", async () => {
    // 60 readers go out in two batches of 50 and 10; the second is refused.
    const { send, newsletter } = await setup(60);
    const fetch = stubResend(batchAccepted, refused);

    await send();

    const result = await newsletter();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result?.status).toBe("sent");
    expect(result?.stats?.sent).toBe(50);
    expect(result?.recipientCount).toBe(60);
    const [firstBatch, secondBatch] = idempotencyKeys(fetch);
    expect(secondBatch).not.toBe(firstBatch);
  });

  it("tries again when the service is down, then counts the batch", async () => {
    const { send, newsletter } = await setup(3);
    const fetch = stubResend(serviceDown, batchAccepted);

    await send();

    const result = await newsletter();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result?.status).toBe("sent");
    expect(result?.stats?.sent).toBe(3);
  });
});

// ─── Weekly report ───────────────────────────────────────────────────────────

describe("weekly report", () => {
  async function setup() {
    const t = createTestConvex();
    const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", ownerId: "user_a" });
    await t.run(async (ctx) => {
      await ctx.db.insert("users", {
        clerkUserId: "user_a", organizationId: orgA, role: "owner", email: "owner@example.test", name: "Owner", createdAt: Date.now(),
      });
      // Ten contacts, all new this week, so the org gets a report.
      for (let i = 0; i < 10; i++) {
        await ctx.db.insert("contacts", {
          organizationId: orgA, primaryName: `Lead ${i}`, primaryEmail: `lead${i}@example.test`, createdAt: Date.now(),
        });
      }
    });
    const send = () => t.action(internal.weeklyReportActions.sendWeeklyReports, {});
    return { t, orgA, send };
  }

  it("is not counted as sent when it is refused", async () => {
    const { send } = await setup();
    const fetch = stubResend(refused);

    expect(await send()).toEqual({ sent: 0, notSent: 1, skipped: 0 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("tries again when the service is down, then counts it", async () => {
    const { send } = await setup();
    const fetch = stubResend(serviceDown, accepted);

    expect(await send()).toEqual({ sent: 1, notSent: 0, skipped: 0 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("retries a dropped connection with the same key, so the report cannot go twice", async () => {
    const { orgA, send } = await setup();
    const fetch = stubResend(dropped, accepted);

    expect(await send()).toEqual({ sent: 1, notSent: 0, skipped: 0 });
    const [first, second] = idempotencyKeys(fetch);
    expect(first).toMatch(new RegExp(`^weekly-report-${orgA}-week-\\d+$`));
    expect(second).toBe(first);
  });

  it("counts only emails and texts that went out in its 'Emails Sent' figure", async () => {
    const { t, orgA } = await setup();
    const contactId = await createTestContact(t, orgA);
    for (const status of ["sent", "delivered", "failed", "queued"] as const) {
      await t.mutation(internal.communications.createRecord, { contactId, channel: "email", direction: "outbound", status });
    }
    await t.mutation(internal.communications.createRecord, { contactId, channel: "sms", direction: "outbound", status: "sent" });
    await t.mutation(internal.communications.createRecord, { contactId, channel: "sms", direction: "outbound", status: "failed" });

    const stats = await t.action(internal.weeklyReportActions.getWeeklyStats, { organizationId: orgA });
    expect(stats.emailsSent).toBe(2);
    expect(stats.smsSent).toBe(1);
  });
});
