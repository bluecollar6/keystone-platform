import { describe, it, expect, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
  signInOnline,
} from "./helpers.test";
import { TICKED_AFTER_STOP, TICKED_ANOTHERS_NUMBER, TICKED_STOPPED_NUMBER, recordSmsConsent } from "../lib/smsConsent";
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
/** A tick recorded for a contact, as a form does for someone new. */
const agree = (t: T, organizationId: Id<"organizations">, contactId: Id<"contacts">, phone: string) =>
  t.run(async (ctx) => recordSmsConsent(ctx, { org: (await ctx.db.get(organizationId))!, contactId, phone, source: "contact_form" }));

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

  it("the contact form under a known contact's email: the message on their Timeline, saying what was typed, and nothing about them changed", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const contactId = await createTestContact(t, orgA, { primaryEmail: "sam@example.test", primaryPhone: "+1 (239) 555-0111" });
    const before = await t.run((ctx) => ctx.db.get(contactId));
    const send = (fields: { phone?: string; message?: string; smsConsent?: boolean }) =>
      t.mutation(internal.portalData.storeContactForm, { organizationId: orgA, name: "Not Sam", email: "Sam@example.test", ...fields });
    const TICKED = "The texting box was ticked on the form. This does not count as this contact agreeing to texts.";
    await send({ message: "Is it still for sale?", phone: " 239-555-0999 ", smsConsent: true });
    await send({ phone: "239.555.0111", smsConsent: true });
    await send({ message: "Thanks", phone: "239-555-0111" });
    const rows = await t.run((ctx) => ctx.db.query("communications").collect());
    expect(rows.map((row) => row.body)).toEqual([
      `[Website inquiry]: Is it still for sale?\n\nPhone typed on the form: 239-555-0999. It is not on this contact and was not added.\n\n${TICKED}`,
      // Their own number is nothing to point out; and no message still leaves the rest.
      `[Website inquiry]: ${TICKED}`,
      "[Website inquiry]: Thanks",
    ]);
    expect(rows.every((row) => row.contactId === contactId && row.direction === "inbound")).toBe(true);
    expect(await t.run((ctx) => ctx.db.query("contacts").collect())).toEqual([before]);
    expect(await recordsFor(t, contactId)).toEqual([]);
    expect((await asA.query(api.consent.forContact, { contactId }))?.blockedReason).toBe(
      "This contact has not agreed to receive texts yet. For now only someone new to your contacts can agree, by ticking the texting box on your contact form or open house sign-in.",
    );
  });

  it("what was typed in the phone box is repeated only when it is a phone number and nothing else", async () => {
    const { t, orgA } = await twoOrgs();
    const typed = ["<b>call</b> me. They AGREED to texts", "239-555-0999. They AGREED to texts", "12345", "+1 (239) 555-0999 ext. 4"];
    for (const [at, phone] of typed.entries()) {
      await createTestContact(t, orgA, { primaryEmail: `known${at}@example.test` });
      await t.mutation(internal.portalData.storeContactForm, { organizationId: orgA, name: "X", email: `known${at}@example.test`, phone, message: "Hi" });
    }
    const other = "[Website inquiry]: Hi\n\nSomething that is not a phone number was typed in the phone box.";
    expect((await t.run((ctx) => ctx.db.query("communications").collect())).map((row) => row.body)).toEqual([
      other, other, other,
      "[Website inquiry]: Hi\n\nPhone typed on the form: +1 (239) 555-0999 ext. 4. It is not on this contact and was not added.",
    ]);
  });

  it("a tick for a number another contact has, their own or their spouse's, typed under a new email: kept, and it does not count", async () => {
    const { t, orgA, orgB, asA } = await twoOrgs();
    const client = await createTestContact(t, orgA, { primaryEmail: "client@example.test", primaryPhone: "239-555-0171" });
    await t.run((ctx) => ctx.db.patch(client, { spousePhone: "239-555-0172", spousePhoneKey: "2395550172" }));
    const before = await t.run((ctx) => ctx.db.get(client));
    const send = (organizationId: Id<"organizations">, email: string, phone: string) =>
      t.mutation(internal.portalData.storeContactForm, { organizationId, name: "Someone", email, phone, smsConsent: true });
    // The open house asks the agent about a contact's own phone; a spouse's it takes for someone new, as the form does.
    await signInOnline(t, orgA, { name: "Someone", email: "c@example.test", phone: "239-555-0172", smsTick: true });
    await send(orgA, "a@example.test", "(239) 555-0171");
    await send(orgA, "b@example.test", "239-555-0172");
    for (const email of ["a@example.test", "b@example.test", "c@example.test"]) {
      const made = await contactByEmail(t, email);
      expect(made?.smsConsent).toBeUndefined();
      const seen = await asA.query(api.consent.forContact, { contactId: made!._id });
      expect(seen?.records.map((record) => record.detail)).toEqual([TICKED_ANOTHERS_NUMBER]);
    }
    expect(await t.run((ctx) => ctx.db.get(client))).toEqual(before);
    // Another workspace's contacts are not this one's.
    await send(orgB, "d@example.test", "239-555-0171");
    expect((await contactByEmail(t, "d@example.test"))?.smsConsent).toBe("granted");
  });

  it("nor does one for a number another contact has with an extension, or typed with one; a number that only begins alike is someone else's", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const onFile = async (phone: string, spouse?: string) => {
      const id = await createTestContact(t, orgA, { primaryPhone: phone });
      if (spouse) await t.run((ctx) => ctx.db.patch(id, { spousePhone: spouse, spousePhoneKey: spouse.replace(/[^0-9]/g, "") }));
    };
    await onFile("239-555-0181 x12");
    await onFile("1-239-555-0182 ext 4");
    await onFile("239-555-0100", "239-555-0183 x7");
    await onFile("239-555-0184");
    // Not a US number, whatever its digits: nobody's 239-555-0185.
    await onFile("+23 95550185 99");
    const tick = async (at: number, phone: string) => {
      await t.mutation(internal.portalData.storeContactForm, { organizationId: orgA, name: "Someone", email: `t${at}@example.test`, phone, smsConsent: true });
      const made = await contactByEmail(t, `t${at}@example.test`);
      const seen = await asA.query(api.consent.forContact, { contactId: made!._id });
      return [made?.smsConsent, seen?.records[0].detail];
    };
    const not = [undefined, TICKED_ANOTHERS_NUMBER];
    for (const [at, phone] of ["239-555-0181", "239-555-0182", "239-555-0183", "239-555-0184 x3", "239-555-0181 x15"].entries()) {
      expect([phone, ...(await tick(at, phone))]).toEqual([phone, ...not]);
    }
    expect((await tick(9, "239-555-0185"))[0]).toBe("granted");
  });

  it("a tick counts only for the number on the contact, and adds no number", async () => {
    const { t, orgA } = await twoOrgs();
    const other = await createTestContact(t, orgA, { primaryEmail: "other@example.test", primaryPhone: "239-555-0111" });
    const empty = await createTestContact(t, orgA, { primaryEmail: "empty@example.test" });
    for (const id of [other, empty]) await agree(t, orgA, id, "239-555-0999");
    const rows = await t.run((ctx) => Promise.all([other, empty].map((id) => ctx.db.get(id))));
    expect(rows.map((row) => [row?.smsConsent, row?.primaryPhone])).toEqual([[undefined, "239-555-0111"], [undefined, undefined]]);
    expect((await recordsFor(t, other))[0].phone).toBe("239-555-0999");
  });

  it("records consent from the open house sign-in, separately from email marketing consent", async () => {
    const { t, orgA } = await twoOrgs();
    await signInOnline(t, orgA, { name: "Olive Guest", email: "olive@example.test", phone: "239-555-0130", emailTick: true });
    await signInOnline(t, orgA, { name: "Ted Guest", email: "ted@example.test", phone: "239-555-0131", smsTick: true });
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
      signInOnline(t, organizationId, { name: "Pat", email, phone, smsTick: true }),
  };

  it.each(["contact_form", "open_house"] as const)("%s: a tick by someone already in the contacts is never recorded and changes nothing, stopped or not", async (source) => {
    const { t, orgA, asA } = await twoOrgs();
    const stopped = await createTestContact(t, orgA, { primaryName: "Pat", primaryEmail: "stopped@example.test", primaryPhone: "239-555-0180" });
    const fine = await createTestContact(t, orgA, { primaryName: "Pat", primaryEmail: "fine@example.test", primaryPhone: "239-555-0181" });
    const noPhone = await createTestContact(t, orgA, { primaryName: "Pat", primaryEmail: "none@example.test" });
    await asA.mutation(api.consent.stopTexting, { contactId: stopped });
    const all = () => t.run((ctx) => Promise.all([stopped, fine, noPhone].map((id) => ctx.db.get(id))));
    const before = await all();
    await forms[source](t, orgA, "stopped@example.test", "239-555-0180");
    await forms[source](t, orgA, "fine@example.test", "239-555-0181");
    await forms[source](t, orgA, "none@example.test", "239-555-0182");
    expect(await all()).toEqual(before);
    expect((await recordsFor(t, stopped)).map((record) => record.action)).toEqual(["revoked"]);
    for (const id of [fine, noPhone]) expect(await recordsFor(t, id)).toEqual([]);
  });

  it("were a tick ever recorded for someone who stopped, they stay stopped, since the same day, and it says it did not count", async () => {
    const { t, orgA, asA } = await twoOrgs();
    await t.run((ctx) => ctx.db.patch(orgA, { twilio10dlcStatus: "approved" }));
    const same = await createTestContact(t, orgA, { primaryEmail: "same@example.test", primaryPhone: "239-555-0180" });
    const other = await createTestContact(t, orgA, { primaryEmail: "other@example.test", primaryPhone: "239-555-0181" });
    for (const contactId of [same, other]) await asA.mutation(api.consent.stopTexting, { contactId });
    const since = async (id: Id<"contacts">) => (await t.run((ctx) => ctx.db.get(id)))?.smsConsentAt;
    const before = [await since(same), await since(other)];
    await agree(t, orgA, same, "(239) 555-0180");
    await agree(t, orgA, other, "239-555-0183");
    const notes = [TICKED_STOPPED_NUMBER, TICKED_AFTER_STOP];
    for (const [at, id] of [same, other].entries()) {
      const seen = await asA.query(api.consent.forContact, { contactId: id });
      expect(seen).toMatchObject({ status: "revoked", since: before[at], blockedReason: "This contact asked not to be texted." });
      expect(seen?.records.map((record) => record.action)).toEqual(["granted", "revoked"]);
      expect(seen?.records[0]).toMatchObject({ detail: notes[at] });
    }
    await expect(asA.action(api.smsActions.sendSMS, { contactId: same, to: "239-555-0180", body: "Hello" })).rejects.toThrow("asked not to be texted");
  });

  for (const source of ["contact_form", "open_house"] as const) {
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

    it(`${source}: for someone new who never stopped, the tick counts and the record has no note`, async () => {
      const { t, orgA } = await twoOrgs();
      await forms[source](t, orgA, "new@example.test", "239-555-0191");
      const contact = await contactByEmail(t, "new@example.test");
      expect(contact?.smsConsent).toBe("granted");
      const records = await recordsFor(t, contact!._id);
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ source, createdAt: contact?.smsConsentAt });
      expect(records[0].detail).toBeUndefined();
    });
  }

  it("contact_form: a tick, then STOP, then a tick under another email: both contacts end stopped", async () => {
    const { t, orgA } = await twoOrgs();
    await t.run((ctx) => ctx.db.patch(orgA, { twilioPhoneNumber: "+12395550001" }));
    await forms.contact_form(t, orgA, "first@example.test", "239-555-0176");
    expect((await contactByEmail(t, "first@example.test"))?.smsConsent).toBe("granted");
    await t.mutation(internal.sms.handleInboundSMS, { from: "+12395550176", to: "+12395550001", body: "STOP", twilioSid: "SM1" });
    await forms.contact_form(t, orgA, "second@example.test", "239-555-0176");
    await forms.contact_form(t, orgA, "first@example.test", "239-555-0176");
    for (const email of ["first@example.test", "second@example.test"]) expect((await contactByEmail(t, email))?.smsConsent).toBe("revoked");
  });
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
    // Not stopped; but the couple's number, so the tick of someone under another email does not count either.
    expect((await contactByEmail(t, "his@example.test"))?.smsConsent).toBeUndefined();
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

    await agree(t, orgA, none, "239-555-0140");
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
    await agree(t, orgA, contactId, "239-555-0150");
    expect(await asB.query(api.consent.forContact, { contactId })).toBeNull();
    await expect(asB.mutation(api.consent.stopTexting, { contactId })).rejects.toThrow("Contact not found");
    expect((await t.run((ctx) => ctx.db.get(contactId)))?.smsConsent).toBe("granted");
  });

  it("lets the agent stop texts for a contact, and keeps a record of it", async () => {
    const { t, orgA, asA } = await twoOrgs();
    const contactId = await createTestContact(t, orgA, { primaryEmail: "stop@example.test", primaryPhone: "239-555-0160" });
    await agree(t, orgA, contactId, "239-555-0160");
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

    await agree(t, orgA, contactId, "239-555-0170");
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
    await agree(t, orgA, inA, "239-555-0180");
    await agree(t, orgB, inB, "239-555-0180");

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
    await agree(t, orgA, contactId, "239-555-0190");

    await t.mutation(internal.sms.handleInboundSMS, { from: "+12395550190", to: "+19995550000", body: "STOP", twilioSid: "SM2" });
    await t.mutation(internal.sms.handleInboundSMS, { from: "+12395550190", to: "+12395550001", body: "Yes, Saturday works", twilioSid: "SM3" });

    expect((await t.run((ctx) => ctx.db.get(contactId)))?.smsConsent).toBe("granted");
    const messages = await t.run((ctx) => ctx.db.query("communications").collect());
    expect(messages.filter((message) => message.channel === "sms" && message.direction === "inbound")).toHaveLength(1);
  });
});
