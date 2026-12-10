import { afterEach, describe, it, expect, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { REPLIES_TO, createTestContact, createTestConvex, createTestOrg, makeIdentity, readyToEmail, newsletterReaches } from "./helpers.test";

type T = ReturnType<typeof createTestConvex>;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  // The owner of org_a (the default identity), with a name on their member row.
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_test_default", role: "owner", name: "Sam Agent", email: "sam@example.test", createdAt: 1,
    });
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
  });
  const dana = await createTestContact(t, orgA, { primaryName: "Dana Seller", primaryEmail: "dana@example.com" });
  const other = await createTestContact(t, orgB, { primaryName: "Bo Buyer", primaryEmail: "bo@example.com" });
  return {
    t,
    orgA,
    orgB,
    dana,
    other,
    asA: t.withIdentity(makeIdentity("org_a")),
    asHelper: t.withIdentity(makeIdentity("org_a", "user_helper")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

const rowsOf = (t: T, contactId: Id<"contacts">) =>
  t.run((ctx) => ctx.db.query("emailOptOutRecords").withIndex("by_contactId", (q) => q.eq("contactId", contactId)).collect());
const flag = (t: T, contactId: Id<"contacts">) => t.run(async (ctx) => (await ctx.db.get(contactId))?.unsubscribed);

describe("marketing emails: stopping", () => {
  it("sets the flag and records who, when and their trimmed note, once", async () => {
    const { t, orgA, dana, asA } = await setup();
    const note = `  ${"On a call today. ".repeat(30)}  `;
    expect(await asA.mutation(api.emailOptOut.stop, { contactId: dana, note })).toEqual({ already: false });
    expect(await flag(t, dana)).toBe(true);
    const rows = await rowsOf(t, dana);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      organizationId: orgA, contactId: dana, action: "stopped", source: "agent", clerkUserId: "user_test_default", byName: "Sam Agent",
    });
    expect(rows[0].note).toBe(note.trim().slice(0, 300).trim());
    expect(rows[0].note!.length).toBeLessThanOrEqual(300);

    // A second stop changes nothing and writes no second row.
    expect(await asA.mutation(api.emailOptOut.stop, { contactId: dana })).toEqual({ already: true });
    expect(await rowsOf(t, dana)).toHaveLength(1);
  });

  it("keeps the contact out of newsletter recipients afterwards", async () => {
    const { t, orgA, dana, asA } = await setup();
    const recipients = () =>
      newsletterReaches(t, { organizationId: orgA, recipientFilter: "manual", recipientContactIds: [dana] }).then((found) => found.recipients);
    expect(await recipients()).toHaveLength(1);
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    expect(await recipients()).toHaveLength(0);
  });

  it("records a stop for a contact with no email address, and no note when none is given", async () => {
    const { t, orgA, asA } = await setup();
    const noEmail = await t.run((ctx) =>
      ctx.db.insert("contacts", { organizationId: orgA, primaryName: "No Email", source: "manual", createdAt: Date.now() } as never),
    );
    await asA.mutation(api.emailOptOut.stop, { contactId: noEmail, note: "   " });
    expect(await flag(t, noEmail)).toBe(true);
    expect((await rowsOf(t, noEmail))[0].note).toBeUndefined();
  });
});

describe("marketing emails: switching back on", () => {
  it("needs a written reason and a stopped contact, then records it and lists both changes newest first", async () => {
    const { t, dana, asA } = await setup();
    await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "They asked" })).rejects.toThrow(
      "Emails are already on for this contact",
    );
    await asA.mutation(api.emailOptOut.stop, { contactId: dana, note: "On a call" });
    for (const reason of ["", "    ", "oops", "  ab  "]) {
      await expect(asA.mutation(api.emailOptOut.restart, { contactId: dana, reason })).rejects.toThrow(
        "Say why you are switching emails back on",
      );
    }
    expect(await flag(t, dana)).toBe(true);

    const before = await asA.query(api.emailOptOut.forContact, { contactId: dana });
    expect(before?.unsubscribed).toBe(true);
    expect(before?.since).toBe(before?.records[0].createdAt);

    expect(await asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "  I marked the wrong person  " })).toBeNull();
    expect(await flag(t, dana)).toBe(false);
    const after = await asA.query(api.emailOptOut.forContact, { contactId: dana });
    expect(after).toMatchObject({ unsubscribed: false, since: null });
    expect(after?.records.map((row) => [row.action, row.byName, row.note])).toEqual([
      ["restarted", "Sam Agent", "I marked the wrong person"],
      ["stopped", "Sam Agent", "On a call"],
    ]);
  });

  it("gives an older flag with no record no date and no rows, and still lets it be switched back with a reason", async () => {
    const { t, dana, asA } = await setup();
    await t.run((ctx) => ctx.db.patch(dana, { unsubscribed: true }));
    expect(await asA.query(api.emailOptOut.forContact, { contactId: dana })).toEqual({
      unsubscribed: true, since: null, carried: false, spam: false, spamAt: null, link: false, linkAt: null, linkByOther: false, alsoStopped: false,
      askToConfirm: { available: false, lastAskedAt: null },
      original: null, copied: false, stoppedBy: null, note: null, noteBy: null,
      records: [], sameAddress: { count: 0, toStop: 0, names: [], sharing: [] },
    });
    await asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "They asked on a call on Dec 8" });
    expect(await flag(t, dana)).toBe(false);
    expect(await rowsOf(t, dana)).toHaveLength(1);
  });
});

describe("marketing emails: who may", () => {
  it("lets a read-only member read the state but not change it", async () => {
    const { t, dana, asA, asHelper } = await setup();
    await expect(asHelper.mutation(api.emailOptOut.stop, { contactId: dana })).rejects.toThrow("but not change it");
    expect(await flag(t, dana)).toBeFalsy();
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    await expect(asHelper.mutation(api.emailOptOut.restart, { contactId: dana, reason: "They asked again" })).rejects.toThrow("but not change it");
    expect(await flag(t, dana)).toBe(true);
    expect((await asHelper.query(api.emailOptOut.forContact, { contactId: dana }))?.records).toHaveLength(1);
  });

  it("keeps workspaces apart: another one can neither change nor read the record", async () => {
    const { t, dana, other, asA, asB } = await setup();
    await asA.mutation(api.emailOptOut.stop, { contactId: dana, note: "Private note" });
    await expect(asB.mutation(api.emailOptOut.stop, { contactId: dana })).rejects.toThrow("Contact not found");
    await expect(asB.mutation(api.emailOptOut.restart, { contactId: dana, reason: "Not mine to do" })).rejects.toThrow("Contact not found");
    expect(await asB.query(api.emailOptOut.forContact, { contactId: dana })).toBeNull();
    expect(await flag(t, dana)).toBe(true);
    expect(await rowsOf(t, dana)).toHaveLength(1);

    // B's own changes never show for A, and A cannot touch B's contact either.
    await asB.mutation(api.emailOptOut.stop, { contactId: other });
    await expect(asA.mutation(api.emailOptOut.stop, { contactId: other })).rejects.toThrow("Contact not found");
    expect(await asA.query(api.emailOptOut.forContact, { contactId: other })).toBeNull();
    expect((await asA.query(api.emailOptOut.forContact, { contactId: dana }))?.records).toHaveLength(1);
  });

  it("refuses a deleted contact, and someone not signed in", async () => {
    const { t, orgA, dana, asA } = await setup();
    const gone = await createTestContact(t, orgA, { primaryName: "Gone", deletedAt: Date.now() });
    await expect(asA.mutation(api.emailOptOut.stop, { contactId: gone })).rejects.toThrow("Contact not found");
    expect(await asA.query(api.emailOptOut.forContact, { contactId: gone })).toBeNull();
    await expect(t.mutation(api.emailOptOut.stop, { contactId: dana })).rejects.toThrow();
    await expect(t.mutation(api.emailOptOut.restart, { contactId: dana, reason: "They asked" })).rejects.toThrow();
    await expect(t.query(api.emailOptOut.forContact, { contactId: dana })).rejects.toThrow();
    expect(await rowsOf(t, dana)).toHaveLength(0);
  });
});

describe("marketing emails and texting", () => {
  it("says texts are off because marketing is stopped, not that they asked not to be texted", async () => {
    const { t, orgA, dana, asA } = await setup();
    await t.run((ctx) => ctx.db.patch(dana, { primaryPhone: "239-555-0101", smsConsent: "granted", smsConsentAt: 1 }));
    await t.run((ctx) => ctx.db.patch(orgA, { twilio10dlcStatus: "approved" }));
    expect((await asA.query(api.consent.forContact, { contactId: dana }))?.blockedReason).toBeNull();
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    const texting = await asA.query(api.consent.forContact, { contactId: dana });
    expect(texting?.status).toBe("granted");
    expect(texting?.blockedReason).toBe("Marketing is stopped for this contact, so texts are off too.");
  });
});

describe("marketing emails: the old toggle", () => {
  it("only stops, records it, and never switches emails back on", async () => {
    const { t, dana, asA } = await setup();
    expect(await asA.mutation(api.contacts.toggleUnsubscribe, { id: dana })).toEqual({ unsubscribed: true });
    await expect(asA.mutation(api.contacts.toggleUnsubscribe, { id: dana })).rejects.toThrow(
      "Use \u201cThey asked to get emails again\u201d on the contact's page, with a reason.",
    );
    expect(await flag(t, dana)).toBe(true);
    const records = (await asA.query(api.emailOptOut.forContact, { contactId: dana }))?.records;
    expect(records?.map((row) => [row.action, row.source, row.byName, row.note])).toEqual([["stopped", "agent", "Sam Agent", null]]);
    // Switching back on goes through restart, with a reason.
    await asA.mutation(api.emailOptOut.restart, { contactId: dana, reason: "They asked on a call" });
    expect(await flag(t, dana)).toBe(false);
  });

  it("refuses a deleted contact and another workspace's", async () => {
    const { t, orgA, other, asA } = await setup();
    const gone = await createTestContact(t, orgA, { primaryName: "Gone", deletedAt: Date.now() });
    await expect(asA.mutation(api.contacts.toggleUnsubscribe, { id: gone })).rejects.toThrow("Contact not found");
    await expect(asA.mutation(api.contacts.toggleUnsubscribe, { id: other })).rejects.toThrow("Contact not found");
    expect(await flag(t, gone)).toBeFalsy();
    expect(await rowsOf(t, gone)).toHaveLength(0);
  });
});

describe("marketing emails: a stop stays with the address", () => {
  const CARRIED = "Carried over: this email address had already asked to stop.";
  /** Stop Dana's emails, then delete her, as the reviewer did. */
  async function stoppedThenDeleted() {
    const all = await setup();
    await all.asA.mutation(api.emailOptOut.stop, { contactId: all.dana, note: "On a call" });
    await all.asA.mutation(api.contacts.remove, { id: all.dana });
    return all;
  }
  /** The newest contact in workspace A with this main email, not deleted. */
  const fresh = (t: T, orgA: Id<"organizations">, email: string) =>
    t.run(async (ctx) =>
      (await ctx.db.query("contacts").withIndex("by_organizationId_email", (q) => q.eq("organizationId", orgA).eq("primaryEmail", email)).collect())
        .filter((contact) => !contact.deletedAt)
        .pop(),
    );
  async function expectCarried(t: T, orgA: Id<"organizations">, email: string, by: { clerkUserId: string; byName?: string }) {
    const contact = await fresh(t, orgA, email);
    expect(contact?.unsubscribed).toBe(true);
    const rows = await rowsOf(t, contact!._id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "stopped", source: "carried", note: CARRIED, ...by });
    const recipients = (await newsletterReaches(t, { organizationId: orgA, recipientFilter: "all" })).recipients;
    expect(recipients.some((r: { primaryEmail?: string }) => r.primaryEmail === email)).toBe(false);
    return contact!;
  }

  it("carries over when the address comes back by import", async () => {
    const { t, orgA, asA } = await stoppedThenDeleted();
    const result = await asA.mutation(api.contactImport.importBatch, {
      contacts: [{ primaryName: "Dana Seller", primaryEmail: "Dana@Example.com" }],
      duplicateAction: "skip",
    });
    expect(result.created).toBe(1);
    await expectCarried(t, orgA, "dana@example.com", { clerkUserId: "user_test_default", byName: "Sam Agent" });
  });

  it("carries over to a duplicate added by hand, even while the first one is still there", async () => {
    const { t, orgA, dana, asA } = await setup();
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    await asA.mutation(api.contacts.create, { primaryName: "Dana S.", primaryEmail: "dana@example.com", source: "manual" });
    const copy = await expectCarried(t, orgA, "dana@example.com", { clerkUserId: "user_test_default", byName: "Sam Agent" });
    expect(copy._id).not.toBe(dana);
    // The card shows it as carried over.
    const records = (await asA.query(api.emailOptOut.forContact, { contactId: copy._id }))?.records;
    expect(records?.map((row) => row.source)).toEqual(["carried"]);
  });

  it("a stop concerns the main address only: a household email does not stop the contact, and one-to-one email will not copy it in", async () => {
    const { t, orgA, dana, asA } = await setup();
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    const id = await asA.mutation(api.contacts.create, {
      primaryName: "Alex Partner", primaryEmail: "alex@example.com", spouseName: "Dana Seller", spouseEmail: "dana@example.com", source: "manual",
    });
    expect(await flag(t, id)).toBeFalsy();
    expect(await rowsOf(t, id)).toHaveLength(0);
    // Alex's own address can be written to; the stopped household address cannot be copied in or emailed.
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: "re_1" }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetch);
    await readyToEmail(t, orgA);
    const email = { contactId: id, to: "alex@example.com", subject: "Hi", body: "<p>Hi</p>", repliesTo: REPLIES_TO, key: "written-1" };
    expect(await asA.action(api.communicationActions.sendEmail, { ...email, cc: "Dana@Example.com" })).toEqual({
      ok: false, message: "dana@example.com asked not to get emails, so it cannot be copied in.",
    });
    expect(await asA.action(api.communicationActions.sendEmail, { ...email, to: "dana@example.com" })).toEqual({
      ok: false, message: "dana@example.com asked not to get emails, so it cannot be emailed.",
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(await asA.action(api.communicationActions.sendEmail, email)).toMatchObject({ ok: true });
    expect(orgA).toBeTruthy();
  });

  it("carries over when the address comes back through the website contact form", async () => {
    const { t, orgA } = await stoppedThenDeleted();
    await t.mutation(internal.portalData.storeContactForm, { organizationId: orgA, name: "Dana Seller", email: "dana@example.com" });
    await expectCarried(t, orgA, "dana@example.com", { clerkUserId: "system" });
    const contact = await fresh(t, orgA, "dana@example.com");
    expect((await rowsOf(t, contact!._id))[0].byName).toBeUndefined();
  });

  it("carries over at an open house sign-in, so no campaign starts", async () => {
    const { t, orgA } = await stoppedThenDeleted();
    // An active campaign that would enrol an open house visitor who agreed to marketing.
    await t.run((ctx) =>
      ctx.db.insert("dripCampaigns", { organizationId: orgA, name: "Open house follow-up", triggerTag: "Open House", steps: [], isActive: true, createdAt: 1 }),
    );
    await t.mutation(internal.openHouse.storeRegistration, {
      organizationId: orgA, name: "Dana Seller", email: "dana@example.com", phone: "239-555-0100", marketingConsent: true,
    } as never);
    const contact = await expectCarried(t, orgA, "dana@example.com", { clerkUserId: "system" });
    const enrolments = await t.run((ctx) => ctx.db.query("dripEnrollments").collect());
    expect(enrolments.filter((row) => row.contactId === contact._id)).toHaveLength(0);
  });

  it("does not carry a stop from another workspace, nor touch an address that never asked", async () => {
    const { t, orgA, other, asA, asB } = await setup();
    await asB.mutation(api.emailOptOut.stop, { contactId: other });
    const id = await asA.mutation(api.contacts.create, { primaryName: "Bo Buyer", primaryEmail: "bo@example.com", source: "manual" });
    expect(await flag(t, id)).toBeFalsy();
    expect(await rowsOf(t, id)).toHaveLength(0);
    await t.mutation(internal.portalData.storeContactForm, { organizationId: orgA, name: "New Person", email: "new@example.com" });
    const newcomer = await fresh(t, orgA, "new@example.com");
    expect(newcomer?.unsubscribed).toBeFalsy();
    expect(await rowsOf(t, newcomer!._id)).toHaveLength(0);
  });

  it("carries to an existing contact whose email is changed to a stopped address", async () => {
    const { t, orgA, asA } = await stoppedThenDeleted();
    const sam = await createTestContact(t, orgA, { primaryName: "Sam Other", primaryEmail: "sam.other@example.com" });
    await asA.mutation(api.contacts.update, { id: sam, primaryEmail: "Dana@Example.com" });
    expect(await flag(t, sam)).toBe(true);
    expect((await rowsOf(t, sam))[0]).toMatchObject({ action: "stopped", source: "carried", note: CARRIED, byName: "Sam Agent" });
    const recipients = (await newsletterReaches(t, { organizationId: orgA, recipientFilter: "all" })).recipients;
    expect(recipients.some((r: { primaryEmail?: string }) => r.primaryEmail === "dana@example.com")).toBe(false);
    // An edit that gives no email changes nothing, and a household email set by hand does not stop the contact
    // (a stop concerns the main address only).
    const lee = await createTestContact(t, orgA, { primaryName: "Lee", primaryEmail: "lee@example.com" });
    await asA.mutation(api.contacts.update, { id: lee, primaryName: "Lee Park" });
    expect(await flag(t, lee)).toBeFalsy();
    await asA.mutation(api.contacts.update, { id: lee, spouseEmail: "dana@example.com" });
    expect(await flag(t, lee)).toBeFalsy();
  });

  it("carries when an import merges a stopped address into an existing contact found by phone", async () => {
    const { t, orgA, asA } = await stoppedThenDeleted();
    const byPhone = await createTestContact(t, orgA, { primaryName: "D. Seller", primaryEmail: "", primaryPhone: "239-555-0142" });
    await t.run((ctx) => ctx.db.patch(byPhone, { primaryEmail: undefined }));
    const result = await asA.mutation(api.contactImport.importBatch, {
      contacts: [{ primaryName: "Dana Seller", primaryPhone: "(239) 555-0142", primaryEmail: "dana@example.com" }],
      duplicateAction: "merge",
    });
    expect(result).toMatchObject({ created: 0, merged: 1 });
    expect((await t.run((ctx) => ctx.db.get(byPhone)))?.primaryEmail).toBe("dana@example.com");
    expect(await flag(t, byPhone)).toBe(true);
    expect((await rowsOf(t, byPhone))[0]).toMatchObject({ source: "carried", note: CARRIED });
  });

  it("follows the newest decision for the address: a switch back on is not undone by the next re-add", async () => {
    const { t, orgA, asA } = await stoppedThenDeleted();
    // Re-added: carried.
    const second = await asA.mutation(api.contacts.create, { primaryName: "Dana Seller", primaryEmail: "dana@example.com", source: "manual" });
    expect(await flag(t, second)).toBe(true);
    // Switched back on with a reason, then deleted.
    await asA.mutation(api.emailOptOut.restart, { contactId: second, reason: "She asked to get them again" });
    await asA.mutation(api.contacts.remove, { id: second });
    // Added a third time: the newest decision is "on", so nothing carries.
    const third = await asA.mutation(api.contacts.create, { primaryName: "Dana Seller", primaryEmail: "dana@example.com", source: "manual" });
    expect(await flag(t, third)).toBeFalsy();
    expect(await rowsOf(t, third)).toHaveLength(0);
    // Stopped again on the third, deleted, added a fourth time: the newest is a stop, so it carries again.
    await asA.mutation(api.emailOptOut.stop, { contactId: third });
    await asA.mutation(api.contacts.remove, { id: third });
    const fourth = await asA.mutation(api.contacts.create, { primaryName: "Dana Seller", primaryEmail: "dana@example.com", source: "manual" });
    expect(await flag(t, fourth)).toBe(true);
  });

  it("counts an older flag with no record as a stop", async () => {
    const { t, orgA, dana, asA } = await setup();
    await t.run((ctx) => ctx.db.patch(dana, { unsubscribed: true }));
    const copy = await asA.mutation(api.contacts.create, { primaryName: "Dana Again", primaryEmail: "dana@example.com", source: "manual" });
    expect(await flag(t, copy)).toBe(true);
    expect((await rowsOf(t, copy))[0]).toMatchObject({ source: "carried" });
  });

  it("tells the card the current stop was carried over", async () => {
    const { dana, asA } = await setup();
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    expect((await asA.query(api.emailOptOut.forContact, { contactId: dana }))?.carried).toBe(false);
    const copy = await asA.mutation(api.contacts.create, { primaryName: "Alex", primaryEmail: "dana@example.com", source: "manual" });
    expect((await asA.query(api.emailOptOut.forContact, { contactId: copy }))?.carried).toBe(true);
  });

  it("keeps the proof: a carried stop shows the original request, its date, who recorded it and their note", async () => {
    const { t, dana, asA } = await setup();
    await asA.mutation(api.emailOptOut.stop, { contactId: dana, note: "She rang me and asked to stop." });
    const asked = (await rowsOf(t, dana))[0].createdAt;
    // Her own card shows her own request, with no separate original.
    expect((await asA.query(api.emailOptOut.forContact, { contactId: dana }))?.original).toBeNull();
    await asA.mutation(api.contacts.remove, { id: dana });
    const again = await asA.mutation(api.contacts.create, { primaryName: "Dana Seller", primaryEmail: "dana@example.com", source: "manual" });
    const card = await asA.query(api.emailOptOut.forContact, { contactId: again });
    expect(card?.carried).toBe(true);
    expect(card?.original).toEqual({ createdAt: asked, byName: "Sam Agent", note: "She rang me and asked to stop.", spam: false, link: false });
    // Carried again from the copy: still the person's own request, not the copy.
    await asA.mutation(api.contacts.remove, { id: again });
    const third = await asA.mutation(api.contacts.create, { primaryName: "Dana S.", primaryEmail: "dana@example.com", source: "manual" });
    expect((await asA.query(api.emailOptOut.forContact, { contactId: third }))?.original).toMatchObject({ createdAt: asked, byName: "Sam Agent" });
  });

  it("finds the original through a household email, and never shows another workspace's request", async () => {
    const { t, orgB, dana, asA, asB } = await setup();
    // Workspace B has a stop recorded at Dana's address, with a note that must never be shown in A.
    const inB = await createTestContact(t, orgB, { primaryName: "Dana in B", primaryEmail: "dana@example.com" });
    await asB.mutation(api.emailOptOut.stop, { contactId: inB, note: "B's private note" });
    // In A, a stop at Dana's address does not reach a new contact that has it only as a household email, so
    // there is no stop and no original to show.
    await asA.mutation(api.emailOptOut.stop, { contactId: dana, note: "On a call" });
    const household = await asA.mutation(api.contacts.create, {
      primaryName: "Lee", primaryEmail: "lee@example.com", spouseEmail: "dana@example.com", source: "manual",
    });
    const card = await asA.query(api.emailOptOut.forContact, { contactId: household });
    expect(card).toMatchObject({ unsubscribed: false, original: null });
    // B's own re-add only ever sees B's request.
    await asB.mutation(api.contacts.remove, { id: inB });
    const backInB = await asB.mutation(api.contacts.create, { primaryName: "Dana in B", primaryEmail: "dana@example.com", source: "manual" });
    expect((await asB.query(api.emailOptOut.forContact, { contactId: backInB }))?.original).toMatchObject({ note: "B's private note" });
    // A contact in A at an address only B stopped has no stop and no original.
    const onlyB = await createTestContact(t, orgB, { primaryName: "Only B", primaryEmail: "onlyb@example.com" });
    await asB.mutation(api.emailOptOut.stop, { contactId: onlyB, note: "B only" });
    const inA = await asA.mutation(api.contacts.create, { primaryName: "Only B", primaryEmail: "onlyb@example.com", source: "manual" });
    expect(await asA.query(api.emailOptOut.forContact, { contactId: inA })).toMatchObject({ unsubscribed: false, original: null });
  });
});

describe("marketing emails: a stop covers every contact at that address", () => {
  const NOTE = "Another contact with this email address asked to stop.";

  it("stops the other contacts in the workspace with that main email, each with its own row under the agent's name", async () => {
    const { t, orgA, dana, asA } = await setup();
    const twin = await createTestContact(t, orgA, { primaryName: "Alex Seller", primaryEmail: "dana@example.com" });
    // Stopped earlier at another address, then given this one directly (no fan-out, no carry).
    const already = await createTestContact(t, orgA, { primaryName: "Sam Seller", primaryEmail: "sam.seller@example.com" });
    await asA.mutation(api.emailOptOut.stop, { contactId: already, note: "Earlier" });
    await t.run((ctx) => ctx.db.patch(already, { primaryEmail: "dana@example.com" }));
    const gone = await createTestContact(t, orgA, { primaryName: "Gone Seller", primaryEmail: "dana@example.com" });
    await asA.mutation(api.contacts.remove, { id: gone });
    // Before: the confirmation can name who will stop too (the already-stopped and deleted ones are not among them).
    expect((await asA.query(api.emailOptOut.forContact, { contactId: dana }))?.sameAddress).toEqual({ count: 2, toStop: 1, names: ["Alex"], sharing: ["Alex Seller", "Sam Seller"] });

    await asA.mutation(api.emailOptOut.stop, { contactId: dana, note: "On a call" });
    expect(await flag(t, dana)).toBe(true);
    expect(await flag(t, twin)).toBe(true);
    const twinRows = await rowsOf(t, twin);
    expect(twinRows).toHaveLength(1);
    expect(twinRows[0]).toMatchObject({ action: "stopped", source: "agent", clerkUserId: "user_test_default", byName: "Sam Agent", note: NOTE });
    // Already stopped: still its single row. Deleted: untouched.
    expect((await rowsOf(t, already)).map((row) => row.note)).toEqual(["Earlier"]);
    expect(await rowsOf(t, gone)).toHaveLength(0);
    // The twin's card shows the stop as a copy of Dana's (by the agent, with the note in the record), naming her.
    const card = await asA.query(api.emailOptOut.forContact, { contactId: twin });
    expect(card?.records[0]).toMatchObject({ byName: "Sam Agent", note: NOTE });
    expect(card).toMatchObject({ copied: true, stoppedBy: "Dana Seller", note: null });
    expect(card?.sameAddress).toEqual({ count: 2, toStop: 0, names: [], sharing: ["Dana Seller", "Sam Seller"] });
  });

  it("never touches another workspace's contact at the address", async () => {
    const { t, orgB, dana, asA } = await setup();
    const inB = await createTestContact(t, orgB, { primaryName: "Dana in B", primaryEmail: "dana@example.com" });
    expect((await asA.query(api.emailOptOut.forContact, { contactId: dana }))?.sameAddress.count).toBe(0);
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    expect(await flag(t, inB)).toBeFalsy();
    expect(await rowsOf(t, inB)).toHaveLength(0);
  });

  it("stops only itself when it has no main email", async () => {
    const { t, orgA, asA } = await setup();
    const noEmail = await t.run((ctx) => ctx.db.insert("contacts", { organizationId: orgA, primaryName: "No Email", createdAt: 1 }));
    const other = await createTestContact(t, orgA, { primaryName: "Someone", primaryEmail: "someone@example.com" });
    expect((await asA.query(api.emailOptOut.forContact, { contactId: noEmail }))?.sameAddress).toEqual({ count: 0, toStop: 0, names: [], sharing: [] });
    await asA.mutation(api.emailOptOut.stop, { contactId: noEmail });
    expect(await flag(t, noEmail)).toBe(true);
    expect(await flag(t, other)).toBeFalsy();
  });

  it("switches back on only the one contact, the others stay stopped", async () => {
    const { t, orgA, dana, asA } = await setup();
    const twin = await createTestContact(t, orgA, { primaryName: "Alex Seller", primaryEmail: "dana@example.com" });
    await asA.mutation(api.emailOptOut.stop, { contactId: dana });
    await asA.mutation(api.emailOptOut.restart, { contactId: twin, reason: "Alex asked on a call" });
    expect(await flag(t, twin)).toBe(false);
    expect(await flag(t, dana)).toBe(true);
    expect(await rowsOf(t, dana)).toHaveLength(1);
  });

  it("lists at most three first names", async () => {
    const { t, orgA, dana, asA } = await setup();
    for (const name of ["Alex One", "Blair Two", "Casey Three", "Drew Four"]) {
      await createTestContact(t, orgA, { primaryName: name, primaryEmail: "dana@example.com" });
    }
    expect((await asA.query(api.emailOptOut.forContact, { contactId: dana }))?.sameAddress).toEqual({
      count: 4, toStop: 4, names: ["Alex", "Blair", "Casey"], sharing: ["Alex One", "Blair Two", "Casey Three"],
    });
  });
});
