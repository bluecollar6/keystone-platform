import { describe, it, expect } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";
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
    expect(after?.blockedReason).toContain("not switched on");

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
    await expect(send()).rejects.toThrow("Texting is not switched on yet");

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
