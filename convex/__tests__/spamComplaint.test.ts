import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Webhook } from "svix";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// The same stand-in the other webhook tests use: events signed with a test secret, sent to the real route.
const secret = "whsec_" + Buffer.from("test-secret-with-sufficient-length").toString("base64");
beforeEach(() => vi.stubEnv("RESEND_WEBHOOK_SECRET", secret));
afterEach(() => vi.unstubAllEnvs());

type T = ReturnType<typeof createTestConvex>;
const REFUSAL = "This person marked your email as spam, so marketing emails to them stay off.";

let delivered = 0;
/** Each delivery is a new event with its own id, as Resend sends them (retries of one event are in resendWebhookReplay). */
function post(t: T, event: unknown, options: { tamper?: boolean; raw?: string } = {}) {
  const body = options.raw ?? JSON.stringify(event);
  const time = new Date();
  const id = `msg_${++delivered}`;
  const signature = new Webhook(secret).sign(id, time, body);
  return t.fetch("/resend-webhook", {
    method: "POST",
    body: options.tamper ? body.replace("email_", "email-") : body,
    headers: { "svix-id": id, "svix-timestamp": String(Math.floor(time.getTime() / 1000)), "svix-signature": signature },
  });
}
const complaint = (emailId: string, to = "dana@example.com") => ({ type: "email.complained", data: { email_id: emailId, to: [to] } });

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test", createdAt: 1,
    });
  });
  const dana = await createTestContact(t, orgA, { primaryName: "Dana Seller", primaryEmail: "dana@example.com" });
  // Workspace B has its own contact at the very same address.
  const danaB = await createTestContact(t, orgB, { primaryName: "Dana in B", primaryEmail: "dana@example.com" });
  const sent = (organizationId: Id<"organizations">, contactId: Id<"contacts">, externalId: string, channel: "email" | "sms" = "email") =>
    t.run((ctx) =>
      ctx.db.insert("communications", {
        organizationId, contactId, channel, direction: "outbound", subject: "Hello", body: "Hi", status: "sent", externalId, createdAt: 1,
      }),
    );
  await sent(orgA, dana, "email_a1");
  return { t, orgA, orgB, dana, danaB, sent, asA: t.withIdentity(makeIdentity("org_a")), asB: t.withIdentity(makeIdentity("org_b", "user_b")) };
}
const rowsOf = (t: T, contactId: Id<"contacts">) =>
  t.run((ctx) => ctx.db.query("emailOptOutRecords").withIndex("by_contactId", (q) => q.eq("contactId", contactId)).collect());
const flag = (t: T, contactId: Id<"contacts">) => t.run(async (ctx) => (await ctx.db.get(contactId))?.unsubscribed);

describe("a spam complaint from the email service", () => {
  it("stops the person's marketing emails, recorded as a complaint, and once only for a repeat", async () => {
    const { t, orgA, dana } = await setup();
    expect((await post(t, complaint("email_a1"))).status).toBe(200);
    expect(await flag(t, dana)).toBe(true);
    const rows = await rowsOf(t, dana);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      organizationId: orgA, action: "stopped", source: "spam_complaint", clerkUserId: "system", note: "Marked one of your emails as spam.",
    });
    expect(rows[0].byName).toBeUndefined();
    // The message is marked as complained, as before.
    expect((await t.run((ctx) => ctx.db.query("communications").collect()))[0].status).toBe("complained");

    // The service sends the same event again: still one row.
    expect((await post(t, complaint("email_a1"))).status).toBe(200);
    expect(await rowsOf(t, dana)).toHaveLength(1);
    // And newsletters leave the address out.
    const recipients = await t.query(internal.newsletters.getRecipients, { organizationId: orgA, recipientFilter: "all" });
    expect(recipients.some((r: { primaryEmail?: string }) => r.primaryEmail === "dana@example.com")).toBe(false);
  });

  it("records nothing for an unsigned, tampered or malformed event", async () => {
    const { t, dana } = await setup();
    expect((await post(t, complaint("email_a1"), { tamper: true })).status).toBe(401);
    expect((await post(t, null, { raw: "{not json" })).status).toBe(401);
    const unsigned = await t.fetch("/resend-webhook", { method: "POST", body: JSON.stringify(complaint("email_a1")) });
    expect(unsigned.status).toBe(400);
    // Signed but missing the message id, or for a message we never sent: nothing.
    expect((await post(t, { type: "email.complained", data: { to: ["dana@example.com"] } })).status).toBe(200);
    expect((await post(t, complaint("email_unknown"))).status).toBe(200);
    expect(await flag(t, dana)).toBeFalsy();
    expect(await rowsOf(t, dana)).toHaveLength(0);
    expect((await t.run((ctx) => ctx.db.query("communications").collect()))[0].status).toBe("sent");
  });

  it("only touches the workspace that sent the message, whatever address the report names", async () => {
    const { t, dana, danaB, sent, orgB } = await setup();
    await post(t, complaint("email_a1", "dana@example.com"));
    expect(await flag(t, dana)).toBe(true);
    expect(await flag(t, danaB)).toBeFalsy();
    expect(await rowsOf(t, danaB)).toHaveLength(0);
    // A complaint about B's own message stops only B's contact.
    await sent(orgB, danaB, "email_b1");
    await post(t, complaint("email_b1"));
    expect(await flag(t, danaB)).toBe(true);
    expect(await rowsOf(t, dana)).toHaveLength(1);
  });

  it("does not stop marketing for a bounce, and leaves a text's record alone", async () => {
    const { t, orgA, dana, sent } = await setup();
    await post(t, { type: "email.bounced", data: { email_id: "email_a1" } });
    expect((await t.run((ctx) => ctx.db.query("communications").collect()))[0].status).toBe("bounced");
    expect(await flag(t, dana)).toBeFalsy();
    expect(await rowsOf(t, dana)).toHaveLength(0);
    // Only an email can be complained about.
    const other = await createTestContact(t, orgA, { primaryName: "Texted", primaryEmail: "texted@example.com" });
    await sent(orgA, other, "sms_1", "sms");
    await post(t, complaint("sms_1"));
    expect(await flag(t, other)).toBeFalsy();
  });

  it("stops every other contact in the workspace at that main email, each with its own row, and not another workspace's", async () => {
    const { t, orgA, dana, danaB, asA } = await setup();
    const twin = await createTestContact(t, orgA, { primaryName: "Dana (second card)", primaryEmail: "dana@example.com" });
    // Stopped by the agent at another address, then given this one directly (an agent's stop now covers the
    // whole address, so stopping it here would stop the others too).
    const stoppedBefore = await createTestContact(t, orgA, { primaryName: "Dana (already off)", primaryEmail: "off@example.com" });
    await asA.mutation(api.emailOptOut.stop, { contactId: stoppedBefore });
    await t.run((ctx) => ctx.db.patch(stoppedBefore, { primaryEmail: "dana@example.com" }));
    await post(t, complaint("email_a1"));
    expect(await flag(t, dana)).toBe(true);
    expect(await flag(t, twin)).toBe(true);
    expect((await rowsOf(t, twin))).toHaveLength(1);
    expect((await rowsOf(t, twin))[0]).toMatchObject({
      source: "spam_complaint", clerkUserId: "system", note: "Another contact with this email address marked one of your emails as spam.",
    });
    // Already off: no second row, but still held.
    expect((await rowsOf(t, stoppedBefore)).map((row) => row.source)).toEqual(["agent"]);
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: stoppedBefore, reason: "They asked on a call" })).rejects.toThrow(REFUSAL);
    // Workspace B's contact at the same address is untouched.
    expect(await flag(t, danaB)).toBeFalsy();
    expect(await rowsOf(t, danaB)).toHaveLength(0);
    // A repeat of the event writes nothing more for anyone.
    await post(t, complaint("email_a1"));
    expect(await rowsOf(t, dana)).toHaveLength(1);
    expect(await rowsOf(t, twin)).toHaveLength(1);
  });

  it("puts the complaint on top of an agent's stop, so it cannot be switched back on", async () => {
    const { t, dana, asA } = await setup();
    await asA.mutation(api.emailOptOut.stop, { contactId: dana, note: "On a call" });
    await post(t, complaint("email_a1"));
    expect((await rowsOf(t, dana)).map((row) => row.source).sort()).toEqual(["agent", "spam_complaint"]);
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "I marked the wrong person" })).rejects.toThrow(REFUSAL);
    expect(await flag(t, dana)).toBe(true);
  });
});

describe("after a spam complaint", () => {
  it("refuses the agent's switch back on, and tells the card", async () => {
    const { t, dana, asA } = await setup();
    await post(t, complaint("email_a1"));
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "They asked on a call" })).rejects.toThrow(REFUSAL);
    expect(await flag(t, dana)).toBe(true);
    const card = await asA.query(api.emailOptOut.forContact, { contactId: dana });
    expect(card).toMatchObject({ unsubscribed: true, spam: true, carried: false });
    expect(card?.since).toBe(card?.records[0].createdAt);
    expect(card?.records[0]).toMatchObject({ source: "spam_complaint", byName: null });
    // The old switch cannot do it either.
    await expect(asA.mutation(api.contacts.toggleUnsubscribe, { id: dana })).rejects.toThrow("with a reason");
  });

  const CARRIED_SPAM = "Carried over: this email address marked one of your emails as spam.";
  async function expectLocked(t: T, asA: ReturnType<T["withIdentity"]>, orgA: Id<"organizations">, contactId: Id<"contacts">) {
    expect(await flag(t, contactId)).toBe(true);
    await expect(asA.mutation(api.emailOptOut.restart, { contactId, reason: "They asked on a call" })).rejects.toThrow(REFUSAL);
    expect(await flag(t, contactId)).toBe(true);
    expect((await asA.query(api.emailOptOut.forContact, { contactId }))?.spam).toBe(true);
    const recipients = await t.query(internal.newsletters.getRecipients, { organizationId: orgA, recipientFilter: "all" });
    expect(recipients.some((r: { primaryEmail?: string }) => r.primaryEmail === "dana@example.com")).toBe(false);
  }

  it("carries to a re-added contact as a spam complaint, which cannot be switched back on", async () => {
    const { t, orgA, dana, asA } = await setup();
    await post(t, complaint("email_a1"));
    await asA.mutation(api.contacts.remove, { id: dana });
    const again = await asA.mutation(api.contacts.create, { primaryName: "Dana Seller", primaryEmail: "dana@example.com", source: "manual" });
    expect((await rowsOf(t, again))[0]).toMatchObject({ action: "stopped", source: "spam_complaint", note: CARRIED_SPAM });
    await expectLocked(t, asA, orgA, again);
    // The card can still show the complaint it came from.
    expect((await asA.query(api.emailOptOut.forContact, { contactId: again }))?.original).toMatchObject({
      byName: null, note: "Marked one of your emails as spam.", spam: true,
    });
  });

  it("locks a second contact added at the address while the first is still there", async () => {
    const { t, orgA, asA } = await setup();
    await post(t, complaint("email_a1"));
    const second = await asA.mutation(api.contacts.create, { primaryName: "D. Seller", primaryEmail: "dana@example.com", source: "manual" });
    expect((await rowsOf(t, second))[0]).toMatchObject({ source: "spam_complaint", note: CARRIED_SPAM });
    await expectLocked(t, asA, orgA, second);
  });

  it("locks another contact whose email is edited to the address", async () => {
    const { t, orgA, asA } = await setup();
    await post(t, complaint("email_a1"));
    const sam = await createTestContact(t, orgA, { primaryName: "Sam Other", primaryEmail: "sam.other@example.com" });
    await asA.mutation(api.contacts.update, { id: sam, primaryEmail: "dana@example.com" });
    expect((await rowsOf(t, sam))[0]).toMatchObject({ source: "spam_complaint", note: CARRIED_SPAM });
    await expectLocked(t, asA, orgA, sam);
  });

  it("refuses a switch back on for a contact whose main address's newest decision is a complaint, however it was stopped", async () => {
    const { t, orgA, asA } = await setup();
    // A contact the agent stopped by hand at another address, later given the complained address as its MAIN email.
    const lee = await createTestContact(t, orgA, { primaryName: "Lee", primaryEmail: "lee@example.com" });
    await asA.mutation(api.emailOptOut.stop, { contactId: lee });
    await post(t, complaint("email_a1"));
    await t.run((ctx) => ctx.db.patch(lee, { primaryEmail: "dana@example.com" }));
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: lee, reason: "They asked on a call" })).rejects.toThrow(REFUSAL);
    expect(await flag(t, lee)).toBe(true);
    // As a household email only, the complaint does not hold Lee: Lee's own agent stop can be switched back on.
    await t.run((ctx) => ctx.db.patch(lee, { primaryEmail: "lee@example.com", spouseEmail: "dana@example.com" }));
    await asA.mutation(api.emailOptOut.restart, { contactId: lee, reason: "They asked on a call" });
    expect(await flag(t, lee)).toBe(false);
  });
});
