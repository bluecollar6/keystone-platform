import { afterEach, describe, expect, it, vi } from "vitest";
import { Webhook } from "svix";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { SendAnswer } from "../communicationActions";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, readyToEmail, stubMarketingEnv, REPLIES_TO, newsletterReaches } from "./helpers.test";
import { dropStaleBounces } from "../lib/emailBounce";

// The product's own web address, set up: while it is the stand-in, no marketing email goes.
vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));

/** What the window sends with each written email. */
const written = () => ({ repliesTo: REPLIES_TO, key: crypto.randomUUID() });
/** The service's id of an email that went. */
const idOf = (answer: SendAnswer): string => {
  if (!answer.ok || !answer.messageId) throw new Error("The email did not go");
  return answer.messageId;
};

// The same stand-in the other webhook tests use: events signed with a test secret, sent to the real route.
// The email service itself is a stubbed fetch: nothing is sent to anyone.
const secret = "whsec_" + Buffer.from("test-secret-with-sufficient-length").toString("base64");
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type T = ReturnType<typeof createTestConvex>;
const REFUSAL = /The last email to this address bounced on [A-Z][a-z]{2} \d{1,2}, \d{4}\. Check the address\./;

let delivered = 0;
function post(t: T, data: Record<string, unknown>, options: { tamper?: boolean } = {}) {
  vi.stubEnv("RESEND_WEBHOOK_SECRET", secret);
  const body = JSON.stringify({ type: "email.bounced", data });
  const time = new Date();
  const id = `msg_bounce_${++delivered}`;
  const signature = new Webhook(secret).sign(id, time, body);
  return t.fetch("/resend-webhook", {
    method: "POST",
    body: options.tamper ? body.replace("email_", "email-") : body,
    headers: { "svix-id": id, "svix-timestamp": String(Math.floor(time.getTime() / 1000)), "svix-signature": signature },
  });
}
const hard = (emailId: string, extra: Record<string, unknown> = {}) => ({
  email_id: emailId, to: ["dana@example.com"], bounce: { type: "Permanent", subType: "General", message: "Mailbox does not exist" }, ...extra,
});

function stubResend() {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  stubMarketingEnv();
  let n = 0;
  const fetch = vi.fn(async () =>
    new Response(JSON.stringify({ id: `re_sent_${++n}` }), { status: 200, headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const dana = await createTestContact(t, orgA, { primaryName: "Dana Seller", primaryEmail: "dana@example.com" });
  // The helper does not take a household email: set it as the contact form stores it.
  await t.run((ctx) => ctx.db.patch(dana, { spouseName: "Alex", spouseEmail: "alex@example.com" }));
  const danaB = await createTestContact(t, orgB, { primaryName: "Dana in B", primaryEmail: "dana@example.com" });
  const sent = (organizationId: Id<"organizations">, contactId: Id<"contacts">, externalId: string, toEmail?: string) =>
    t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId, contactId, channel: "email", direction: "outbound", subject: "Hello", body: "Hi", status: "sent", externalId,
        ...(toEmail ? { toEmail } : {}), createdAt: 1,
      }),
    );
  await sent(orgA, dana, "email_a1", "dana@example.com");
  await readyToEmail(t, orgA);
  return { t, orgA, orgB, dana, danaB, sent, asA: t.withIdentity(makeIdentity("org_a")) };
}
const contact = (t: T, id: Id<"contacts">) => t.run((ctx) => ctx.db.get(id));
const recipients = async (t: T, organizationId: Id<"organizations">) =>
  (await newsletterReaches(t, { organizationId, recipientFilter: "all" })).recipients.map(
    (r: { primaryEmail?: string }) => r.primaryEmail,
  );

describe("a hard bounce reported by the email service", () => {
  it("marks the address the email went to, with its date and kind, and is not a request to stop", async () => {
    const { t, dana } = await setup();
    expect((await post(t, hard("email_a1"))).status).toBe(200);
    const after = await contact(t, dana);
    expect(after?.emailBounces).toEqual([{ address: "dana@example.com", at: expect.any(Number), type: "permanent", subType: "General" }]);
    expect(after?.unsubscribed).toBeFalsy();
    expect(await t.run((ctx) => ctx.db.query("emailOptOutRecords").collect())).toHaveLength(0);
    expect((await t.run((ctx) => ctx.db.query("communications").collect()))[0].status).toBe("bounced");
    // A second report for the same address keeps one entry.
    await post(t, hard("email_a1", { bounce: { type: "Permanent", subType: "Suppressed" } }));
    expect((await contact(t, dana))?.emailBounces).toEqual([expect.objectContaining({ address: "dana@example.com", subType: "Suppressed" })]);
  });

  it("marks nothing for a temporary, transient, undetermined or unclassified bounce", async () => {
    const { t, dana } = await setup();
    for (const bounce of [{ type: "Transient", subType: "MailboxFull" }, { type: "Temporary" }, { type: "Undetermined" }, undefined]) {
      await post(t, { email_id: "email_a1", ...(bounce ? { bounce } : {}) });
    }
    expect((await contact(t, dana))?.emailBounces).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.query("communications").collect()))[0].status).toBe("bounced");
  });

  it("marks nothing for an unsigned or tampered event, or an email recorded without its address", async () => {
    const { t, orgA, dana, sent } = await setup();
    expect((await post(t, hard("email_a1"), { tamper: true })).status).toBe(401);
    await sent(orgA, dana, "email_old");
    await post(t, hard("email_old"));
    expect((await contact(t, dana))?.emailBounces).toBeUndefined();
  });

  it("only touches the workspace that sent the email, whatever address the report names", async () => {
    const { t, dana, danaB } = await setup();
    await post(t, hard("email_a1", { to: ["dana@example.com", "someone@else.com"] }));
    expect((await contact(t, dana))?.emailBounces).toHaveLength(1);
    expect((await contact(t, danaB))?.emailBounces).toBeUndefined();
  });

  it("marks other contacts in the workspace with that main email too, but not deleted ones", async () => {
    const { t, orgA, dana, asA } = await setup();
    const twin = await createTestContact(t, orgA, { primaryName: "Dana (second card)", primaryEmail: "dana@example.com" });
    const gone = await createTestContact(t, orgA, { primaryName: "Dana (deleted)", primaryEmail: "dana@example.com" });
    await asA.mutation(api.contacts.remove, { id: gone });
    await post(t, hard("email_a1"));
    expect((await contact(t, twin))?.emailBounces).toEqual([expect.objectContaining({ address: "dana@example.com" })]);
    expect((await contact(t, gone))?.emailBounces).toBeUndefined();
    expect((await contact(t, dana))?.emailBounces).toHaveLength(1);
  });

  it("marks only the household address when that is where the email went", async () => {
    const { t, orgA, dana, sent, asA } = await setup();
    await sent(orgA, dana, "email_alex", "alex@example.com");
    await post(t, hard("email_alex"));
    expect((await contact(t, dana))?.emailBounces).toEqual([expect.objectContaining({ address: "alex@example.com" })]);
    // The main address still gets newsletters and can be written to; the household one cannot.
    expect(await recipients(t, orgA)).toContain("dana@example.com");
    const fetch = stubResend();
    expect(
      await asA.action(api.communicationActions.sendEmail, { contactId: dana, to: "dana@example.com", cc: "alex@example.com", subject: "Hi", body: "<p>Hi</p>", ...written() }),
    ).toEqual({ ok: false, message: expect.stringMatching(REFUSAL), bouncedAt: expect.any(Number) });
    expect(await asA.action(api.communicationActions.sendEmail, { contactId: dana, to: "dana@example.com", subject: "Hi", body: "<p>Hi</p>", ...written() })).toMatchObject({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("sending to a hard-bounced address", () => {
  it("records where a written email went, and refuses the next one to that address once it bounced", async () => {
    const { t, orgA, asA } = await setup();
    const maria = await createTestContact(t, orgA, { primaryName: "Maria", primaryEmail: "maria@example.test" });
    const fetch = stubResend();
    const email = { contactId: maria, to: "Maria@Example.test ", subject: "Hi", body: "<p>Hi</p>", ...written() };
    const result = await asA.action(api.communicationActions.sendEmail, email);
    const row = await t.run((ctx) => ctx.db.query("communications").withIndex("by_externalId", (q) => q.eq("externalId", idOf(result))).first());
    expect(row?.toEmail).toBe("maria@example.test");
    await post(t, hard(idOf(result)));
    // Refused before anything is sent, with the bounce's time so the screen can give the date itself.
    const at = (await contact(t, maria))?.emailBounces?.[0].at;
    expect(await asA.action(api.communicationActions.sendEmail, email)).toEqual({
      ok: false, message: expect.stringMatching(REFUSAL), bouncedAt: at,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("marks nothing when the email went to more than one address, as the report cannot say which bounced", async () => {
    // The reviewer's case: Dana's main address is fine, the household one is dead, and the email copied both.
    const { t, orgA, dana, asA } = await setup();
    const fetch = stubResend();
    const result = await asA.action(api.communicationActions.sendEmail, {
      contactId: dana, to: "dana@example.com", cc: "Alex@Example.com", subject: "Hi", body: "<p>Hi</p>", ...written(),
    });
    const row = await t.run((ctx) => ctx.db.query("communications").withIndex("by_externalId", (q) => q.eq("externalId", idOf(result))).first());
    expect(row).toMatchObject({ toEmail: "dana@example.com", ccEmails: ["alex@example.com"] });
    await post(t, hard(idOf(result), { to: ["dana@example.com", "alex@example.com"] }));
    expect((await t.run((ctx) => ctx.db.get(row!._id)))?.status).toBe("bounced");
    expect((await contact(t, dana))?.emailBounces).toBeUndefined();
    // Dana is still emailable.
    expect(await recipients(t, orgA)).toContain("dana@example.com");
    expect(await asA.action(api.communicationActions.sendEmail, { contactId: dana, to: "dana@example.com", subject: "Hi", body: "<p>Hi</p>", ...written() })).toMatchObject({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("leaves the address out of newsletters, and holds a drip email without changing the enrollment", async () => {
    const { t, orgA, dana } = await setup();
    await post(t, hard("email_a1"));
    expect(await recipients(t, orgA)).not.toContain("dana@example.com");
    const enrollmentId = await t.run(async (ctx) => {
      const templateId = await ctx.db.insert("emailTemplates", {
        organizationId: orgA, name: "Welcome", subject: "Welcome", body: "<p>Hello</p>", createdAt: Date.now(),
      });
      const campaignId = await ctx.db.insert("dripCampaigns", {
        organizationId: orgA, name: "Welcome", isActive: true, createdAt: Date.now(), steps: [{ delayDays: 0, templateId, channel: "email" }],
      });
      return await ctx.db.insert("dripEnrollments", {
        organizationId: orgA, campaignId, contactId: dana, status: "active", currentStep: 0,
        nextActionAt: Date.now() - 1000, enrolledAt: Date.now() - 1000,
      });
    });
    const before = await t.run((ctx) => ctx.db.get(enrollmentId));
    const fetch = stubResend();
    const alerts = () => t.run((ctx) => ctx.db.query("alerts").collect());
    // Waiting: same step and state; only its due time moves to the next run.
    const waiting = { ...before, nextActionAt: expect.any(Number) };
    const dueAgain = () => t.run((ctx) => ctx.db.patch(enrollmentId, { nextActionAt: Date.now() - 1000 }));
    await t.action(internal.dripProcessorActions.processDueEnrollments, {});
    expect(fetch).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.get(enrollmentId))).toEqual(waiting);
    expect((await t.run((ctx) => ctx.db.get(enrollmentId)))?.nextActionAt).toBeGreaterThan(Date.now());
    expect((await contact(t, dana))?.unsubscribed).toBeFalsy();
    // The agent is told once.
    expect((await alerts()).map((a) => [a.type, a.contactId, a.message])).toEqual([
      ["system", dana, "A follow-up email to Dana Seller is waiting: the last email to dana@example.com bounced. Correct the address on their page."],
    ]);
    // Not again on the next daily run, nor after another bounce report for the same address.
    await dueAgain();
    await t.action(internal.dripProcessorActions.processDueEnrollments, {});
    await post(t, hard("email_a1", { bounce: { type: "Permanent", subType: "Suppressed" } }));
    await dueAgain();
    await t.action(internal.dripProcessorActions.processDueEnrollments, {});
    expect(await alerts()).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.get(enrollmentId))).toEqual(waiting);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("drops the mark for an address the contact no longer has, so changing away and back does not bring it back", async () => {
    const { t, orgA, dana } = await setup();
    await post(t, hard("email_a1"));
    // As contacts.update will once it calls dropStaleBounces after saving.
    await t.run(async (ctx) => {
      await ctx.db.patch(dana, { primaryEmail: "dana.seller@example.com" });
      await dropStaleBounces(ctx, dana);
    });
    expect((await contact(t, dana))?.emailBounces).toBeUndefined();
    await t.run((ctx) => ctx.db.patch(dana, { primaryEmail: "dana@example.com" }));
    expect(await recipients(t, orgA)).toContain("dana@example.com");
  });

  it("clears when the email address is changed, and not when the same address is saved again", async () => {
    const { t, orgA, dana, asA } = await setup();
    await post(t, hard("email_a1"));
    await asA.mutation(api.contacts.update, { id: dana, primaryEmail: "dana@example.com" });
    expect(await recipients(t, orgA)).not.toContain("dana@example.com");
    await asA.mutation(api.contacts.update, { id: dana, primaryEmail: "dana.seller@example.com" });
    expect(await recipients(t, orgA)).toContain("dana.seller@example.com");
    const fetch = stubResend();
    expect(
      await asA.action(api.communicationActions.sendEmail, { contactId: dana, to: "dana.seller@example.com", subject: "Hi", body: "<p>Hi</p>", ...written() }),
    ).toMatchObject({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("clearing a bounce by hand", () => {
  async function bounced() {
    const base = await setup();
    await base.t.run(async (ctx) => {
      await ctx.db.insert("users", {
        organizationId: base.orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test", createdAt: 1,
      });
      await ctx.db.insert("users", {
        organizationId: base.orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
      });
    });
    await post(base.t, hard("email_a1"));
    return base;
  }
  const notes = (t: T, contactId: Id<"contacts">) =>
    t.run(async (ctx) =>
      (await ctx.db.query("communications").withIndex("by_contactId", (q) => q.eq("contactId", contactId)).collect()).filter((c) => c.channel === "note"),
    );

  it("removes the mark once the agent says the address is right, and keeps who and when as a note", async () => {
    const { t, orgA, dana, asA } = await bounced();
    await asA.mutation(api.emailBounces.clear, { contactId: dana, address: " Dana@Example.com" });
    expect((await contact(t, dana))?.emailBounces).toBeUndefined();
    expect(await recipients(t, orgA)).toContain("dana@example.com");
    const [note] = await notes(t, dana);
    expect(note).toMatchObject({
      organizationId: orgA, direction: "outbound",
      body: "Sam Agent cleared the bounce on dana@example.com: Dana Seller confirmed it is their address.",
    });
    expect(note.createdAt).toBeTypeOf("number");
    await expect(asA.mutation(api.emailBounces.clear, { contactId: dana, address: "dana@example.com" })).rejects.toThrow(
      "There is no bounce to clear for this address",
    );
  });

  it("by someone with no name yet, the note says a team member did it", async () => {
    const { t, orgA, dana } = await bounced();
    await t.run(async (ctx) => {
      for (const one of await ctx.db.query("users").collect()) if (one.organizationId === orgA) await ctx.db.patch(one._id, { name: "" });
    });
    await t.withIdentity({ ...makeIdentity("org_a"), name: undefined }).mutation(api.emailBounces.clear, { contactId: dana, address: "dana@example.com" });
    expect((await notes(t, dana))[0].body).toMatch(/^A team member cleared the bounce on /);
  });

  it("refuses a read-only member and another workspace, and changes nothing", async () => {
    const { t, dana } = await bounced();
    const asHelper = t.withIdentity(makeIdentity("org_a", "user_helper"));
    const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
    await expect(asHelper.mutation(api.emailBounces.clear, { contactId: dana, address: "dana@example.com" })).rejects.toThrow();
    await expect(asB.mutation(api.emailBounces.clear, { contactId: dana, address: "dana@example.com" })).rejects.toThrow("Contact not found");
    expect((await contact(t, dana))?.emailBounces).toHaveLength(1);
    expect(await notes(t, dana)).toHaveLength(0);
  });
});
