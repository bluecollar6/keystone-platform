import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { EMAIL_TICKED_AFTER_STOP, OPEN_HOUSE_EMAIL_WORDING, agreedFor, marketingEmailBlock, recordEmailAgreement } from "../lib/emailConsent";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity, signInOnline } from "./helpers.test";

type Checked = Parameters<typeof marketingEmailBlock>[0];
const person = (extra: Partial<Doc<"contacts">> = {}): Checked => ({
  primaryEmail: "Ana@Example.com ",
  emailAgreedAt: 5,
  emailAgreedAddress: "ana@example.com",
  ...extra,
});
const none = new Set<string>();

describe("marketing emails: who has agreed", () => {
  it("counts an agreement only for the main email it was given for, whatever its capitals and spaces", () => {
    expect(agreedFor(person())).toBe(true);
    expect(agreedFor(person({ primaryEmail: "ana.new@example.com" }))).toBe(false);
    expect(agreedFor(person({ emailAgreedAt: undefined }))).toBe(false);
    expect(agreedFor(person({ primaryEmail: undefined }))).toBe(false);
  });

  it("one check for every sender: deleted, no email, stopped (a stop always wins), not agreed, bounced, in that order", () => {
    expect(marketingEmailBlock(person(), none)).toBeNull();
    expect(marketingEmailBlock(person({ deletedAt: 1 }), none)).toBe("deleted");
    expect(marketingEmailBlock(person({ primaryEmail: " " }), none)).toBe("no_email");
    // Agreed, then stopped: stopped, by the contact's flag or by the address's own record.
    expect(marketingEmailBlock(person({ unsubscribed: true }), none)).toBe("stopped");
    expect(marketingEmailBlock(person(), new Set(["ana@example.com"]))).toBe("stopped");
    expect(marketingEmailBlock(person({ emailAgreedAt: undefined }), none)).toBe("not_agreed");
    expect(marketingEmailBlock(person({ emailBounces: [{ address: "ana@example.com", at: 9, type: "permanent" }] }), none)).toBe("bounced");
  });
});

describe("marketing emails: recording an agreement", () => {
  async function setup() {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a" });
    const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    return { t, org, other };
  }
  const records = (t: ReturnType<typeof createTestConvex>, contactId: Id<"contacts">) =>
    t.run((ctx) => ctx.db.query("emailConsentRecords").withIndex("by_contactId", (q) => q.eq("contactId", contactId)).collect());

  it("the open house box, ticked: a new visitor is recorded as agreed, with the box's words and their browser's report", async () => {
    const { t, org } = await setup();
    await signInOnline(t, org, {
      name: "Jane Visitor",
      email: "Jane@Example.com",
      phone: "555-123-4567",
      emailTick: true,
      pageUrl: "https://a.realplatform.com/portal/open-house/x",
      userAgent: "Test browser",
    });
    const contact = (await t.run((ctx) => ctx.db.query("contacts").collect()))[0];
    expect(contact).toMatchObject({ emailAgreedAddress: "jane@example.com", emailAgreedAt: expect.any(Number) });
    expect(agreedFor(contact)).toBe(true);
    expect(await records(t, contact._id)).toEqual([
      expect.objectContaining({
        organizationId: org,
        address: "jane@example.com",
        source: "open_house_form",
        wording: OPEN_HOUSE_EMAIL_WORDING,
        pageUrl: "https://a.realplatform.com/portal/open-house/x",
        userAgent: "Test browser",
      }),
    ]);
  });

  it("the box not ticked: nothing recorded, and the visitor has not agreed", async () => {
    const { t, org } = await setup();
    await signInOnline(t, org, { name: "Jane Visitor", email: "jane@example.com", phone: "555-123-4567" });
    const contact = (await t.run((ctx) => ctx.db.query("contacts").collect()))[0];
    expect(agreedFor(contact)).toBe(false);
    expect(await records(t, contact._id)).toEqual([]);
  });

  it("an agreement never lifts a stop: someone typing a stopped address on the form leaves it stopped", async () => {
    const { t, org } = await setup();
    const contactId = await createTestContact(t, org, { primaryName: "Ana Ruiz", primaryEmail: "ana@example.com" });
    await t.withIdentity(makeIdentity("org_a")).mutation(api.emailOptOut.stop, { contactId });
    await signInOnline(t, org, { name: "Ana Ruiz", email: "ana@example.com", phone: "555-123-4567", emailTick: true });
    const contact = (await t.run((ctx) => ctx.db.get(contactId)))!;
    expect(contact.unsubscribed).toBe(true);
    expect(marketingEmailBlock(contact, none)).toBe("stopped");
    // Nor does it wait to count: lifting the stop one day does not find an agreement nobody can vouch for.
    expect(contact.emailAgreedAt).toBeUndefined();
    expect(await records(t, contactId)).toEqual([]);
  });

  it("a box ticked on a form at a stopped address is recorded as not counting, and marks nothing", async () => {
    const { t, org } = await setup();
    const contactId = await createTestContact(t, org, { primaryEmail: "ana@example.com" });
    await t.run((ctx) => ctx.db.patch(contactId, { unsubscribed: true }));
    expect(await t.run((ctx) => recordEmailAgreement(ctx, { organizationId: org, contactId, address: "ana@example.com", source: "open_house_form" }))).toBe(true);
    expect((await records(t, contactId)).map((record) => record.note)).toEqual([EMAIL_TICKED_AFTER_STOP]);
    expect((await t.run((ctx) => ctx.db.get(contactId)))?.emailAgreedAt).toBeUndefined();
  });

  it("an address other than the main email is recorded but does not mark the contact; another workspace's or a deleted contact gets nothing", async () => {
    const { t, org, other } = await setup();
    const contactId = await createTestContact(t, org, { primaryEmail: "ana@example.com" });
    expect(await t.run((ctx) => recordEmailAgreement(ctx, { organizationId: org, contactId, address: "household@example.com", source: "agent", clerkUserId: "u" }))).toBe(true);
    expect(agreedFor((await t.run((ctx) => ctx.db.get(contactId)))!)).toBe(false);
    expect(await records(t, contactId)).toHaveLength(1);
    // Never across workspaces, never for a deleted contact, never with no address.
    expect(await t.run((ctx) => recordEmailAgreement(ctx, { organizationId: other, contactId, address: "ana@example.com", source: "agent" }))).toBe(false);
    expect(await t.run((ctx) => recordEmailAgreement(ctx, { organizationId: org, contactId, address: "  ", source: "agent" }))).toBe(false);
    const gone = await createTestContact(t, org, { primaryEmail: "gone@example.com", deletedAt: 1 });
    expect(await t.run((ctx) => recordEmailAgreement(ctx, { organizationId: org, contactId: gone, address: "gone@example.com", source: "agent" }))).toBe(false);
    expect(await records(t, contactId)).toHaveLength(1);
    expect(await records(t, gone)).toEqual([]);
  });

  it("is not carried to another contact at the same address", async () => {
    const { t, org } = await setup();
    const ana = await createTestContact(t, org, { primaryName: "Ana Ruiz", primaryEmail: "home@example.com" });
    const ben = await createTestContact(t, org, { primaryName: "Ben Ruiz", primaryEmail: "home@example.com" });
    await t.run((ctx) => recordEmailAgreement(ctx, { organizationId: org, contactId: ana, address: "home@example.com", source: "agent", clerkUserId: "u", byName: "Sam Agent" }));
    expect(agreedFor((await t.run((ctx) => ctx.db.get(ana)))!)).toBe(true);
    expect(agreedFor((await t.run((ctx) => ctx.db.get(ben)))!)).toBe(false);
  });
});
