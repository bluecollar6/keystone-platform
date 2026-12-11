import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { contactNameFields } from "../lib/contactPaging";
import { writeAddress } from "../lib/emailOptOut";
import { SIGN_INS_A_DAY_MAX, SIGN_INS_A_HOUSE_MAX, SIGN_IN_BUSY, SIGN_IN_CLOSED, SIGN_IN_FULL, SIGN_IN_MESSAGES, SIGN_IN_OFTEN, TAKEN_BACK } from "../lib/openHouseSignIn";
import { OPEN_HOUSE_HELD_STEP, OPEN_HOUSE_VISITS_MAX } from "../lib/openHouseVisits";
import { OPEN_HOUSE_UNAVAILABLE_MESSAGE } from "../lib/publicForms";
import { EMAIL_TICKED_AFTER_STOP } from "../lib/emailConsent";
import { TICKED_STOPPED_NUMBER } from "../lib/smsConsent";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/** Signing in online at an open house: what is stored, and what a page anyone can fill in must never do. */

afterEach(() => {
  vi.useRealTimers();
});

const DAY = "2026-12-12";
/** One in the afternoon in Florida, on the open house's day. */
const DURING = "2026-12-12T18:00:00Z";

async function setup(now = DURING) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", name: "Gulf Homes", ownerId: "user_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", ownerId: "user_b", subdomain: "b" });
  const [house, other] = await t.run(async (ctx) => {
    const person = { email: "sign-in@example.test", createdAt: 1 };
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_a", role: "owner", name: "Rosa Delgado", ...person });
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", ...person });
    await ctx.db.insert("users", { organizationId: orgB, clerkUserId: "user_b", role: "owner", name: "Bo", ...person });
    const property = { stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, createdAt: 1 };
    return [
      await ctx.db.insert("properties", { organizationId: orgA, address: "7 Egret Court", ...property } as never),
      await ctx.db.insert("properties", { organizationId: orgB, address: "9 Bay St", ...property } as never),
    ] as Id<"properties">[];
  });
  const owner = t.withIdentity(makeIdentity("org_a", "user_a"));
  const code = await owner.mutation(api.openHouseSignIn.makeCode, { propertyId: house, openHouseOn: DAY });
  const signIn = (visitor: { name: string; email?: string; phone?: string } & Record<string, unknown>) =>
    t.mutation(internal.openHouseSignIn.store, { code, email: "", phone: "", ...visitor });
  const rows = async () =>
    await t.run(async (ctx) => ({
      contacts: await ctx.db.query("contacts").collect(),
      visits: await ctx.db.query("openHouseVisits").collect(),
      alerts: await ctx.db.query("alerts").collect(),
      activity: await ctx.db.query("contactActivity").collect(),
      emailConsent: await ctx.db.query("emailConsentRecords").collect(),
      smsConsent: await ctx.db.query("consentRecords").collect(),
      enrollments: await ctx.db.query("dripEnrollments").collect(),
    }));
  const known = async (fields: Parameters<typeof createTestContact>[2]) => {
    const id = await createTestContact(t, orgA, fields);
    await t.run((ctx) => ctx.db.patch(id, contactNameFields(fields?.primaryName ?? "Test Contact")));
    return id;
  };
  return {
    t, orgA, orgB, house, other, owner, code, signIn, rows, known,
    helper: t.withIdentity(makeIdentity("org_a", "user_helper")),
    stranger: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

describe("someone new", () => {
  it("becomes a contact on the list, with their answers and the boxes they ticked", async () => {
    const s = await setup();
    expect(
      await s.signIn({ name: " Ana <Ruiz> ", email: "Ana@Example.test", phone: "239-555-0101", timeline: "3-6 months", preApproved: true, emailTick: true, smsTick: true, pageUrl: "https://a.test/x" }),
    ).toEqual({ ok: true });
    const { contacts, visits, activity, emailConsent, smsConsent } = await s.rows();
    expect(contacts).toHaveLength(1);
    expect(contacts[0]).toMatchObject({
      primaryName: "Ana Ruiz", primaryEmail: "ana@example.test", primaryPhone: "239-555-0101", source: "openHouse", tags: ["Open House"],
      notes: "Buying timeline: 3-6 months (Pre-approved)", emailAgreedAddress: "ana@example.test", smsConsent: "granted",
    });
    expect(contacts[0].lastContactedAt).toBeUndefined();
    expect(visits).toHaveLength(1);
    expect(visits[0]).toMatchObject({ propertyId: s.house, contactId: contacts[0]._id, visitedOn: DAY, sheetName: "Ana Ruiz", source: "online", timeline: "3-6 months", preApproved: true });
    // Their ticks counted, so nothing on the visit says otherwise.
    for (const field of ["emailTicked", "smsTicked", "askWho", "sheetEmail", "sheetPhone"]) expect(visits[0]).not.toHaveProperty(field);
    expect(emailConsent).toMatchObject([{ source: "open_house_form", address: "ana@example.test", pageUrl: "https://a.test/x" }]);
    expect(smsConsent).toMatchObject([{ action: "granted", source: "open_house", phone: "239-555-0101" }]);
    expect(activity).toMatchObject([{ activityType: "open_house_visit", metadata: { propertyAddress: "7 Egret Court" } }]);
  });

  it("a phone alone is enough; nothing ticked is nothing agreed; an answer not on the page is left out", async () => {
    const s = await setup();
    expect(await s.signIn({ name: "Ana Ruiz", phone: "239-555-0101", timeline: "<script>", emailTick: true })).toEqual({ ok: true });
    const { contacts, visits, emailConsent, smsConsent } = await s.rows();
    expect(contacts[0].primaryEmail).toBeUndefined();
    expect(contacts[0].notes).toBeUndefined();
    expect(visits[0].timeline).toBeUndefined();
    expect([emailConsent, smsConsent]).toEqual([[], []]);
  });

  it("an address and a number that asked to stop stay stopped, whatever is ticked", async () => {
    const s = await setup();
    await s.t.run(async (ctx) => {
      await writeAddress(ctx, s.orgA, "ana@example.test", { decision: "stopped", source: "agent" }, { createdAt: 1 });
      await ctx.db.insert("smsStops", { organizationId: s.orgA, phoneKey: "2395550101", stoppedAt: 1, source: "stop_reply" });
    });
    await s.signIn({ name: "Ana Ruiz", email: "ana@example.test", phone: "239-555-0101", emailTick: true, smsTick: true });
    const { contacts, emailConsent, smsConsent } = await s.rows();
    expect(contacts[0]).toMatchObject({ unsubscribed: true, smsConsent: "revoked" });
    // Nothing that would begin to count if the stop were lifted one day: the record says it did not count.
    expect(contacts[0].emailAgreedAt).toBeUndefined();
    expect(emailConsent.map((record) => record.note)).toEqual([EMAIL_TICKED_AFTER_STOP]);
    expect(smsConsent.map((record) => record.detail)).toEqual([TICKED_STOPPED_NUMBER]);
  });

  it("the box ticked again, as they or as someone else, adds no second agreement", async () => {
    const s = await setup();
    for (const name of ["Ana Ruiz", "Ana Ruiz", "Luis Ruiz"]) await s.signIn({ name, email: "ana@example.test", phone: "239-555-0101", emailTick: true, smsTick: true });
    const { contacts, emailConsent, smsConsent } = await s.rows();
    expect([contacts.length, emailConsent.length, smsConsent.length]).toEqual([1, 1, 1]);
  });
});

describe("someone already in the contacts", () => {
  const ANA = { primaryName: "Ana Ruiz", primaryEmail: "ana@example.test", primaryPhone: "239-555-0101", tags: ["Buyer"] };

  it("is never changed, and nothing they tick counts: it is kept on the visit", async () => {
    const s = await setup();
    const ana = await s.known(ANA);
    const before = await s.t.run((ctx) => ctx.db.get(ana));
    const ticks = { emailTick: true, smsTick: true, timeline: "immediately", preApproved: true };
    expect(await s.signIn({ name: "ruiz, ana", email: "ana@example.test", phone: "239-555-0199", ...ticks })).toEqual({ ok: true });
    const { contacts, visits, activity, emailConsent, smsConsent } = await s.rows();
    expect(contacts).toEqual([before]);
    expect([activity, emailConsent, smsConsent]).toEqual([[], [], []]);
    expect(visits).toHaveLength(1);
    expect(visits[0]).toMatchObject({ contactId: ana, sheetPhone: "239-555-0199", emailTicked: true, smsTicked: true, timeline: "immediately" });
    expect(visits[0]).not.toHaveProperty("askWho");
    const { visitors } = await s.owner.query(api.openHouseVisits.list, { propertyId: s.house });
    expect(visitors[0]).toMatchObject({
      name: "Ana Ruiz", texting: "notAgreed", sheetPhone: "239-555-0199",
      online: { timeline: "immediately", preApproved: true, emailTicked: true, smsTicked: true, askWho: false },
    });
  });

  it("a contact without a phone is not given the one typed", async () => {
    const s = await setup();
    const ana = await s.known({ primaryName: "Ana Ruiz", primaryEmail: "ana@example.test" });
    await s.signIn({ name: "Ana Ruiz", email: "ana@example.test", phone: "239-555-0199", smsTick: true });
    const contact = await s.t.run((ctx) => ctx.db.get(ana));
    expect(contact).not.toHaveProperty("primaryPhone");
    expect(contact).not.toHaveProperty("smsConsent");
  });

  it("no campaign starts, for them or for someone new, even one that starts from the Open House tag", async () => {
    const s = await setup();
    await s.known(ANA);
    await s.t.run(async (ctx) => {
      const templateId = await ctx.db.insert("emailTemplates", { organizationId: s.orgA, name: "Hi", subject: "Hi", body: "Hi", category: "drip", createdAt: 1 });
      await ctx.db.insert("dripCampaigns", {
        organizationId: s.orgA, name: "After the open house", isActive: true, triggerTag: "Open House", steps: [{ templateId, delayDays: 0, channel: "email" }], createdAt: 1,
      });
    });
    await s.signIn({ name: "Ana Ruiz", email: "ana@example.test", emailTick: true });
    await s.signIn({ name: "New Person", email: "new@example.test", emailTick: true });
    expect((await s.rows()).enrollments).toEqual([]);
  });

  it("the page's answer is the same for someone known, someone asked about and someone new", async () => {
    const s = await setup();
    await s.known(ANA);
    const answers = [
      await s.signIn({ name: "Ana Ruiz", email: "ana@example.test" }),
      await s.signIn({ name: "Luis Ruiz", phone: "239-555-0101" }),
      await s.signIn({ name: "New Person", email: "new@example.test" }),
    ];
    expect(answers).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
  });

  it("signing in twice is one visit, with the same answer", async () => {
    const s = await setup();
    for (const name of ["Ana Ruiz", "Ana Ruiz"]) expect(await s.signIn({ name, email: "ana@example.test" })).toEqual({ ok: true });
    vi.setSystemTime(Date.now() + 11 * 60_000); // past the three an email may sign in within ten minutes
    for (const name of ["Luis Ruiz", "luis ruiz"]) expect(await s.signIn({ name, email: "ana@example.test", phone: "239-555-0177" })).toEqual({ ok: true });
    const { contacts, visits } = await s.rows();
    expect(contacts).toHaveLength(1);
    expect(visits.map((visit) => [visit.sheetName, visit.askWho])).toEqual([["Ana Ruiz", undefined], ["Luis Ruiz", true]]);
  });
});

describe("signing in again with other boxes ticked", () => {
  const KEY = "a".repeat(32);
  const ANA = { name: "Ana Ruiz", email: "ana@example.test", phone: "239-555-0101" };
  const BOTH = { emailTick: true, smsTick: true };
  /** A sending of one filled-in form; each a minute after the last, unless it is past the three in ten minutes. */
  async function form() {
    const s = await setup();
    const send = async (press: number | null, ticks: Record<string, unknown> = {}, key = KEY) => {
      vi.setSystemTime(Date.now() + 4 * 60_000);
      return await s.signIn({ ...ANA, ...(press === null ? {} : { formKey: key, formPress: press }), pageUrl: `https://a.test/${press}`, ...ticks });
    };
    const now = async () => {
      const { contacts, visits, emailConsent, smsConsent } = await s.rows();
      return {
        contact: contacts[0], visit: visits[0], counts: [contacts.length, visits.length],
        agreed: [contacts[0].emailAgreedAt !== undefined, contacts[0].smsConsent ?? "none"],
        email: emailConsent, sms: smsConsent,
        records: [emailConsent.map((one) => one.note ?? "counts"), smsConsent.map((one) => one.detail ?? "counts")],
      };
    };
    return { ...s, send, now };
  }
  const AGREED = [true, "granted"];
  const NEITHER = [false, "none"];

  it.each([
    ["the same form sent again", 2, KEY],
    ["another form, or another phone", 1, "b".repeat(32)],
    ["a page that says nothing of which form it is", null, KEY],
  ])("agreeing to less wins at once: %s", async (_, press, key) => {
    const s = await form();
    expect(await s.send(1, BOTH)).toEqual({ ok: true });
    const first = await s.now();
    expect(first.agreed).toEqual(AGREED);
    expect(await s.send(press, {}, key)).toEqual({ ok: true });
    const after = await s.now();
    expect(after.agreed).toEqual(NEITHER);
    for (const field of ["emailAgreedAt", "emailAgreedAddress", "smsConsent", "smsConsentAt"]) expect(after.contact).not.toHaveProperty(field);
    expect(after.records).toEqual([[TAKEN_BACK], [TAKEN_BACK]]);
    expect(after.counts).toEqual([1, 1]);
    // Not a stop: they may agree another day.
    expect(after.contact.unsubscribed).toBeUndefined();
    expect(await s.t.run(async (ctx) => [...(await ctx.db.query("smsStops").collect()), ...(await ctx.db.query("emailAddressDecisions").collect())])).toEqual([]);
    // Nothing else of the contact changed, and what they agreed to is still on record with its words.
    const { emailAgreedAt: _a, emailAgreedAddress: _b, smsConsent: _c, smsConsentAt: _d, ...rest } = first.contact;
    expect(after.contact).toEqual(rest);
    expect([after.email[0], after.sms[0]]).toEqual([{ ...first.email[0], note: TAKEN_BACK }, { ...first.sms[0], detail: TAKEN_BACK }]);
  });

  it("one box taken back leaves the other as it was", async () => {
    const s = await form();
    await s.send(1, BOTH);
    const before = await s.now();
    await s.send(2, { smsTick: true });
    const after = await s.now();
    expect(after.agreed).toEqual([false, "granted"]);
    expect(after.sms).toEqual(before.sms);
    await s.send(3, {});
    expect((await s.now()).agreed).toEqual(NEITHER);
  });

  it("agreeing to more is a new agreement with its own time and page, only from the same form sent later", async () => {
    const s = await form();
    await s.send(1);
    for (const [press, key] of [[1, KEY], [null, KEY]] as const) {
      await s.send(press, BOTH, key);
      expect(await s.now()).toMatchObject({ agreed: NEITHER, records: [[], []] });
    }
    const t = await form();
    await t.send(1, BOTH);
    await t.send(2);
    await t.send(3, BOTH);
    const now = await t.now();
    expect(now.agreed).toEqual(AGREED);
    expect(now.records).toEqual([[TAKEN_BACK, "counts"], [TAKEN_BACK, "counts"]]);
    expect(now.email[1]).toMatchObject({ source: "open_house_form", address: ANA.email, pageUrl: "https://a.test/3", wording: now.email[0].wording, createdAt: Date.now() });
    expect(now.sms[1]).toMatchObject({ action: "granted", source: "open_house", phone: ANA.phone, pageUrl: "https://a.test/3", disclosure: now.sms[0].disclosure, createdAt: Date.now() });
    expect(now.contact).toMatchObject({ emailAgreedAt: Date.now(), smsConsentAt: Date.now() });
    // And back again: the newest is the one taken back.
    await t.send(4);
    expect(await t.now()).toMatchObject({ agreed: NEITHER, records: [[TAKEN_BACK, TAKEN_BACK], [TAKEN_BACK, TAKEN_BACK]] });
  });

  it("another form never adds, and once one has been sent neither does the first: which came last cannot be told", async () => {
    const s = await form();
    await s.send(1);
    await s.send(1, BOTH, "b".repeat(32));
    await s.send(2, BOTH, "b".repeat(32));
    await s.send(2, BOTH);
    expect(await s.now()).toMatchObject({ agreed: NEITHER, records: [[], []], counts: [1, 1] });
  });

  it("an earlier sending that arrives after a later one changes nothing, either way", async () => {
    const s = await form();
    await s.send(3);
    expect(await s.send(2, BOTH)).toEqual({ ok: true });
    expect(await s.now()).toMatchObject({ agreed: NEITHER, records: [[], []] });
    const t = await form();
    await t.send(3, BOTH);
    expect(await t.send(2)).toEqual({ ok: true });
    expect((await t.now()).agreed).toEqual(AGREED);
    // Sent three times with nothing ticked, the second with both and last to arrive.
    const u = await form();
    await u.send(1);
    await u.send(3);
    await u.send(2, BOTH);
    expect((await u.now()).agreed).toEqual(NEITHER);
  });

  it("the same form with the email put right: the first address is no longer agreed for, whichever arrives last", async () => {
    const s = await form();
    const typo = { email: "ana@exmaple.test", phone: "" };
    const right = { email: ANA.email, phone: "" };
    await s.send(1, { ...typo, emailTick: true });
    await s.send(2, { ...right, emailTick: true });
    const agreed = async (of: typeof s) => (await of.rows()).contacts.map((contact) => [contact.primaryEmail, contact.emailAgreedAt !== undefined]);
    expect(await agreed(s)).toEqual([[typo.email, false], [right.email, true]]);
    const t = await form();
    await t.send(2, right);
    await t.send(1, { ...typo, emailTick: true });
    expect(await agreed(t)).toEqual([[right.email, false], [typo.email, false]]);
    expect((await t.rows()).emailConsent).toEqual([]);
  });

  it("the first address stays agreed for where this visit did not make its contact, or the agent recorded it since", async () => {
    const typo = { email: "ana@exmaple.test", phone: "" };
    const right = { email: ANA.email, phone: "" };
    const first = async (s: Awaited<ReturnType<typeof form>>) => (await s.rows()).contacts.find((contact) => contact.primaryEmail === typo.email)!;
    const s = await form();
    const id = await s.known({ primaryName: "Ana Ruiz", primaryEmail: typo.email });
    await s.t.run(async (ctx) => {
      await ctx.db.insert("emailConsentRecords", { organizationId: s.orgA, contactId: id, address: typo.email, source: "open_house_form", createdAt: 5 });
      await ctx.db.patch(id, { emailAgreedAt: 5, emailAgreedAddress: typo.email });
    });
    const before = await first(s);
    await s.send(1, { ...typo, emailTick: true });
    await s.send(2, right);
    expect(await first(s)).toEqual(before);
    expect((await s.rows()).emailConsent.map((one) => one.note)).toEqual([undefined]);

    const t = await form();
    await t.send(1, { ...typo, emailTick: true });
    const made = await first(t);
    const byAgent = Date.now() + 1000;
    await t.t.run(async (ctx) => {
      await ctx.db.insert("emailConsentRecords", { organizationId: t.orgA, contactId: made._id, address: typo.email, source: "agent", clerkUserId: "user_a", createdAt: byAgent });
      await ctx.db.patch(made._id, { emailAgreedAt: byAgent });
    });
    await t.send(2, right);
    expect(await first(t)).toEqual({ ...made, emailAgreedAt: byAgent });
  });

  it("the same boxes again write nothing but that they were sent", async () => {
    const s = await form();
    await s.send(1, BOTH);
    const before = await s.rows();
    await s.send(2, BOTH);
    await s.send(2, BOTH);
    expect(await s.rows()).toEqual({ ...before, visits: [{ ...before.visits[0], formPress: 2 }] });
  });

  it("what an agent recorded, and what was agreed before the visit, is never taken back", async () => {
    const s = await form();
    await s.send(1, BOTH);
    const id = (await s.now()).contact._id;
    const byAgent = Date.now() + 1000;
    await s.t.run(async (ctx) => {
      await ctx.db.insert("emailConsentRecords", { organizationId: s.orgA, contactId: id, address: ANA.email, source: "agent", clerkUserId: "user_a", createdAt: byAgent });
      await ctx.db.patch(id, { emailAgreedAt: byAgent });
    });
    await s.send(2);
    const after = await s.now();
    expect(after.contact).toMatchObject({ emailAgreedAt: byAgent, emailAgreedAddress: ANA.email });
    expect(after.email.map((one) => [one.source, one.note])).toEqual([["open_house_form", TAKEN_BACK], ["agent", undefined]]);

    // Agreed at one open house; at another the same day they tick nothing, twice.
    const t = await form();
    await t.send(1, BOTH);
    const second = await t.t.run((ctx) => ctx.db.insert("properties", { organizationId: t.orgA, address: "8 Heron Way", stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, createdAt: 1 } as never));
    const code = await t.owner.mutation(api.openHouseSignIn.makeCode, { propertyId: second as Id<"properties">, openHouseOn: DAY });
    for (const press of [1, 2]) await t.send(press, { code }, "c".repeat(32));
    expect(await t.now()).toMatchObject({ agreed: AGREED, records: [["counts"], ["counts"]], counts: [1, 2] });
  });

  it("someone known: their contact and records are never touched; only the ticks the agent sees follow the latest", async () => {
    const s = await form();
    const id = await s.known({ primaryName: "Ana Ruiz", primaryEmail: ANA.email, primaryPhone: ANA.phone });
    await s.t.run((ctx) => ctx.db.patch(id, { emailAgreedAt: 5, emailAgreedAddress: ANA.email, smsConsent: "granted", smsConsentAt: 5 }));
    const before = (await s.now()).contact;
    const ticks = async () => {
      const { contact, visit, email, sms } = await s.now();
      expect([contact, email, sms]).toEqual([before, [], []]);
      return [visit.emailTicked, visit.smsTicked];
    };
    await s.send(1);
    expect(await ticks()).toEqual([undefined, undefined]);
    await s.send(2, BOTH);
    expect(await ticks()).toEqual([true, true]);
    await s.send(3, { emailTick: true });
    expect(await ticks()).toEqual([true, undefined]);
    await s.send(1, {}, "b".repeat(32));
    expect(await ticks()).toEqual([undefined, undefined]);
    await s.send(2, BOTH, "b".repeat(32));
    expect(await ticks()).toEqual([undefined, undefined]);
  });

  it("an address and a number that asked to stop: taking it back and ticking again lifts nothing and adds nothing", async () => {
    const s = await form();
    await s.t.run(async (ctx) => {
      await writeAddress(ctx, s.orgA, ANA.email, { decision: "stopped", source: "agent" }, { createdAt: 1 });
      await ctx.db.insert("smsStops", { organizationId: s.orgA, phoneKey: "2395550101", stoppedAt: 1, source: "stop_reply" });
    });
    await s.send(1, BOTH);
    const before = await s.now();
    await s.send(2);
    await s.send(3, BOTH);
    const after = await s.now();
    expect([after.contact, after.email, after.sms]).toEqual([before.contact, before.email, before.sms]);
    expect(after.contact).toMatchObject({ unsubscribed: true, smsConsent: "revoked" });
  });

  it("on a full list less still wins and more does not count; both are told the list is full, as anyone is", async () => {
    const s = await form();
    await s.send(1, { emailTick: true });
    await s.t.run(async (ctx) => {
      const { _id, _creationTime, newContact: _n, formKey: _k, formPress: _p, ...visit } = (await ctx.db.query("openHouseVisits").first())!;
      const other = await ctx.db.insert("contacts", { organizationId: s.orgA, primaryName: "Other", createdAt: 1 } as never);
      for (let at = 1; at < SIGN_INS_A_DAY_MAX; at++) await ctx.db.insert("openHouseVisits", { ...visit, contactId: other as Id<"contacts"> });
    });
    const told = await s.send(2, { smsTick: true });
    expect(told).toEqual({ ok: false, message: SIGN_IN_FULL });
    expect((await s.now()).agreed).toEqual(NEITHER);
    expect(JSON.stringify(await s.signIn({ name: "New Person", email: "new@example.test" }))).toBe(JSON.stringify(told));
  });

  it("refused as too often or too busy, less still wins and more does not count; the refusal, and what is counted, are as ever", async () => {
    const s = await form();
    const soon = (press: number, ticks: Record<string, unknown> = {}) => s.signIn({ ...ANA, formKey: KEY, formPress: press, ...ticks });
    for (const press of [1, 2, 3]) expect(await soon(press, BOTH)).toEqual({ ok: true });
    const often = await soon(4, { smsTick: true });
    expect(often).toEqual({ ok: false, message: SIGN_IN_OFTEN });
    expect(await s.now()).toMatchObject({ agreed: [false, "granted"], records: [[TAKEN_BACK], ["counts"]], counts: [1, 1] });
    // More is not added, and an earlier sending that comes in after it changes nothing.
    expect(await soon(5, BOTH)).toEqual(often);
    expect(await soon(4)).toEqual(often);
    expect((await s.now()).agreed).toEqual([false, "granted"]);
    expect(await soon(6)).toEqual(often);
    expect((await s.now()).agreed).toEqual(NEITHER);
    // Once it is let through again, agreeing to more counts as it would have.
    vi.setSystemTime(Date.now() + 11 * 60_000);
    expect(await soon(7, { emailTick: true })).toEqual({ ok: true });
    expect((await s.now()).agreed).toEqual([true, "none"]);

    // The open house's own limit, reached by others: none of those refused above used up a place.
    vi.setSystemTime(Date.now() + 11 * 60_000);
    const others = [];
    for (let at = 0; at < 61; at++) others.push(await s.signIn({ name: `Made Up ${at}`, email: `made${at}@example.test` }));
    expect(others.filter((answer) => answer.ok)).toHaveLength(60);
    const before = await s.rows();
    const busy = await soon(8);
    expect(busy).toEqual({ ok: false, message: SIGN_IN_BUSY });
    expect(JSON.stringify(busy)).toBe(JSON.stringify(others.at(-1)));
    const after = await s.now();
    expect(after.agreed).toEqual(NEITHER);
    // Nothing else is written, and nothing at all for someone who is not on the list.
    const again = await s.rows();
    expect([again.contacts.length, again.visits.length, again.alerts.length, again.activity.length]).toEqual([before.contacts.length, before.visits.length, before.alerts.length, before.activity.length]);
    expect(await s.signIn({ name: "New Person", email: "new@example.test", formKey: "b".repeat(32), formPress: 1 })).toEqual(busy);
    expect(await s.rows()).toEqual(again);
  });

  it("refused sendings are not counted: the sixty places of the open house are still there for others", async () => {
    const s = await form();
    for (let press = 1; press <= 40; press++) await s.signIn({ ...ANA, formKey: KEY, formPress: press });
    const others = [];
    for (let at = 0; at < 58; at++) others.push(await s.signIn({ name: `Made Up ${at}`, email: `made${at}@example.test` }));
    expect(others.filter((answer) => answer.ok)).toHaveLength(57);
    // Nor for the person themselves: ten minutes after the first three they are let through.
    vi.setSystemTime(Date.now() + 11 * 60_000);
    expect(await s.signIn({ ...ANA, formKey: KEY, formPress: 41 })).toEqual({ ok: true });
  });

  it("an agreement older than the visit is never taken back, even on a contact this visit made", async () => {
    const s = await form();
    await s.send(1);
    const { contact, visit } = await s.now();
    const older = visit.createdAt - 1000;
    await s.t.run(async (ctx) => {
      await ctx.db.insert("emailConsentRecords", { organizationId: s.orgA, contactId: contact._id, address: ANA.email, source: "open_house_form", createdAt: older });
      await ctx.db.insert("consentRecords", { organizationId: s.orgA, contactId: contact._id, channel: "sms", action: "granted", source: "open_house", phone: ANA.phone, createdAt: older });
      await ctx.db.patch(contact._id, { emailAgreedAt: older, emailAgreedAddress: ANA.email, smsConsent: "granted", smsConsentAt: older });
    });
    const before = await s.now();
    for (const press of [2, null]) await s.send(press);
    const after = await s.now();
    expect([after.contact, after.email, after.sms]).toEqual([before.contact, before.email, before.sms]);
  });

  it("the same form sent under another name adds nothing to the first one's contact", async () => {
    const s = await form();
    await s.send(1, { phone: "" });
    await s.send(2, { phone: "", name: "Maria Ruiz", emailTick: true });
    const { contacts, visits, emailConsent } = await s.rows();
    expect(contacts.map((contact) => [contact.primaryName, contact.emailAgreedAt])).toEqual([["Ana Ruiz", undefined]]);
    expect(emailConsent).toEqual([]);
    expect(visits.map((visit) => [visit.sheetName, visit.askWho, visit.emailTicked, visit.newContact])).toEqual([
      ["Ana Ruiz", undefined, undefined, true],
      ["Maria Ruiz", true, true, undefined],
    ]);
  });

  it("the visitor is told the very same in every case", async () => {
    const answers = new Set<string>();
    for (const known of [false, true]) {
      for (const [first, then] of [[BOTH, {}], [{}, BOTH], [BOTH, BOTH], [{}, {}]]) {
        for (const [press, key] of [[2, KEY], [1, KEY], [1, "b".repeat(32)], [null, KEY]] as const) {
          const s = await form();
          if (known) await s.known({ primaryName: "Ana Ruiz", primaryEmail: ANA.email });
          answers.add(JSON.stringify(await s.send(1, first)));
          answers.add(JSON.stringify(await s.send(press, then, key)));
        }
      }
    }
    expect([...answers]).toEqual(['{"ok":true}']);
  });

  it("a key or a number the page would never send is no key at all, and neither is ever given out", async () => {
    for (const [formKey, formPress] of [["x".repeat(5000), 1], ["A".repeat(32), 1], [KEY, 0], [KEY, 1.5], [KEY, Infinity], [KEY, 1001], [KEY, undefined], [undefined, 1]]) {
      const s = await form();
      await s.signIn({ ...ANA, formKey, formPress });
      expect((await s.now()).visit).not.toHaveProperty("formKey");
      expect((await s.now()).visit).not.toHaveProperty("formPress");
    }
    const s = await form();
    await s.send(1, BOTH);
    const { contact } = await s.now();
    const shown = [
      await s.owner.query(api.openHouseVisits.list, { propertyId: s.house }),
      await s.owner.query(api.openHouseVisits.forContact, { contactId: contact._id }),
      await s.owner.query(api.consent.forContact, { contactId: contact._id }),
    ];
    expect(JSON.stringify(shown)).toContain("Ana Ruiz");
    expect(JSON.stringify(shown)).not.toMatch(/a{32}|formKey|formPress/);
  });
});

describe("a contact's email or phone under another name", () => {
  async function luis() {
    const s = await setup();
    const ana = await s.known({ primaryName: "Ana Ruiz", primaryEmail: "ana@example.test", primaryPhone: "239-555-0101" });
    await s.t.run((ctx) => ctx.db.patch(ana, { smsConsent: "granted", smsConsentAt: 1 }));
    await s.signIn({ name: "Luis Ruiz", email: "ana@example.test", phone: "239-555-0177", emailTick: true, smsTick: true, timeline: "immediately" });
    const visit = (await s.rows()).visits[0];
    return { ...s, ana, visit };
  }
  const sayWho = (s: Awaited<ReturnType<typeof luis>>, answer: "same" | "new") => s.owner.mutation(api.openHouseVisits.sayWho, { id: s.visit._id, answer });

  it("waits on the list for the agent, with what was typed, and is not on the contact's own page", async () => {
    const s = await luis();
    expect(s.visit).toMatchObject({ contactId: s.ana, sheetName: "Luis Ruiz", sheetEmail: "ana@example.test", sheetPhone: "239-555-0177", askWho: true, emailTicked: true, smsTicked: true });
    const { visitors } = await s.owner.query(api.openHouseVisits.list, { propertyId: s.house });
    // Ana agreed to texts; that is not said of Luis.
    expect(visitors[0]).toMatchObject({ contactId: s.ana, name: "Ana Ruiz", sheetName: "Luis Ruiz", texting: "notAgreed", online: { askWho: true } });
    expect((await s.owner.query(api.openHouseVisits.forContact, { contactId: s.ana })).visits).toEqual([]);
  });

  it("the same person: the visit is theirs and the contact is as it was", async () => {
    const s = await luis();
    const before = await s.t.run((ctx) => ctx.db.get(s.ana));
    expect(await sayWho(s, "same")).toEqual({ contactId: s.ana, name: "Ana Ruiz" });
    const { contacts, visits, emailConsent } = await s.rows();
    expect(contacts).toEqual([before]);
    expect(emailConsent).toEqual([]);
    expect(visits[0]).toMatchObject({ contactId: s.ana, sheetPhone: "239-555-0177" });
    for (const field of ["askWho", "sheetEmail"]) expect(visits[0]).not.toHaveProperty(field);
    expect((await s.owner.query(api.openHouseVisits.forContact, { contactId: s.ana })).visits).toHaveLength(1);
    await expect(sayWho(s, "new")).rejects.toThrow("This visitor was already sorted out.");
  });

  it("someone new: a contact of their own with what they typed, and neither tick counts", async () => {
    const s = await luis();
    const made = await sayWho(s, "new");
    const { contacts, visits, emailConsent, smsConsent } = await s.rows();
    const contact = contacts.find((one) => one._id === made.contactId) as Doc<"contacts">;
    expect(contacts).toHaveLength(2);
    expect(contact).toMatchObject({ primaryName: "Luis Ruiz", primaryEmail: "ana@example.test", primaryPhone: "239-555-0177", source: "openHouse", tags: ["Open House"], notes: "Buying timeline: immediately" });
    expect(contact.emailAgreedAt).toBeUndefined();
    expect(contact.smsConsent).toBeUndefined();
    expect([emailConsent, smsConsent]).toEqual([[], []]);
    expect(visits).toHaveLength(1);
    expect(visits[0]).toMatchObject({ contactId: made.contactId, emailTicked: true });
    expect(visits[0]).not.toHaveProperty("sheetPhone");
  });

  it("someone new whom the agent added from paper meanwhile: no second contact and no second visit", async () => {
    const s = await luis();
    const paper = await s.owner.mutation(api.openHouseVisits.addFromPaper, {
      propertyId: s.house, name: "Luis Ruiz", email: "ana@example.test", phone: "", visitedOn: DAY, choice: { kind: "new" },
    });
    const contactId = (paper as { contactId: Id<"contacts"> }).contactId;
    expect(await sayWho(s, "new")).toEqual({ contactId, name: "Luis Ruiz" });
    const { contacts, visits } = await s.rows();
    expect([contacts.length, visits.length]).toEqual([2, 1]);
  });

  it("the contact themselves can still be added from paper on the same day", async () => {
    const s = await luis();
    expect(
      await s.owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: s.house, name: "Ana Ruiz", email: "ana@example.test", phone: "", visitedOn: DAY }),
    ).toMatchObject({ outcome: "matched", contactId: s.ana });
  });

  it("only someone who may edit, in this workspace, can say", async () => {
    const s = await luis();
    await expect(s.helper.mutation(api.openHouseVisits.sayWho, { id: s.visit._id, answer: "same" })).rejects.toThrow();
    await expect(s.stranger.mutation(api.openHouseVisits.sayWho, { id: s.visit._id, answer: "new" })).rejects.toThrow("This visitor is no longer on the list.");
    expect((await s.rows()).contacts).toHaveLength(1);
  });
});

describe("what the sign-in refuses", () => {
  it("any day but the open house's, writing nothing", async () => {
    const s = await setup();
    for (const now of ["2026-12-11T09:00:00Z", "2026-12-13T12:00:00Z"]) {
      vi.setSystemTime(new Date(now));
      expect(await s.signIn({ name: "Ana Ruiz", email: "ana@example.test" })).toEqual({ ok: false, message: SIGN_IN_CLOSED });
    }
    expect((await s.rows()).contacts).toEqual([]);
  });

  it("a missing name, and neither an email nor a phone", async () => {
    const s = await setup();
    expect(await s.signIn({ name: "Ana Ruiz" })).toEqual({ ok: false, message: SIGN_IN_MESSAGES.neither });
    expect(await s.signIn({ name: " ", email: "ana@example.test" })).toEqual({ ok: false, message: SIGN_IN_MESSAGES.name });
  });

  it("a link that leads nowhere: no such code, one without a house, a canceled workspace, an archived or deleted house", async () => {
    const s = await setup();
    const gone = { ok: false, message: OPEN_HOUSE_UNAVAILABLE_MESSAGE };
    const store = (code: string) => s.t.mutation(internal.openHouseSignIn.store, { code, name: "Ana Ruiz", email: "ana@example.test", phone: "" });
    await s.t.run((ctx) => ctx.db.insert("qrCodes", { organizationId: s.orgA, code: "old", type: "openHouse", destinationUrl: "", scanCount: 0, createdAt: 1 }));
    for (const code of ["nothing", "old"]) {
      expect(await store(code)).toEqual(gone);
      expect(await s.t.query(api.openHouseSignIn.page, { code })).toBeNull();
    }
    const set = async (change: () => Promise<unknown>) => {
      await change();
      expect(await store(s.code)).toEqual(gone);
      expect(await s.t.query(api.openHouseSignIn.page, { code: s.code })).toBeNull();
      expect(await s.t.query(internal.openHouseSignIn.workspaceOf, { code: s.code })).toBeNull();
    };
    await set(() => s.t.run((ctx) => ctx.db.patch(s.orgA, { status: "canceled" })));
    await s.t.run((ctx) => ctx.db.patch(s.orgA, { status: "active" }));
    await set(() => s.t.run((ctx) => ctx.db.patch(s.house, { archivedAt: 5 })));
    await s.t.run((ctx) => ctx.db.patch(s.house, { archivedAt: undefined }));
    expect(await s.t.query(internal.openHouseSignIn.workspaceOf, { code: s.code })).toBe(s.orgA);
    await set(() => s.owner.mutation(api.propertyRemove.remove, { id: s.house }));
    expect((await s.rows()).contacts).toEqual([]);
    expect(await s.t.run(async (ctx) => (await ctx.db.query("qrCodes").collect()).map((row) => row.code))).toEqual(["old"]);
  });

  /** `count` visits already on the list, all Ana's. */
  async function listed(s: Awaited<ReturnType<typeof setup>>, rows: Array<{ count: number; visitedOn: string; online?: boolean }>) {
    const ana = await s.known({ primaryName: "Ana Ruiz", primaryEmail: "ana@example.test" });
    await s.t.run(async (ctx) => {
      for (const { count, visitedOn, online } of rows) {
        for (let at = 0; at < count; at++) {
          await ctx.db.insert("openHouseVisits", {
            organizationId: s.orgA, propertyId: s.house, contactId: ana, visitedOn, sheetName: "Ana Ruiz", enteredBy: "x", createdAt: at, ...(online ? { source: "online" as const } : {}),
          });
        }
      }
    });
  }
  it.each([
    ["the property's list is at its limit", [{ count: OPEN_HOUSE_VISITS_MAX, visitedOn: "2026-11-01" }]],
    ["the day has had its most", [{ count: SIGN_INS_A_DAY_MAX, visitedOn: DAY, online: true }]],
    ["the property's open houses have had their most", [{ count: SIGN_INS_A_HOUSE_MAX, visitedOn: "2026-11-01", online: true }]],
  ])("full: %s; said to everyone alike, someone on the list too", async (_, rows) => {
    const s = await setup();
    await listed(s, rows);
    const full = { ok: false, message: SIGN_IN_FULL };
    expect(await s.signIn({ name: "New Person", email: "new@example.test" })).toEqual(full);
    expect(await s.signIn({ name: "Ana Ruiz", email: "ana@example.test" })).toEqual(full);
    expect((await s.rows()).contacts).toHaveLength(1);
  });

  it("online sign-ins at their most leave half the list for the paper sheet", async () => {
    const s = await setup();
    await listed(s, [{ count: SIGN_INS_A_HOUSE_MAX, visitedOn: "2026-11-01", online: true }]);
    expect(SIGN_INS_A_HOUSE_MAX).toBeLessThanOrEqual(OPEN_HOUSE_VISITS_MAX / 2);
    expect(
      await s.owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: s.house, name: "On Paper", email: "paper@example.test", phone: "", visitedOn: DAY }),
    ).toMatchObject({ outcome: "new" });
  });

  it("the same email or phone too many times in ten minutes", async () => {
    const s = await setup();
    for (const name of ["One", "Two", "Three"]) await s.signIn({ name, phone: "(239) 555-0101" });
    expect(await s.signIn({ name: "Four", phone: "239.555.0101" })).toEqual({ ok: false, message: SIGN_IN_OFTEN });
    expect(await s.signIn({ name: "Four", phone: "239-555-0102" })).toEqual({ ok: true });
    // A new email beside the phone, or a new phone beside the email, does not begin it again.
    expect(await s.signIn({ name: "Five", email: "five@example.test", phone: "2395550101" })).toEqual({ ok: false, message: SIGN_IN_OFTEN });
    // Refused for the phone: the email was not counted.
    for (const at of [1, 2, 3]) expect(await s.signIn({ name: `Five ${at}`, email: "five@example.test", phone: `239-555-020${at}` })).toEqual({ ok: true });
    expect(await s.signIn({ name: "Five", email: "five@example.test", phone: "239-555-0209" })).toEqual({ ok: false, message: SIGN_IN_OFTEN });
  });

  it("one email sent again and again does not close the open house to anyone else", async () => {
    const s = await setup();
    const answers = [];
    for (let at = 0; at < 70; at++) answers.push(await s.signIn({ name: `Again ${at}`, email: "again@example.test" }));
    expect(answers.filter((answer) => answer.ok)).toHaveLength(3);
    expect(answers.at(-1)).toEqual({ ok: false, message: SIGN_IN_OFTEN });
    expect(await s.signIn({ name: "Honest Visitor", email: "honest@example.test" })).toEqual({ ok: true });
  });

  it("a flood at one open house: held to so many in ten minutes, the agent told once, and no other form or open house closed by it", async () => {
    const s = await setup();
    const contactForm = (email: string) => s.t.mutation(internal.portalData.storeContactForm, { organizationId: s.orgA, name: "Web", email, message: "Hello" });
    const answers = [];
    for (let at = 0; at < 70; at++) answers.push(await s.signIn({ name: `Made Up ${at}`, email: `made${at}@example.test` }));
    expect(answers.filter((answer) => answer.ok)).toHaveLength(60);
    expect(answers.at(-1)).toEqual({ ok: false, message: SIGN_IN_BUSY });
    expect((await s.rows()).alerts.map((alert) => alert.message)).toEqual([
      "Visitors are signing in at your open house at 7 Egret Court. The list is on the property's Open house page.",
      "50 people have signed in online for your open house at 7 Egret Court on Saturday, December 12, 2026. If that is more than came, some may not be real: check the list on the property's Open house page.",
    ]);
    expect(await contactForm("web@example.test")).toBeTruthy();
    // The email signed in with is not used up on the contact form either.
    for (let at = 0; at < 3; at++) expect(await contactForm("made1@example.test")).toBeTruthy();
    const code = await s.owner.mutation(api.openHouseSignIn.makeCode, { propertyId: s.house, openHouseOn: "2026-12-13" });
    expect(await s.t.mutation(internal.openHouseSignIn.store, { code, name: "Tomorrow", email: "tomorrow@example.test", phone: "" })).toEqual({ ok: true });
  });

  it("a house that has closed; one under contract or not listed yet still takes them", async () => {
    const s = await setup();
    const stage = (value: Doc<"properties">["stage"]) => s.t.run((ctx) => ctx.db.patch(s.house, { stage: value }));
    for (const open of ["marketing", "under_contract"] as const) {
      await stage(open);
      expect(await s.signIn({ name: open, email: `${open}@example.test` })).toEqual({ ok: true });
      expect(await s.owner.mutation(api.openHouseSignIn.makeCode, { propertyId: s.house, openHouseOn: DAY })).toBe(s.code);
    }
    await stage("closed");
    expect(await s.signIn({ name: "Late", email: "late@example.test" })).toEqual({ ok: false, message: OPEN_HOUSE_UNAVAILABLE_MESSAGE });
    expect(await s.t.query(api.openHouseSignIn.page, { code: s.code })).toBeNull();
    // Not even the code it has: that sign would lead nowhere.
    for (const openHouseOn of [DAY, "2026-12-19"]) {
      await expect(s.owner.mutation(api.openHouseSignIn.makeCode, { propertyId: s.house, openHouseOn })).rejects.toThrow("This property is closed, so it cannot have an open house.");
    }
  });
});

it("its code cannot be deleted as a QR code: the sign may be printed. Another code still can", async () => {
  const s = await setup();
  const codes = () => s.t.run((ctx) => ctx.db.query("qrCodes").collect());
  const [sign] = await codes();
  await expect(s.owner.mutation(api.qrcodes.remove, { id: sign._id })).rejects.toThrow("This code is on an open house's sign, so it cannot be deleted.");
  // To another workspace it is simply not there.
  await expect(s.stranger.mutation(api.qrcodes.remove, { id: sign._id })).rejects.toThrow("QR code not found");
  expect(await s.owner.mutation(api.openHouseSignIn.makeCode, { propertyId: s.house, openHouseOn: DAY })).toBe(s.code);
  const id = await s.owner.mutation(api.qrcodes.create, { type: "contact", destinationUrl: "https://a.test" });
  await s.owner.mutation(api.qrcodes.remove, { id });
  expect((await codes()).map((code) => code.code)).toEqual([s.code]);
});

describe("what the agent sees of it", () => {
  it("one notification for the open house's day, naming no visitor", async () => {
    const s = await setup();
    for (const name of ["One", "Two", "Three"]) await s.signIn({ name, email: `${name}@example.test` });
    const { alerts } = await s.rows();
    expect(alerts.map((alert) => [alert.message, alert.contactId])).toEqual([
      ["Visitors are signing in at your open house at 7 Egret Court. The list is on the property's Open house page.", undefined],
    ]);
  });

  it("neither notification comes again once visitors are taken off the list", async () => {
    const s = await setup();
    const clear = () => s.t.run(async (ctx) => {
      for (const visit of await ctx.db.query("openHouseVisits").collect()) await ctx.db.delete(visit._id);
    });
    const many = async (from: number, count: number) => {
      for (let at = from; at < from + count; at++) {
        if (at % 50 === 0) vi.setSystemTime(Date.now() + 11 * 60_000); // within the 60 of ten minutes
        expect(await s.signIn({ name: `Visitor ${at}`, email: `v${at}@example.test` })).toEqual({ ok: true });
      }
    };
    await many(1, 1);
    await clear();
    await many(2, 49);
    expect((await s.rows()).alerts).toHaveLength(2);
    await clear();
    await many(51, 55);
    expect((await s.rows()).alerts).toHaveLength(2);
    // The next open house has its own.
    const code = await s.owner.mutation(api.openHouseSignIn.makeCode, { propertyId: s.house, openHouseOn: "2026-12-13" });
    await s.t.mutation(internal.openHouseSignIn.store, { code, name: "Tomorrow", email: "tomorrow@example.test", phone: "" });
    expect((await s.rows()).alerts).toHaveLength(3);
  });

  it("the first sign-in on the day ticks First open house held once; one the evening before does not, and does not stop it", async () => {
    const s = await setup("2026-12-11T23:00:00Z");
    const steps = async () => (await s.t.run((ctx) => ctx.db.get(s.house)))?.completedSteps ?? [];
    await s.signIn({ name: "Testing It", email: "me@example.test" });
    expect(await steps()).toEqual([]);
    vi.setSystemTime(new Date(DURING));
    await s.signIn({ name: "One", email: "one@example.test" });
    expect(await steps()).toEqual([OPEN_HOUSE_HELD_STEP]);
    await s.t.run((ctx) => ctx.db.patch(s.house, { completedSteps: [] }));
    await s.signIn({ name: "Two", email: "two@example.test" });
    expect(await steps()).toEqual([]);
  });

  it("is counted on Today with the visitors typed in from paper", async () => {
    const s = await setup();
    await s.signIn({ name: "One", email: "one@example.test" });
    await s.owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: s.house, name: "Two", email: "two@example.test", phone: "", visitedOn: DAY });
    expect((await s.owner.query(api.today.followUps, { today: DAY })).rows).toMatchObject([{ kind: "openHouse", propertyId: s.house, people: 2 }]);
  });
});

describe("the page and its code", () => {
  it("shows the house, the day, the agent and the words to agree to, and no ids", async () => {
    const s = await setup();
    const page = await s.t.query(api.openHouseSignIn.page, { code: s.code });
    expect(page).toEqual({
      address: "7 Egret Court", openHouseOn: DAY, day: "Saturday, December 12, 2026", agentName: "Rosa Delgado", company: "Gulf Homes",
      emailWording: "I agree to receive follow-up marketing emails from this agent.",
      textingWording: expect.stringContaining("I agree to receive text messages from Gulf Homes"),
    });
  });

  it("names nobody who left the team, nor by the email they sign in with", async () => {
    const s = await setup();
    const me = await s.t.run(async (ctx) => (await ctx.db.query("users").collect()).find((user) => user.clerkUserId === "user_a")!._id);
    await s.t.run((ctx) => ctx.db.patch(me, { name: "sign-in@example.test" }));
    expect((await s.t.query(api.openHouseSignIn.page, { code: s.code }))?.agentName).toBeNull();
    await s.t.run((ctx) => ctx.db.delete(me));
    expect((await s.t.query(api.openHouseSignIn.page, { code: s.code }))?.agentName).toBeNull();
  });

  it("one code for a house and day, kept when asked for again; another day has its own", async () => {
    const s = await setup();
    const make = (openHouseOn: string) => s.owner.mutation(api.openHouseSignIn.makeCode, { propertyId: s.house, openHouseOn });
    expect(await make(DAY)).toBe(s.code);
    expect(await make("2026-12-19")).not.toBe(s.code);
    expect(await s.helper.query(api.openHouseSignIn.codeFor, { propertyId: s.house, openHouseOn: DAY })).toBe(s.code);
    expect(await s.helper.query(api.openHouseSignIn.codeFor, { propertyId: s.house, openHouseOn: "2026-12-20" })).toBeNull();
    await expect(make("2026-12-10")).rejects.toThrow("That open house day has passed.");
    await expect(make("2028-01-01")).rejects.toThrow("Pick a day within the next year.");
    await expect(make("2026-12-32")).rejects.toThrow("Pick the date of the open house.");
    await s.t.run((ctx) => ctx.db.patch(s.house, { archivedAt: 5 }));
    await expect(make("2026-12-21")).rejects.toThrow("This property is archived.");
  });

  it("is made by someone who may edit, for this workspace's own house", async () => {
    const s = await setup();
    await expect(s.helper.mutation(api.openHouseSignIn.makeCode, { propertyId: s.house, openHouseOn: "2026-12-19" })).rejects.toThrow();
    await expect(s.owner.mutation(api.openHouseSignIn.makeCode, { propertyId: s.other, openHouseOn: DAY })).rejects.toThrow("Property not found");
    await expect(s.stranger.query(api.openHouseSignIn.codeFor, { propertyId: s.house, openHouseOn: DAY })).rejects.toThrow("Property not found");
  });

  it("is not among the QR codes, and scanned as one leads nowhere and notifies nobody", async () => {
    const s = await setup();
    expect(await s.owner.query(api.qrcodes.list, {})).toEqual([]);
    expect(await s.t.mutation(internal.qrcodes.getByCode, { code: s.code })).toBeNull();
    expect((await s.rows()).alerts).toEqual([]);
  });
});
