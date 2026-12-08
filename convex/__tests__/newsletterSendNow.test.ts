import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { RECIPIENT_COUNT_CAP, STALLED_AFTER_MS } from "../newsletters";
import { mergeFields, substituteVariables } from "../templates";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv, emailBody } from "./helpers.test";

// The email service is a stubbed fetch: nothing is sent to anyone.
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type T = ReturnType<typeof createTestConvex>;
type Email = { to: string; subject: string; html: string };

function stubResend() {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  const sent: Email[] = [];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    const emails = JSON.parse(String(init?.body)) as Email[];
    sent.push(...emails);
    return new Response(JSON.stringify({ data: emails.map((_, index) => ({ id: `re_${sent.length}_${index}` })) }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, sent };
}

async function setup(people = 3) {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test",
      phone: "555-0100", createdAt: 1,
    });
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
  });
  for (let i = 0; i < people; i++) {
    await createTestContact(t, orgA, { primaryName: `Person${i} Seller`, primaryEmail: `p${i}@example.com` });
  }
  const draft = (fields: Record<string, unknown> = {}) =>
    t.run((ctx) =>
      ctx.db.insert("newsletters", {
        organizationId: orgA, name: "March", subject: "Hi {{firstName}}", body: "<p>Dear {{firstName}}, from {{agentName}}</p>",
        recipientFilter: "all", status: "draft", createdAt: 1, ...fields,
      }),
    );
  return { t, orgA, draft, asA: t.withIdentity(makeIdentity("org_a")) };
}
const get = (t: T, id: Id<"newsletters">) => t.run((ctx) => ctx.db.get(id));

describe("Send now", () => {
  it("actually sends: marked as sending with the send started, then sent to everyone, merge fields filled", async () => {
    vi.useFakeTimers();
    const { t, draft, asA } = await setup(3);
    const id = await draft();
    const { sent } = stubResend();
    expect(await asA.mutation(api.newsletters.schedule, { id })).toEqual({ recipientCount: 3 });
    expect(await get(t, id)).toMatchObject({ status: "sending", sendStartedAt: expect.any(Number), stats: { sent: 0 } });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await get(t, id)).toMatchObject({ status: "sent", recipientCount: 3, stats: { sent: 3 } });
    const toP0 = sent.find((email) => email.to === "p0@example.com");
    // Known fields filled as drips fill them (the agent is the workspace owner).
    expect(toP0?.subject).toBe("Hi Person0");
    expect(emailBody(toP0?.html ?? "")).toBe("<p>Dear Person0, from Sam Agent</p>");
    // The history keeps the subject this person got.
    const rows = await t.run(async (ctx) => (await ctx.db.query("communications").collect()).filter((row) => row.newsletterId === id));
    expect(rows.map((row) => row.subject).sort()).toEqual(["Hi Person0", "Hi Person1", "Hi Person2"]);
  });

  it("never sends a newsletter that is not marked as sending", async () => {
    const { t, draft } = await setup(2);
    const { fetch } = stubResend();
    for (const status of ["draft", "sent", "failed", "scheduled"] as const) {
      const id = await draft({ status });
      await t.action(internal.newsletterActions.sendNewsletter, { newsletterId: id });
      expect((await get(t, id))?.status).toBe(status);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says why nothing was sent when no one chosen can get it", async () => {
    const { t, draft } = await setup(0);
    const id = await draft({ status: "sending", sendStartedAt: Date.now() });
    stubResend();
    await t.action(internal.newsletterActions.sendNewsletter, { newsletterId: id });
    expect(await get(t, id)).toMatchObject({ status: "failed", failedReason: "no_recipients" });
  });
});

describe("progress and stopped sends", () => {
  it("adds each accepted batch to the sent count as it goes", async () => {
    const { t, orgA, draft } = await setup(0);
    const id = await draft({ status: "sending", sendStartedAt: Date.now(), stats: { sent: 0, opens: 0, clicks: 0, bounces: 0 } });
    const person = await createTestContact(t, orgA, { primaryName: "One", primaryEmail: "one@example.com" });
    await t.mutation(internal.newsletters.recordSends, { newsletterId: id, accepted: 50, sends: [] });
    expect((await get(t, id))?.stats?.sent).toBe(50);
    await t.mutation(internal.newsletters.recordSends, {
      newsletterId: id, accepted: 1, sends: [{ contactId: person, toEmail: "one@example.com", externalId: "re_1" }],
    });
    expect((await get(t, id))?.stats?.sent).toBe(51);
  });

  it("closes a send that stopped: part-way when some went, failed when none did, and leaves a running one alone", async () => {
    const { t, draft } = await setup(0);
    const long = Date.now() - STALLED_AFTER_MS - 1000;
    const stats = (sent: number) => ({ sent, opens: 0, clicks: 0, bounces: 0 });
    const partWay = await draft({ status: "sending", sendStartedAt: long, stats: stats(50) });
    const none = await draft({ status: "sending", sendStartedAt: long, stats: stats(0) });
    const beforeTheFix = await draft({ status: "sending" });
    const running = await draft({ status: "sending", sendStartedAt: Date.now() - 5 * 60 * 1000, stats: stats(10) });
    // The 5-minute newsletter job closes them first.
    await t.action(internal.newsletterActions.processScheduledNewsletters, {});
    expect(await get(t, partWay)).toMatchObject({ status: "sent", stoppedEarly: true, sentAt: expect.any(Number) });
    expect(await get(t, none)).toMatchObject({ status: "failed", failedReason: "not_sent" });
    expect(await get(t, beforeTheFix)).toMatchObject({ status: "failed", failedReason: "not_sent" });
    expect((await get(t, running))?.status).toBe("sending");
  });

  it("closes a send as part-way, not failed, when it fails after some batches went", async () => {
    const { t, draft } = await setup(0);
    const id = await draft({ status: "sending", sendStartedAt: Date.now(), stats: { sent: 50, opens: 0, clicks: 0, bounces: 0 } });
    await t.mutation(internal.newsletters.markFailed, { id });
    expect(await get(t, id)).toMatchObject({ status: "sent", stoppedEarly: true });
  });
});

describe("trying again", () => {
  it("turns a failed newsletter that sent nothing back into a draft", async () => {
    const { t, draft, asA } = await setup(0);
    const id = await draft({ status: "failed", failedReason: "not_sent", sendStartedAt: 1, stats: { sent: 0, opens: 0, clicks: 0, bounces: 0 } });
    await asA.mutation(api.newsletters.reopen, { id });
    const after = await get(t, id);
    expect(after?.status).toBe("draft");
    expect(after?.failedReason).toBeUndefined();
    expect(after?.stats).toBeUndefined();
  });

  it("refuses once anything was sent, for another workspace, and for a read-only member", async () => {
    const { t, draft, asA } = await setup(0);
    const partly = await draft({ status: "failed", stats: { sent: 5, opens: 0, clicks: 0, bounces: 0 } });
    await expect(asA.mutation(api.newsletters.reopen, { id: partly })).rejects.toThrow("Only a newsletter that sent nothing can be opened again");
    const failed = await draft({ status: "failed", failedReason: "not_sent" });
    await expect(t.withIdentity(makeIdentity("org_b", "user_b")).mutation(api.newsletters.reopen, { id: failed })).rejects.toThrow(
      "Newsletter not found",
    );
    await expect(t.withIdentity(makeIdentity("org_a", "user_helper")).mutation(api.newsletters.reopen, { id: failed })).rejects.toThrow();
    expect((await get(t, failed))?.status).toBe("failed");
  });
});

describe("merge fields", () => {
  it("fills the known ones the same way for drips and newsletters", () => {
    const fields = mergeFields({ primaryName: "Dana Seller", spouseName: "Alex" }, { name: "Sam", phone: "555", email: "s@x.test" }, { name: "Acme" });
    expect(substituteVariables("{{firstName}} {{lastName}} & {{spouseName}}: {{agentName}} {{agentPhone}} {{companyName}}", fields, "text")).toBe(
      "Dana Seller & Alex: Sam 555 Acme",
    );
    expect(substituteVariables("Hi {{firstName}}", mergeFields({ primaryName: "Dana" }, null, { name: "Acme" }), "text")).toBe("Hi Dana");
  });
});

describe("who it would go to", () => {
  it("counts from the server: no email, asked to stop, bounced and deleted left out; tags as chosen", async () => {
    const { t, orgA, asA } = await setup(2);
    const noEmail = await createTestContact(t, orgA, { primaryName: "No Email" });
    await t.run((ctx) => ctx.db.patch(noEmail, { primaryEmail: undefined }));
    const stopped = await createTestContact(t, orgA, { primaryName: "Stopped", primaryEmail: "s@example.com" });
    await t.run((ctx) => ctx.db.patch(stopped, { unsubscribed: true }));
    const bounced = await createTestContact(t, orgA, { primaryName: "Bounced", primaryEmail: "b@example.com", tags: ["Buyer"] });
    await t.run((ctx) => ctx.db.patch(bounced, { emailBounces: [{ address: "b@example.com", type: "permanent", at: 1 }] }));
    const gone = await createTestContact(t, orgA, { primaryName: "Gone", primaryEmail: "g@example.com" });
    await t.run((ctx) => ctx.db.patch(gone, { deletedAt: 1 }));
    await createTestContact(t, orgA, { primaryName: "Buyer", primaryEmail: "buyer@example.com", tags: ["Buyer"] });
    expect(await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "all" })).toEqual({ count: 3, more: false });
    expect(await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "tags", recipientTags: ["Buyer"] })).toEqual({
      count: 1, more: false,
    });
    expect(await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "tags", recipientTags: [] })).toEqual({ count: 0, more: false });
  });

  it(`reads at most ${RECIPIENT_COUNT_CAP} contacts and then says "at least"`, async () => {
    const { t, orgA, asA } = await setup(0);
    await t.run(async (ctx) => {
      for (let i = 0; i <= RECIPIENT_COUNT_CAP; i++) {
        await ctx.db.insert("contacts", {
          organizationId: orgA, primaryName: `P${i}`, primaryEmail: `p${i}@example.com`, source: "manual", createdAt: 1,
        } as never);
      }
    });
    expect(await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "all" })).toEqual({ count: RECIPIENT_COUNT_CAP, more: true });
  }, 60_000);

  it("counts the saved newsletter for Send now, only in its own workspace", async () => {
    const { t, draft, asA } = await setup(3);
    const id = await draft({ recipientFilter: "tags", recipientTags: ["Nobody"] });
    expect(await asA.query(api.newsletters.getSendCount, { id })).toEqual({ count: 0, more: false });
    await t.run((ctx) => ctx.db.patch(id, { recipientFilter: "all" }));
    expect(await asA.query(api.newsletters.getSendCount, { id })).toEqual({ count: 3, more: false });
    await expect(t.withIdentity(makeIdentity("org_b", "user_b")).query(api.newsletters.getSendCount, { id })).rejects.toThrow(
      "Newsletter not found",
    );
  });
});
