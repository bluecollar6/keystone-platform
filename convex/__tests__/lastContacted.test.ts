import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";
import { countsAsContact, markContacted } from "../lib/lastContacted";

const DAY = 24 * 60 * 60 * 1000;
type T = ReturnType<typeof createTestConvex>;

async function twoOrgs() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  return {
    t,
    orgA,
    orgB,
    asA: t.withIdentity(makeIdentity("org_a")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

const lastContacted = (t: T, contactId: Id<"contacts">) =>
  t.run(async (ctx) => (await ctx.db.get(contactId))?.lastContactedAt ?? null);

const setLastContacted = (t: T, contactId: Id<"contacts">, at: number) =>
  t.run((ctx) => ctx.db.patch(contactId, { lastContactedAt: at }));

describe("countsAsContact", () => {
  it("counts calls and emails or texts that went out or came in, never notes or failed sends", () => {
    expect(countsAsContact({ channel: "call", direction: "outbound", status: "delivered" })).toBe(true);
    expect(countsAsContact({ channel: "call", direction: "inbound", status: undefined })).toBe(true);
    expect(countsAsContact({ channel: "email", direction: "outbound", status: "sent" })).toBe(true);
    expect(countsAsContact({ channel: "email", direction: "outbound", status: "opened" })).toBe(true);
    expect(countsAsContact({ channel: "sms", direction: "inbound", status: "delivered" })).toBe(true);
    expect(countsAsContact({ channel: "email", direction: "inbound", status: undefined })).toBe(true);

    expect(countsAsContact({ channel: "note", direction: "outbound", status: undefined })).toBe(false);
    expect(countsAsContact({ channel: "note", direction: "inbound", status: "delivered" })).toBe(false);
    expect(countsAsContact({ channel: "email", direction: "outbound", status: "queued" })).toBe(false);
    expect(countsAsContact({ channel: "email", direction: "outbound", status: "failed" })).toBe(false);
    expect(countsAsContact({ channel: "email", direction: "outbound", status: "bounced" })).toBe(false);
    expect(countsAsContact({ channel: "sms", direction: "outbound", status: "failed" })).toBe(false);
    expect(countsAsContact({ channel: "sms", direction: "outbound", status: undefined })).toBe(false);
  });
});

describe("last contacted: logging a call", () => {
  it("moves the date when a call is logged, but not when a note is added", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const noted = await createTestContact(t, orgA, { primaryName: "Noted" });
    const called = await createTestContact(t, orgA, { primaryName: "Called" });

    await asA.mutation(api.communicationLog.addNote, { contactId: noted, body: "Likes the lanai" });
    expect(await lastContacted(t, noted)).toBeNull();

    const before = Date.now();
    await asA.mutation(api.communicationLog.logCall, { contactId: called, direction: "outbound", body: "Left a message" });
    const after = await lastContacted(t, called);
    expect(after).toBeGreaterThanOrEqual(before);
    expect(after).toBeLessThanOrEqual(Date.now());
  });

  it("uses the call's own date, never goes backwards, and never sets a future date", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const contactId = await createTestContact(t, orgA);
    const yesterday = Date.now() - DAY;
    await setLastContacted(t, contactId, yesterday);

    // A call from ten days ago is older than what is stored: the date stays.
    await asA.mutation(api.communicationLog.logCall, { contactId, direction: "inbound", callDate: Date.now() - 10 * DAY });
    expect(await lastContacted(t, contactId)).toBe(yesterday);

    // A call two hours ago is newer: the date moves to the call's time.
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", callDate: twoHoursAgo });
    expect(await lastContacted(t, contactId)).toBe(twoHoursAgo);

    // A call dated in the future is held to now.
    await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound", callDate: Date.now() + 30 * DAY });
    expect(await lastContacted(t, contactId)).toBeLessThanOrEqual(Date.now());
  });

  it("another organization cannot move this contact's date", async () => {
    const { t, orgA, asB } = await twoOrgs();
    const contactId = await createTestContact(t, orgA);
    const lastWeek = Date.now() - 7 * DAY;
    await setLastContacted(t, contactId, lastWeek);

    await expect(
      asB.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" }),
    ).rejects.toThrow("Contact not found");
    expect(await lastContacted(t, contactId)).toBe(lastWeek);
  });
});

describe("last contacted: emails and texts sent", () => {
  it("moves the date when an email or a text actually goes out", async () => {
    const { t, orgA } = await twoOrgs();
    const emailed = await createTestContact(t, orgA, { primaryName: "Emailed" });
    const texted = await createTestContact(t, orgA, { primaryName: "Texted" });

    await t.mutation(internal.communications.createRecord, {
      contactId: emailed, channel: "email", direction: "outbound", subject: "Hi", body: "<p>Hi</p>", status: "sent", externalId: "re_1",
    });
    await t.mutation(internal.communications.createRecord, {
      contactId: texted, channel: "sms", direction: "outbound", body: "Hi", status: "sent", externalId: "SM_1",
    });

    expect(await lastContacted(t, emailed)).toBeTypeOf("number");
    expect(await lastContacted(t, texted)).toBeTypeOf("number");
  });

  it("does not move the date for a failed or queued send, or a note", async () => {
    const { t, orgA } = await twoOrgs();
    const contactId = await createTestContact(t, orgA);
    const lastWeek = Date.now() - 7 * DAY;
    await setLastContacted(t, contactId, lastWeek);

    await t.mutation(internal.communications.createRecord, {
      contactId, channel: "email", direction: "outbound", subject: "Hi", body: "Hi", status: "failed",
    });
    await t.mutation(internal.communications.createRecord, {
      contactId, channel: "sms", direction: "outbound", body: "Hi", status: "queued", externalId: "SM_q",
    });
    await t.mutation(internal.communications.createRecord, {
      contactId, channel: "note", direction: "outbound", body: "Thinking of calling",
    });

    expect(await lastContacted(t, contactId)).toBe(lastWeek);
  });

  it("a queued message that is later delivered counts from when it went out, and never goes backwards", async () => {
    const { t, orgA } = await twoOrgs();
    const contactId = await createTestContact(t, orgA);

    await t.mutation(internal.communications.createRecord, {
      contactId, channel: "email", direction: "outbound", subject: "Hi", body: "Hi", status: "queued", externalId: "re_q",
    });
    expect(await lastContacted(t, contactId)).toBeNull();

    // The message went out ten days ago, but a call yesterday is newer.
    const tenDaysAgo = Date.now() - 10 * DAY;
    const yesterday = Date.now() - DAY;
    await t.run(async (ctx) => {
      const comm = await ctx.db.query("communications").withIndex("by_externalId", (q) => q.eq("externalId", "re_q")).unique();
      await ctx.db.patch(comm!._id, { createdAt: tenDaysAgo });
      await ctx.db.patch(contactId, { lastContactedAt: yesterday });
    });
    await t.mutation(internal.communications.updateStatus, { externalId: "re_q", status: "delivered" });
    expect(await lastContacted(t, contactId)).toBe(yesterday);

    // With nothing newer stored, delivery moves the date to when it went out.
    await t.run((ctx) => ctx.db.patch(contactId, { lastContactedAt: undefined }));
    await t.mutation(internal.communications.updateStatus, { externalId: "re_q", status: "delivered" });
    expect(await lastContacted(t, contactId)).toBe(tenDaysAgo);

    // A later bounce does not move it back.
    await t.mutation(internal.communications.updateStatus, { externalId: "re_q", status: "bounced" });
    expect(await lastContacted(t, contactId)).toBe(tenDaysAgo);
  });
});

describe("last contacted: a text comes in", () => {
  async function withNumbers() {
    const setup = await twoOrgs();
    const { t, orgA, orgB } = setup;
    await t.run(async (ctx) => {
      await ctx.db.patch(orgA, { twilioPhoneNumber: "+12395550001" });
      await ctx.db.patch(orgB, { twilioPhoneNumber: "+12395550002" });
    });
    // The same person is a contact of both agents.
    const inA = await createTestContact(t, orgA, { primaryPhone: "(239) 555-0180" });
    const inB = await createTestContact(t, orgB, { primaryPhone: "239-555-0180" });
    return { ...setup, inA, inB };
  }

  it("moves the date only for the contact of the agent whose number was texted", async () => {
    const { t, inA, inB } = await withNumbers();
    const lastWeek = Date.now() - 7 * DAY;
    await setLastContacted(t, inB, lastWeek);

    const before = Date.now();
    await t.mutation(internal.sms.handleInboundSMS, {
      from: "+12395550180", to: "+12395550001", body: "Is Saturday still on?", twilioSid: "SM_in_1",
    });

    expect(await lastContacted(t, inA)).toBeGreaterThanOrEqual(before);
    expect(await lastContacted(t, inB)).toBe(lastWeek);
  });

  it("moves nothing when the text is to a number no agent owns", async () => {
    const { t, inA, inB } = await withNumbers();
    await t.mutation(internal.sms.handleInboundSMS, {
      from: "+12395550180", to: "+19995550000", body: "Hello", twilioSid: "SM_in_2",
    });
    expect(await lastContacted(t, inA)).toBeNull();
    expect(await lastContacted(t, inB)).toBeNull();
  });
});

describe("markContacted", () => {
  it("never touches a contact that belongs to another organization", async () => {
    const { t, orgA, orgB } = await twoOrgs();
    const contactId = await createTestContact(t, orgA);
    await t.run((ctx) => markContacted(ctx, orgB, contactId, Date.now()));
    expect(await lastContacted(t, contactId)).toBeNull();

    await t.run((ctx) => markContacted(ctx, orgA, contactId, Date.now()));
    expect(await lastContacted(t, contactId)).toBeTypeOf("number");
  });

  it("feeds the 'not contacted in 90 days' count", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const contactId = await createTestContact(t, orgA);
    await setLastContacted(t, contactId, Date.now() - 120 * DAY);
    expect((await asA.query(api.contacts.getImportInsights, {})).notContactedIn90Days).toBe(1);

    await asA.mutation(api.communicationLog.logCall, { contactId, direction: "outbound" });
    expect((await asA.query(api.contacts.getImportInsights, {})).notContactedIn90Days).toBe(0);
  });
});
