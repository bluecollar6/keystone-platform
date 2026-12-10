import { describe, it, expect, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";
import { TICKED_AFTER_STOP, TICKED_STOPPED_NUMBER } from "../lib/smsConsent";
import { smsConsentDisclosure, isStopMessage } from "../../src/lib/sms-consent";

async function twoOrgs() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", name: "Palm Realty" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b", name: "Gulf Homes" });
  return {
    t,
    orgA,
    orgB,
    asA: t.withIdentity(makeIdentity("org_a")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

type T = ReturnType<typeof createTestConvex>;
const contactByEmail = (t: T, email: string) =>
  t.run(async (ctx) => (await ctx.db.query("contacts").collect()).find((c) => c.primaryEmail === email) ?? null);
const recordsFor = (t: T, contactId: Id<"contacts">) =>
  t.run((ctx) => ctx.db.query("consentRecords").withIndex("by_contactId", (q) => q.eq("contactId", contactId)).collect());

describe("texting consent from public forms", () => {
  it("records consent with the exact words shown when the box is ticked", async () => {
    const { t, orgA } = await twoOrgs();
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "Maria Lopez", email: "maria@example.test", phone: "(239) 555-0101",
      smsConsent: true, pageUrl: "https://a.realplatform.com/portal/contact", userAgent: "TestBrowser/1.0",
    });
    const contact = await contactByEmail(t, "maria@example.test");
    expect(contact?.smsConsent).toBe("granted");
    expect(contact?.smsConsentAt).toBeTypeOf("number");

    const records = await recordsFor(t, contact!._id);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      organizationId: orgA,
      channel: "sms",
      action: "granted",
      source: "contact_form",
      phone: "(239) 555-0101",
      disclosure: smsConsentDisclosure("Palm Realty"),
      pageUrl: "https://a.realplatform.com/portal/contact",
      userAgent: "TestBrowser/1.0",
    });
    expect(records[0].disclosure).toContain("Palm Realty");
    expect(records[0].disclosureVersion).toBeTruthy();
  });

  it("records nothing when the box is not ticked, or when no phone number was given", async () => {
    const { t, orgA } = await twoOrgs();
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "No Tick", email: "notick@example.test", phone: "239-555-0102",
    });
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "No Phone", email: "nophone@example.test", smsConsent: true,
    });
    for (const email of ["notick@example.test", "nophone@example.test"]) {
      const contact = await contactByEmail(t, email);
      expect(contact?.smsConsent).toBeUndefined();
      expect(await recordsFor(t, contact!._id)).toHaveLength(0);
    }
  });

  it("does not mark an existing contact textable when the number given is not the one on file", async () => {
    const { t, orgA } = await twoOrgs();
    const contactId = await createTestContact(t, orgA, { primaryEmail: "sam@example.test", primaryPhone: "239-555-0111" });
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "Sam", email: "sam@example.test", phone: "239-555-0999", smsConsent: true,
    });
    const contact = await t.run((ctx) => ctx.db.get(contactId));
    expect(contact?.smsConsent).toBeUndefined();
    expect(contact?.primaryPhone).toBe("239-555-0111");
    // The record is still kept, tied to the number the person typed.
    const records = await recordsFor(t, contactId);
    expect(records).toHaveLength(1);
    expect(records[0].phone).toBe("239-555-0999");
  });

  it("marks an existing contact textable when the number matches, and fills it in when none was on file", async () => {
    const { t, orgA } = await twoOrgs();
    const matching = await createTestContact(t, orgA, { primaryEmail: "match@example.test", primaryPhone: "+1 (239) 555-0120" });
    const empty = await createTestContact(t, orgA, { primaryEmail: "empty@example.test" });
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "Match", email: "match@example.test", phone: "239.555.0120", smsConsent: true,
    });
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "Empty", email: "empty@example.test", phone: "239-555-0121", smsConsent: true,
    });
    expect((await t.run((ctx) => ctx.db.get(matching)))?.smsConsent).toBe("granted");
    const filled = await t.run((ctx) => ctx.db.get(empty));
    expect(filled?.smsConsent).toBe("granted");
    expect(filled?.primaryPhone).toBe("239-555-0121");
  });

  it("records consent from the open house sign-in, separately from email marketing consent", async () => {
    const { t, orgA } = await twoOrgs();
    await t.mutation(internal.openHouse.storeRegistration, {
      organizationId: orgA, name: "Olive Guest", email: "olive@example.test", phone: "239-555-0130",
      marketingConsent: true,
    });
    await t.mutation(internal.openHouse.storeRegistration, {
      organizationId: orgA, name: "Ted Guest", email: "ted@example.test", phone: "239-555-0131",
      smsConsent: true,
    });
    const olive = await contactByEmail(t, "olive@example.test");
    const ted = await contactByEmail(t, "ted@example.test");
    expect(olive?.smsConsent).toBeUndefined();
    expect(ted?.smsConsent).toBe("granted");
    const records = await recordsFor(t, ted!._id);
    expect(records).toHaveLength(1);
    expect(records[0].source).toBe("open_house");
  });
});

describe("a public form never undoes a stop", () => {
  const forms = {
    contact_form: (t: T, organizationId: Id<"organizations">, email: string, phone: string) =>
      t.mutation(internal.portalData.storeContactForm, { organizationId, name: "Pat", email, phone, smsConsent: true }),
    open_house: (t: T, organizationId: Id<"organizations">, email: string, phone: string) =>
      t.mutation(internal.openHouse.storeRegistration, { organizationId, name: "Pat", email, phone, smsConsent: true }),
  };
  for (const source of ["contact_form", "open_house"] as const) {
    it(`${source}: someone who stopped texts stays stopped, since the same day, and the tick is kept saying so`, async () => {
      const { t, orgA, asA } = await twoOrgs();
      await t.run((ctx) => ctx.db.patch(orgA, { twilio10dlcStatus: "approved" }));
      const same =await createTestContact(t, orgA, { primaryEmail: "same@example.test", primaryPhone: "239-555-0180" });
      const none = await createTestContact(t, orgA, { primaryEmail: "none@example.test" });
      const other = await createTestContact(t, orgA, { primaryEmail: "other@example.test", primaryPhone: "239-555-0181" });
      for (const contactId of [same, none, other]) await asA.mutation(api.consent.stopTexting, { contactId });
      const since = async (id: Id<"contacts">) => (await t.run((ctx) => ctx.db.get(id)))?.smsConsentAt;
      const before = [await since(same), await since(none), await since(other)];
      await forms[source](t, orgA, "same@example.test", "(239) 555-0180");
      await forms[source](t, orgA, "none@example.test", "239-555-0182");
      await forms[source](t, orgA, "other@example.test", "239-555-0183");
      const notes = [TICKED_STOPPED_NUMBER, TICKED_AFTER_STOP, TICKED_AFTER_STOP];
      for (const [at, id] of [same, none, other].entries()) {
        const seen = await asA.query(api.consent.forContact, { contactId: id });
        expect(seen).toMatchObject({ status: "revoked", since: before[at], blockedReason: "This contact asked not to be texted." });
        expect(seen?.records.map((record) => record.action)).toEqual(["granted", "revoked"]);
        expect(seen?.records[0]).toMatchObject({ source, detail: notes[at] });
      }
      // A phone where there was none is still saved, as it always was; one on file is never replaced.
      const phones = await t.run(async (ctx) => [(await ctx.db.get(none))?.primaryPhone, (await ctx.db.get(other))?.primaryPhone]);
      expect(phones).toEqual(["239-555-0182", "239-555-0181"]);
      await expect(asA.action(api.smsActions.sendSMS, { contactId: same, to: "239-555-0180", body: "Hello" })).rejects.toThrow("asked not to be texted");
    });

    it(`${source}: STOP, then a tick for that number under a new email: the contact is made as ever, and never marked as agreed`, async () => {
      const { t, orgA, orgB, asA } = await twoOrgs();
      await t.run(async (ctx) => {
        await ctx.db.patch(orgA, { twilioPhoneNumber: "+12395550001", twilio10dlcStatus: "approved" });
      });
      // Nobody in the workspace has the number when the STOP comes.
      await t.mutation(internal.sms.handleInboundSMS, { from: "+12395550177", to: "+12395550001", body: "STOP", twilioSid: "SM1" });
      const stoppedAt = await t.run(async (ctx) => (await ctx.db.query("smsStops").first())!.stoppedAt);

      const answers = [
        await forms[source](t, orgA, "new@example.test", "239-555-0177"),
        await forms[source](t, orgA, "ext@example.test", "1 (239) 555-0177 ext 12"),
        await forms[source](t, orgA, "fine@example.test", "239-555-0178"),
      ];
      // The visitor's answer is the same kind of answer either way.
      expect(new Set(answers.map((answer) => typeof answer)).size).toBe(1);
      for (const email of ["new@example.test", "ext@example.test"]) {
        const made = await contactByEmail(t, email);
        const seen = await asA.query(api.consent.forContact, { contactId: made!._id });
        expect(seen).toMatchObject({
          status: "revoked", since: stoppedAt, blockedReason: "This number asked to stop texts.",
          stopped: { numbers: [made!.primaryPhone], since: stoppedAt, all: true, own: false },
        });
        expect(seen?.records).toHaveLength(1);
        expect(seen?.records[0].detail).toBe(TICKED_STOPPED_NUMBER);
        await expect(asA.action(api.smsActions.sendSMS, { contactId: made!._id, to: made!.primaryPhone!, body: "Hello" })).rejects.toThrow("This number asked to stop texts.");
      }
      expect((await contactByEmail(t, "fine@example.test"))?.smsConsent).toBe("granted");
      // Another workspace's contacts are not this one's: the same number agrees there.
      await forms[source](t, orgB, "theirs@example.test", "239-555-0177");
      expect((await contactByEmail(t, "theirs@example.test"))?.smsConsent).toBe("granted");
    });

    it(`${source}: a tick, then STOP, then a tick under another email: both contacts end stopped`, async () => {
      const { t, orgA } = await twoOrgs();
      await t.run((ctx) => ctx.db.patch(orgA, { twilioPhoneNumber: "+12395550001" }));
      await forms[source](t, orgA, "first@example.test", "239-555-0176");
      expect((await contactByEmail(t, "first@example.test"))?.smsConsent).toBe("granted");
      await t.mutation(internal.sms.handleInboundSMS, { from: "+12395550176", to: "+12395550001", body: "STOP", twilioSid: "SM1" });
      await forms[source](t, orgA, "second@example.test", "239-555-0176");
      await forms[source](t, orgA, "first@example.test", "239-555-0176");
      for (const email of ["first@example.test", "second@example.test"]) expect((await contactByEmail(t, email))?.smsConsent).toBe("revoked");
    });

    it(`${source}: for someone who never stopped, nothing is different and the record has no note`, async () => {
      const { t, orgA } = await twoOrgs();
      const known = await createTestContact(t, orgA, { primaryEmail: "known@example.test", primaryPhone: "239-555-0190" });
      await forms[source](t, orgA, "known@example.test", "239-555-0190");
      await forms[source](t, orgA, "new@example.test", "239-555-0191");
      for (const email of ["known@example.test", "new@example.test"]) {
        const contact = await contactByEmail(t, email);
        expect(contact?.smsConsent).toBe("granted");
        const records = await recordsFor(t, contact!._id);
        expect(records).toHaveLength(1);
        expect(records[0].detail).toBeUndefined();
        expect(records[0].createdAt).toBe(contact?.smsConsentAt);
      }
      expect((await contactByEmail(t, "known@example.test"))?._id).toBe(known);
    });
  }
});

describe("a stop belongs to the number", () => {
  const tick = (t: T, organizationId: Id<"organizations">, email: string, phone: string) =>
    t.mutation(internal.portalData.storeContactForm, { organizationId, name: "Pat", email, phone, smsConsent: true });

  it("the agent's Stop texts stops both numbers of a couple, wherever else they turn up", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const couple = await createTestContact(t, orgA, { primaryEmail: "couple@example.test", primaryPhone: "239-555-0161" });
    await t.run((ctx) => ctx.db.patch(couple, { spousePhone: "239-555-0162", smsConsent: "granted" }));
    // Someone else in the workspace with one of the numbers, who had agreed.
    await tick(t, orgA, "twin@example.test", "239-555-0162");
    await asA.mutation(api.consent.stopTexting, { contactId: couple });
    expect((await asA.query(api.consent.forContact, { contactId: couple }))?.stopped).toMatchObject({
      numbers: ["239-555-0161", "239-555-0162"], all: true, own: true,
    });
    const twin = await contactByEmail(t, "twin@example.test");
    expect((await asA.query(api.consent.forContact, { contactId: twin!._id }))?.blockedReason).toBe("This number asked to stop texts.");
    await expect(asA.action(api.smsActions.sendSMS, { contactId: twin!._id, to: "239-555-0162", body: "Hello" })).rejects.toThrow("This number asked to stop texts.");
  });

  it("a deleted contact's STOP holds when they are restored", async () => {
    const { t, orgA, asA } = await twoOrgs();
    await t.run((ctx) => ctx.db.patch(orgA, { twilioPhoneNumber: "+12395550001" }));
    await tick(t, orgA, "gone@example.test", "239-555-0163");
    const gone = (await contactByEmail(t, "gone@example.test"))!._id;
    await t.run((ctx) => ctx.db.patch(gone, { deletedAt: 1 }));
    await t.mutation(internal.sms.handleInboundSMS, { from: "+12395550163", to: "+12395550001", body: "STOP", twilioSid: "SM1" });
    await t.run((ctx) => ctx.db.patch(gone, { deletedAt: undefined }));
    expect((await asA.query(api.consent.forContact, { contactId: gone }))?.blockedReason).toBe("This number asked to stop texts.");
    await expect(asA.action(api.smsActions.sendSMS, { contactId: gone, to: "239-555-0163", body: "Hello" })).rejects.toThrow("This number asked to stop texts.");
  });

  it("a stop from before numbers were kept is found on the stopped contact; a couple's other number is not stopped by it", async () => {
    const { t, orgA } = await twoOrgs();
    const couple = await createTestContact(t, orgA, { primaryEmail: "couple@example.test" });
    await t.run(async (ctx) => {
      const phones = { primaryPhone: "239-555-0164", spousePhone: "239-555-0165" };
      await ctx.db.patch(couple, { ...phones, phoneKey: "2395550164", spousePhoneKey: "2395550165", smsConsent: "revoked", smsConsentAt: 5 });
      await ctx.db.insert("consentRecords", {
        organizationId: orgA, contactId: couple, channel: "sms", action: "revoked", source: "stop_reply", phone: "+12395550165", createdAt: 5,
      });
    });
    await tick(t, orgA, "hers@example.test", "239-555-0165");
    await tick(t, orgA, "his@example.test", "239-555-0164");
    expect(await contactByEmail(t, "hers@example.test")).toMatchObject({ smsConsent: "revoked", smsConsentAt: 5 });
    expect((await contactByEmail(t, "his@example.test"))?.smsConsent).toBe("granted");
  });

  it("the backfill keeps every older stop by its number, deleted contacts too, once, since the first; running it again changes nothing", async () => {
    const { t, orgA, orgB } = await twoOrgs();
    const made = (organizationId: Id<"organizations">, name: string, fields: Record<string, unknown>) =>
      createTestContact(t, organizationId, { primaryName: name }).then(async (id) => {
        await t.run((ctx) => ctx.db.patch(id, fields));
        return id;
      });
    const couple = { primaryPhone: "239-555-0101", spousePhone: "239-555-0102 x7", smsConsent: "revoked" };
    const gone = await made(orgA, "Gone", { ...couple, deletedAt: 1 });
    const texted = await made(orgA, "Texted", { primaryPhone: "239-555-0103", spousePhone: "239-555-0104", smsConsent: "granted" });
    const theirs = await made(orgB, "Theirs", { primaryPhone: "239-555-0105", smsConsent: "granted" });
    await t.run(async (ctx) => {
      const add = (organizationId: Id<"organizations">, contactId: Id<"contacts">, fields: { action: "granted" | "revoked"; source: "contact_form" | "stop_reply" | "agent_removed"; phone?: string; createdAt: number }) =>
        ctx.db.insert("consentRecords", { organizationId, contactId, channel: "sms", ...fields });
      await add(orgA, gone, { action: "revoked", source: "agent_removed", createdAt: 10 });
      await add(orgA, texted, { action: "revoked", source: "stop_reply", phone: "+12395550103", createdAt: 30 });
      await add(orgA, texted, { action: "revoked", source: "stop_reply", phone: "+12395550103", createdAt: 20 });
      // Ticked again under the old code: the tick does not undo the stop.
      await add(orgA, texted, { action: "granted", source: "contact_form", phone: "239-555-0103", createdAt: 40 });
      await add(orgB, theirs, { action: "granted", source: "contact_form", phone: "239-555-0105", createdAt: 5 });
      // More than one page of them.
      for (let at = 0; at < 120; at++) await add(orgB, theirs, { action: "granted", source: "contact_form", phone: "239-555-0105", createdAt: at });
      // This one was kept since, with a later date.
      await ctx.db.insert("smsStops", { organizationId: orgA, phoneKey: "2395550101", stoppedAt: 99, source: "stop_reply" });
    });
    const run = async () => {
      vi.useFakeTimers();
      try {
        await t.mutation(internal.consent.backfillNumberStops, { cursor: null });
        await t.finishAllScheduledFunctions(vi.runAllTimers);
      } finally {
        vi.useRealTimers();
      }
      const rows = await t.run((ctx) => ctx.db.query("smsStops").collect());
      return rows.map((row) => [row.organizationId === orgA, row.phoneKey, row.stoppedAt, row.source]).sort();
    };
    const kept = [
      [true, "2395550101", 10, "agent_removed"],
      [true, "2395550102", 10, "agent_removed"],
      [true, "2395550103", 20, "stop_reply"],
    ];
    expect(await run()).toEqual(kept);
    expect(await run()).toEqual(kept);
  });
});

describe("texting consent: what the agent sees and can do", () => {
  it("shows status, the reason texts are blocked, and the history", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const none = await createTestContact(t, orgA, { primaryEmail: "none@example.test", primaryPhone: "239-555-0140" });
    const before = await asA.query(api.consent.forContact, { contactId: none });
    expect(before).toMatchObject({ status: "none", records: [] });
    expect(before?.blockedReason).toContain("has not agreed");

    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "None", email: "none@example.test", phone: "239-555-0140", smsConsent: true,
    });
    const after = await asA.query(api.consent.forContact, { contactId: none });
    expect(after?.status).toBe("granted");
    expect(after?.records).toHaveLength(1);
    // Consent is there, but the carrier registration is not approved yet.
    expect(after?.blockedReason).toBe("Texting is not available yet.");

    await t.run((ctx) => ctx.db.patch(orgA, { twilio10dlcStatus: "approved" }));
    expect((await asA.query(api.consent.forContact, { contactId: none }))?.blockedReason).toBeNull();
  });

  it("never shows or changes another organization's consent", async () => {
    const { t, orgA, asB } = await twoOrgs();
    const contactId = await createTestContact(t, orgA, { primaryEmail: "a-only@example.test", primaryPhone: "239-555-0150" });
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "A Only", email: "a-only@example.test", phone: "239-555-0150", smsConsent: true,
    });
    expect(await asB.query(api.consent.forContact, { contactId })).toBeNull();
    await expect(asB.mutation(api.consent.stopTexting, { contactId })).rejects.toThrow("Contact not found");
    expect((await t.run((ctx) => ctx.db.get(contactId)))?.smsConsent).toBe("granted");
  });

  it("lets the agent stop texts for a contact, and keeps a record of it", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const contactId = await createTestContact(t, orgA, { primaryEmail: "stop@example.test", primaryPhone: "239-555-0160" });
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "Stop", email: "stop@example.test", phone: "239-555-0160", smsConsent: true,
    });
    await asA.mutation(api.consent.stopTexting, { contactId, reason: "Asked by phone" });
    const result = await asA.query(api.consent.forContact, { contactId });
    expect(result?.status).toBe("revoked");
    expect(result?.blockedReason).toContain("asked not to be texted");
    expect(result?.records.map((record) => record.action)).toEqual(["revoked", "granted"]);
    expect(result?.records[0]).toMatchObject({ source: "agent_removed", detail: "Asked by phone" });
  });

  it("requires sign-in", async () => {
    const { t, orgA } = await twoOrgs();
    const contactId = await createTestContact(t, orgA);
    await expect(t.query(api.consent.forContact, { contactId })).rejects.toThrow("Not authenticated");
    await expect(t.mutation(api.consent.stopTexting, { contactId })).rejects.toThrow("Not authenticated");
  });
});

describe("sending a text", () => {
  it("is refused without recorded consent, and without an approved registration", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const contactId = await createTestContact(t, orgA, { primaryEmail: "send@example.test", primaryPhone: "239-555-0170" });
    const send = () => asA.action(api.smsActions.sendSMS, { contactId, to: "239-555-0170", body: "Hello" });

    await expect(send()).rejects.toThrow("has not agreed to receive texts");

    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "Send", email: "send@example.test", phone: "239-555-0170", smsConsent: true,
    });
    await expect(send()).rejects.toThrow("Texting is not available yet.");

    await t.run((ctx) => ctx.db.patch(orgA, { twilio10dlcStatus: "approved" }));
    await asA.mutation(api.consent.stopTexting, { contactId });
    await expect(send()).rejects.toThrow("asked not to be texted");
  });
});

describe("STOP replies", () => {
  it("recognises the opt-out words and ignores ordinary messages", () => {
    for (const body of ["STOP", " stop ", "Stop.", "StopAll", "UNSUBSCRIBE", "cancel", "END", "quit", "Revoke", "opt out", "OPTOUT"]) {
      expect(isStopMessage(body), body).toBe(true);
    }
    for (const body of ["Please stop by at 3", "Thanks!", "end of the street", ""]) {
      expect(isStopMessage(body), body).toBe(false);
    }
  });

  it("withdraws consent only for the organization whose number was texted", async () => {
    const { t, orgA, orgB } = await twoOrgs();
    await t.run(async (ctx) => {
      await ctx.db.patch(orgA, { twilioPhoneNumber: "+12395550001" });
      await ctx.db.patch(orgB, { twilioPhoneNumber: "+12395550002" });
    });
    // The same person is a contact of both agents and agreed to texts from both.
    const inA = await createTestContact(t, orgA, { primaryEmail: "both@example.test", primaryPhone: "(239) 555-0180" });
    const inB = await createTestContact(t, orgB, { primaryEmail: "both@example.test", primaryPhone: "239-555-0180" });
    for (const organizationId of [orgA, orgB]) {
      await t.mutation(internal.portalData.storeContactForm, {
        organizationId, name: "Both", email: "both@example.test", phone: "239-555-0180", smsConsent: true,
      });
    }

    await t.mutation(internal.sms.handleInboundSMS, {
      from: "+12395550180", to: "+12395550001", body: "Stop", twilioSid: "SM1",
    });

    const a = await t.run((ctx) => ctx.db.get(inA));
    const b = await t.run((ctx) => ctx.db.get(inB));
    expect(a?.smsConsent).toBe("revoked");
    expect(b?.smsConsent).toBe("granted");
    const aRecords = await recordsFor(t, inA);
    expect(aRecords.map((record) => record.action).sort()).toEqual(["granted", "revoked"]);
    expect(aRecords.find((record) => record.action === "revoked")).toMatchObject({ source: "stop_reply", detail: "Stop" });
    expect(await recordsFor(t, inB)).toHaveLength(1);
  });

  it("ignores a text to a number no organization owns, and an ordinary reply changes nothing", async () => {
    const { t, orgA } = await twoOrgs();
    await t.run((ctx) => ctx.db.patch(orgA, { twilioPhoneNumber: "+12395550001" }));
    const contactId = await createTestContact(t, orgA, { primaryEmail: "keep@example.test", primaryPhone: "239-555-0190" });
    await t.mutation(internal.portalData.storeContactForm, {
      organizationId: orgA, name: "Keep", email: "keep@example.test", phone: "239-555-0190", smsConsent: true,
    });

    await t.mutation(internal.sms.handleInboundSMS, { from: "+12395550190", to: "+19995550000", body: "STOP", twilioSid: "SM2" });
    await t.mutation(internal.sms.handleInboundSMS, { from: "+12395550190", to: "+12395550001", body: "Yes, Saturday works", twilioSid: "SM3" });

    expect((await t.run((ctx) => ctx.db.get(contactId)))?.smsConsent).toBe("granted");
    const messages = await t.run((ctx) => ctx.db.query("communications").collect());
    expect(messages.filter((message) => message.channel === "sms" && message.direction === "inbound")).toHaveLength(1);
  });
});
