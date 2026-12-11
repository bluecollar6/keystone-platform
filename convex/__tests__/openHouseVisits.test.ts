import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { CONTACT_VISITS_SHOWN } from "../openHouseVisits";
import type { Id } from "../_generated/dataModel";
import { writeAddress } from "../lib/emailOptOut";
import { contactNameFields } from "../lib/contactPaging";
import {
  OPEN_HOUSE_HELD_STEP,
  OPEN_HOUSE_VISITS_MAX,
  agentToday,
  VISITOR_MESSAGES,
  VISITOR_TEXTING,
  VISITOR_TEXTING_LINES,
  TEXTING_OFF_LINE,
  cleanVisitor,
  displayPhone,
  firstWordMatches,
  isRealDate,
  paperVisitStamp,
  sameName,
  visitDateLabel,
  visitorCountLine,
  visitorProblems,
  visitorTextingLine,
} from "../lib/openHouseVisits";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

// Visitors typed in from the paper sign-in sheet: nothing is sent, nobody is enrolled, no consent is recorded,
// nothing is scored and no alert is raised.

afterEach(() => {
  vi.useRealTimers();
});

async function setup(now = "2026-12-13T15:00:00Z") {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const at = Date.now();
  const [house, other] = await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
    const property = { stage: "live", stageChangedAt: at, photoCount: 0, photosReadCount: 0, createdAt: at };
    return [
      await ctx.db.insert("properties", { organizationId: orgA, address: "7 Egret Court", ...property } as never),
      await ctx.db.insert("properties", { organizationId: orgB, address: "9 Bay St", ...property } as never),
    ] as Id<"properties">[];
  });
  return {
    t,
    orgA,
    orgB,
    house,
    other,
    owner: t.withIdentity(makeIdentity("org_a")),
    helper: t.withIdentity(makeIdentity("org_a", "user_helper")),
    stranger: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

const visitor = (name: string, email = "", phone = "", visitedOn = "2026-12-12") => ({ name, email, phone, visitedOn });

/** A contact with the name index every real write stores (the shared helper leaves it out). */
async function named(t: Awaited<ReturnType<typeof setup>>["t"], orgId: Id<"organizations">, fields: Parameters<typeof createTestContact>[2]) {
  const id = await createTestContact(t, orgId, fields);
  await t.run((ctx) => ctx.db.patch(id, contactNameFields(fields?.primaryName ?? "Test Contact")));
  return id;
}

/** Every table adding a visitor could write to, counted. */
async function written(t: Awaited<ReturnType<typeof setup>>["t"]) {
  return await t.run(async (ctx) => ({
    contacts: (await ctx.db.query("contacts").collect()).length,
    visits: (await ctx.db.query("openHouseVisits").collect()).length,
    activity: (await ctx.db.query("contactActivity").collect()).length,
    consent: (await ctx.db.query("consentRecords").collect()).length,
    enrolments: (await ctx.db.query("dripEnrollments").collect()).length,
    alerts: (await ctx.db.query("alerts").collect()).length,
  }));
}

describe("open house visitors: the rules", () => {
  it("needs a name and an email or a phone, each that looks complete, and a real date no later than the last allowed", () => {
    const form = (extra: Partial<{ name: string; email: string; phone: string; date: string }>) => ({ name: "Ana Ruiz", email: "", phone: "", date: "2026-12-12", ...extra });
    expect(visitorProblems(form({ email: "ana@example.com" }), "2026-12-13")).toEqual({});
    expect(visitorProblems(form({ phone: "(239) 555-0142" }), "2026-12-13")).toEqual({});
    expect(visitorProblems(form({ name: " " }), "2026-12-13")).toMatchObject({ name: VISITOR_MESSAGES.nameMissing, email: VISITOR_MESSAGES.neither });
    expect(visitorProblems(form({ email: "ana@example" }), "2026-12-13").email).toBe(VISITOR_MESSAGES.email);
    expect(visitorProblems(form({ phone: "555-01" }), "2026-12-13").phone).toBe(VISITOR_MESSAGES.phone);
    expect(visitorProblems(form({ email: "a@b.co", date: "" }), "2026-12-13").date).toBe(VISITOR_MESSAGES.dateMissing);
    expect(visitorProblems(form({ email: "a@b.co", date: "2026-02-30" }), "2026-12-13").date).toBe(VISITOR_MESSAGES.dateReal);
    expect(visitorProblems(form({ email: "a@b.co", date: "2026-12-14" }), "2026-12-13").date).toBe(VISITOR_MESSAGES.dateFuture);
  });

  it("reads the date as the calendar day it is, and counts visitors in plain words", () => {
    expect(isRealDate("2026-12-12")).toBe(true);
    expect(isRealDate("12/12/2026")).toBe(false);
    expect(visitDateLabel("2026-12-12")).toBe("Saturday, December 12, 2026");
    expect(visitorCountLine("2026-12-12", 6)).toBe("Saturday, December 12, 2026: 6 visitors");
    expect(visitorCountLine("2026-12-12", 1)).toBe("Saturday, December 12, 2026: 1 visitor");
    expect(cleanVisitor({ name: " Ana ", email: " Ana@Example.COM ", phone: "", date: "2026-12-12" })).toEqual({
      name: "Ana",
      email: "ana@example.com",
      visitedOn: "2026-12-12",
    });
  });

  it("accents aside, a name is the same name; where a match attaches without asking, accents still count", () => {
    expect(sameName("Jose Ruiz", "José Ruiz")).toBe(true);
    expect(sameName("Ruiz, JOSÉ", "jose ruiz")).toBe(true);
    expect(sameName("Jose Ruiz", "José Ruiz", { marks: true })).toBe(false);
    expect(sameName("José Ruiz", "josé ruiz", { marks: true })).toBe(true);
    expect(firstWordMatches("Jose", "José Ruiz")).toBe(true);
  });

  it("a name-only Jose is asked about José; a Jose holding José's email is asked too, never attached silently", async () => {
    const { t, orgA, house, owner } = await setup();
    const jose = await named(t, orgA, { primaryName: "José Ruiz", primaryEmail: "jose@example.com" });
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Jose Ruiz"), nameOnly: true })).toMatchObject({
      outcome: "ask",
      holds: "name",
      candidates: [{ contactId: jose, name: "José Ruiz", detail: "jose@example.com" }],
    });
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Jose Ruiz", "jose@example.com") })).toMatchObject({
      outcome: "ask",
      holds: "email",
      candidates: [{ contactId: jose, name: "José Ruiz" }],
    });
    expect(await t.run((ctx) => ctx.db.query("openHouseVisits").collect())).toHaveLength(0);
  });

  it("a name is the same name whatever the capitals, spacing, punctuation or order, and nothing cleverer", () => {
    expect(sameName("Rosa Delgado", "rosa  DELGADO")).toBe(true);
    expect(sameName("Delgado, Rosa", "Rosa Delgado")).toBe(true);
    expect(sameName("Mary-Jane O'Brien", "mary jane obrien")).toBe(true);
    expect(sameName("Rosa Delgado", "Luis Delgado")).toBe(false);
    expect(sameName("Rosa", "Rosa Delgado")).toBe(false);
    expect(sameName("", "")).toBe(false);
  });

  it("a paper visit is dated midday of the open house day, and never inside the scoring job's last 15 minutes", () => {
    const now = Date.parse("2026-12-13T15:00:00Z");
    expect(new Date(paperVisitStamp("2026-12-12", now)).toISOString()).toBe("2026-12-12T12:00:00.000Z");
    expect(new Date(paperVisitStamp("2026-12-13", now)).toISOString()).toBe("2026-12-13T12:00:00.000Z");
    // Typed in on the morning of the open house itself (or a day ahead in another time zone).
    const morning = Date.parse("2026-12-13T08:00:00Z");
    expect(paperVisitStamp("2026-12-13", morning)).toBe(morning - 16 * 60 * 1000);
    expect(paperVisitStamp("2026-12-14", morning)).toBe(morning - 16 * 60 * 1000);
  });

  it("puts the contacts whose first or last word is the sheet's first word first, and picks none by it", () => {
    expect(firstWordMatches("Ana", "Ana Ruiz")).toBe(true);
    expect(firstWordMatches("ruiz", "Ana Ruiz")).toBe(true);
    expect(firstWordMatches("Ana B.", "Cat Ruiz")).toBe(false);
    expect(firstWordMatches("", "Ana Ruiz")).toBe(false);
  });

  it("has a texting line for every state, never a blank", () => {
    for (const state of VISITOR_TEXTING) expect(VISITOR_TEXTING_LINES[state].length).toBeGreaterThan(10);
  });

  it("while texting is off, says once that nobody can be texted, and under a visitor only what adds to it", () => {
    expect(TEXTING_OFF_LINE).toBe(
      "Nobody on this list can be texted yet. Texting is not switched on, and a visitor has to agree on the online sign-in form, which is not available yet: a tick on paper does not count.",
    );
    expect(visitorTextingLine("askedNot", false, true)).toBe("Asked not to be texted.");
    expect(visitorTextingLine("marketingStopped", false, true)).toBe("Marketing is stopped for them, so texts are off too.");
    expect(visitorTextingLine("agreed", false, true)).toBe("Agreed to texts by form.");
    expect(visitorTextingLine("notAgreed", false, true)).toBeNull();
    expect(visitorTextingLine("removed", false, false)).toBeNull();
    // Nothing about agreeing for a visitor with no phone, whether texting is on or off.
    expect(visitorTextingLine("agreed", false, false)).toBeNull();
    expect(visitorTextingLine("notAgreed", true, false)).toBeNull();
    expect(visitorTextingLine("askedNot", false, false)).toBe("Asked not to be texted.");
    // Texting on: as before.
    for (const state of VISITOR_TEXTING) {
      expect(visitorTextingLine(state, true, state !== "removed")).toBe(VISITOR_TEXTING_LINES[state]);
    }
    expect(visitorTextingLine("removed", true, false)).toBe(VISITOR_TEXTING_LINES.removed);
  });

  it("shows a US phone in one form however it was typed, and anything else as typed", () => {
    for (const typed of ["239 555 0188", "239-555-0188", "(239)555-0188", "239.555.0188", "+1 239 555 0188", "1-239-555-0188", " 2395550188 "]) {
      expect(displayPhone(typed)).toBe("(239) 555-0188");
    }
    for (const typed of ["+44 20 7946 0958", "555 0188", "239 555 01888", "ext 239 555 0188", "+2395550188"]) {
      expect(displayPhone(typed)).toBe(typed);
    }
  });
});

describe("open house visitors: typing in the paper sheet", () => {
  it("a new visitor becomes a contact with the tag and source, and nothing is sent, enrolled, consented or alerted", async () => {
    const { t, orgA, house, owner } = await setup();
    // An active campaign that the page's sign-in would enrol them in, had they ticked the email box there.
    await t.run(async (ctx) => {
      const templateId = await ctx.db.insert("emailTemplates", { organizationId: orgA, name: "Welcome", subject: "Hi", body: "Hi", createdAt: 1 });
      await ctx.db.insert("dripCampaigns", {
        organizationId: orgA, name: "Open House Follow-up", triggerTag: "Open House", isActive: true,
        steps: [{ delayDays: 0, templateId, channel: "email" }], createdAt: 1,
      });
    });
    const result = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana Ruiz", "Ana@Example.com", "(239) 555-0142") });
    expect(result).toMatchObject({ name: "Ana Ruiz", outcome: "new", sheetEmail: null, sheetPhone: null });
    if (result.outcome === "ask") throw new Error("not asked");
    const contact = await t.run((ctx) => ctx.db.get(result.contactId));
    expect(contact).toMatchObject({ primaryName: "Ana Ruiz", primaryEmail: "ana@example.com", primaryPhone: "(239) 555-0142", source: "openHouse", tags: ["Open House"] });
    expect(contact?.smsConsent).toBeUndefined();
    expect(await written(t)).toMatchObject({ consent: 0, enrolments: 0, alerts: 0, activity: 1 });
    const [activity] = await t.run((ctx) => ctx.db.query("contactActivity").collect());
    // Its own kind, dated the open house day, and shown with the address.
    expect(activity).toMatchObject({
      activityType: "open_house_paper_sign_in",
      timestamp: Date.parse("2026-12-12T12:00:00Z"),
      metadata: { address: "7 Egret Court", propertyAddress: "7 Egret Court", visitedOn: "Saturday, December 12, 2026", via: "paper" },
    });
    const list = await owner.query(api.openHouseVisits.list, { propertyId: house });
    expect(list.visitors).toEqual([
      expect.objectContaining({ name: "Ana Ruiz", sheetName: null, email: "ana@example.com", phone: "(239) 555-0142", visitedOn: "2026-12-12", texting: "notAgreed" }),
    ]);
  });

  it("an email that already asked to stop marketing emails stays stopped on the new contact", async () => {
    const { t, orgA, house, owner } = await setup();
    await t.run((ctx) => writeAddress(ctx, orgA, "stopped@example.com", { decision: "stopped", source: "agent" }, { createdAt: 1 }));
    const result = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Bo Lee", "stopped@example.com") });
    if (result.outcome === "ask") throw new Error("not asked");
    expect((await t.run((ctx) => ctx.db.get(result.contactId)))?.unsubscribed).toBe(true);
  });

  it("finds a contact of the same name by email in other capitals, or by the phone written another way, and leaves every detail of theirs as it is", async () => {
    const { t, orgA, house, owner } = await setup();
    const byEmail = await createTestContact(t, orgA, { primaryName: "Cara Diaz", primaryEmail: "cara@example.com", primaryPhone: "239-555-0100", tags: ["Buyer"] });
    const byPhone = await createTestContact(t, orgA, { primaryName: "Dev Shah", primaryEmail: "dev@example.com", primaryPhone: "(239) 555-0199" });
    const before = await t.run(async (ctx) => [await ctx.db.get(byEmail), await ctx.db.get(byPhone)]);

    const one = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("diaz, CARA", "CARA@example.com", "239 555 0111") });
    // The property's first visitor from a held open house: the checklist step ticks too (said once).
    expect(one).toEqual({ contactId: byEmail, name: "Cara Diaz", outcome: "matched", sheetEmail: null, sheetPhone: "239 555 0111", heldTicked: true });
    const two = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Dev Shah", "", "+1 239.555.0199") });
    expect(two).toEqual({ contactId: byPhone, name: "Dev Shah", outcome: "matched", sheetEmail: null, sheetPhone: null });
    const three = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("dev shah", "dev.new@example.com", "2395550199") });
    expect(three).toMatchObject({ contactId: byPhone, outcome: "already" });

    const after = await t.run(async (ctx) => [await ctx.db.get(byEmail), await ctx.db.get(byPhone)]);
    expect(after).toEqual(before);
    expect(await t.run((ctx) => ctx.db.query("contacts").collect())).toHaveLength(2);
    // Typed twice from the same sheet: still one visit each. The sheet's spelling is kept, not shown (same name).
    const { visitors } = await owner.query(api.openHouseVisits.list, { propertyId: house });
    expect(visitors.map((v) => [v.name, v.sheetName]).sort()).toEqual([["Cara Diaz", null], ["Dev Shah", null]]);
  });

  it("keeps the sheet's different phone and email on the visit, shows them while they still differ, and never writes them to the contact", async () => {
    const { t, orgA, house, owner } = await setup();
    const bao = await createTestContact(t, orgA, { primaryName: "Bao Tran", primaryEmail: "bao@example.com", primaryPhone: "239-555-0100" });
    await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Bao Tran", "BAO@example.com", "239 555 0177") });
    const stored = await t.run((ctx) => ctx.db.query("openHouseVisits").collect());
    // Only what differed is kept: the email was the contact's own (other capitals), the phone was not.
    expect(stored[0]).toMatchObject({ sheetPhone: "239 555 0177" });
    expect(stored[0].sheetEmail).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.get(bao))).toMatchObject({ primaryEmail: "bao@example.com", primaryPhone: "239-555-0100" });
    const listed = async () => (await owner.query(api.openHouseVisits.list, { propertyId: house })).visitors[0];
    expect(await listed()).toMatchObject({ name: "Bao Tran", sheetPhone: "239 555 0177", sheetEmail: null });

    // The agent puts the new number on the contact, written another way: the line goes by itself.
    await t.run((ctx) => ctx.db.patch(bao, { primaryPhone: "(239) 555-0177" }));
    expect(await listed()).toMatchObject({ sheetPhone: null, sheetEmail: null });

    // A different email is kept the same way, and goes once the contact holds it.
    const cara = await createTestContact(t, orgA, { primaryName: "Cara Diaz", primaryPhone: "239-555-0200" });
    await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Cara Diaz", "cara.new@example.com", "2395550200") });
    const caraRow = async () => (await owner.query(api.openHouseVisits.list, { propertyId: house })).visitors.find((v) => v.contactId === cara);
    expect(await caraRow()).toMatchObject({ sheetEmail: "cara.new@example.com", sheetPhone: null });
    expect((await t.run((ctx) => ctx.db.get(cara)))?.primaryEmail).toBe("test@example.com");
    await t.run((ctx) => ctx.db.patch(cara, { primaryEmail: "Cara.New@example.com" }));
    expect(await caraRow()).toMatchObject({ sheetEmail: null });

    // A new contact has nothing different to keep.
    await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Eli Moss", "eli@example.com", "239 555 0300") });
    const eli = (await t.run((ctx) => ctx.db.query("openHouseVisits").collect())).at(-1);
    expect(eli?.sheetEmail).toBeUndefined();
    expect(eli?.sheetPhone).toBeUndefined();
  });

  it("a couple sharing one email: the second name is asked about, nothing written until answered, and can be a new contact", async () => {
    const { t, house, owner } = await setup();
    const rosa = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Rosa Delgado", "delgados@example.com", "239-555-0101") });
    if (rosa.outcome === "ask") throw new Error("not asked");
    const before = await written(t);

    const luis = visitor("Luis Delgado", "delgados@example.com", "239-555-0102");
    const asked = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...luis });
    expect(asked).toEqual({
      outcome: "ask",
      sheetName: "Luis Delgado",
      candidates: [{ contactId: rosa.contactId, name: "Rosa Delgado" }],
      holds: "email",
      more: false,
    });
    expect(await written(t)).toEqual(before);

    const added = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...luis, choice: { kind: "new" } });
    expect(added).toMatchObject({ name: "Luis Delgado", outcome: "new" });
    // Typed again: Luis is now found by his own name.
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...luis })).toMatchObject({ name: "Luis Delgado", outcome: "already" });
    const { visitors } = await owner.query(api.openHouseVisits.list, { propertyId: house });
    expect(visitors.map((v) => v.name).sort()).toEqual(["Luis Delgado", "Rosa Delgado"]);
  });

  it("the other order, said to be the same person: the visit goes to that contact and the list shows the name on the sheet", async () => {
    const { t, orgA, house, owner } = await setup();
    const luis = await createTestContact(t, orgA, { primaryName: "Luis Delgado", primaryEmail: "delgados@example.com" });
    const before = await t.run((ctx) => ctx.db.get(luis));
    const rosa = visitor("Rosa Delgado", "delgados@example.com");
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...rosa })).toMatchObject({
      outcome: "ask",
      candidates: [{ contactId: luis, name: "Luis Delgado" }],
    });
    const same = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...rosa, choice: { kind: "same", contactId: luis } });
    expect(same).toMatchObject({ contactId: luis, name: "Luis Delgado", outcome: "matched" });
    expect(await t.run((ctx) => ctx.db.get(luis))).toEqual(before);
    const { visitors } = await owner.query(api.openHouseVisits.list, { propertyId: house });
    expect(visitors).toEqual([expect.objectContaining({ contactId: luis, name: "Luis Delgado", sheetName: "Rosa Delgado" })]);
    // Said again for the same day: already on the list.
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...rosa, choice: { kind: "same", contactId: luis } })).toMatchObject({
      outcome: "already",
    });
  });

  it("a family sharing one phone is asked about the same way, and a contact not holding the email or phone cannot be chosen", async () => {
    const { t, orgA, house, owner } = await setup();
    const mom = await createTestContact(t, orgA, { primaryName: "Ana Ruiz", primaryPhone: "(239) 555-0150" });
    const stranger = await createTestContact(t, orgA, { primaryName: "Someone Else", primaryEmail: "else@example.com" });
    const son = visitor("Teo Ruiz", "", "239.555.0150");
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...son })).toEqual({
      outcome: "ask",
      sheetName: "Teo Ruiz",
      candidates: [{ contactId: mom, name: "Ana Ruiz" }],
      holds: "phone",
      more: false,
    });
    await expect(owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...son, choice: { kind: "same", contactId: stranger } })).rejects.toThrow(
      "That contact no longer has this email or phone number. Add the visitor again.",
    );
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...son, choice: { kind: "new" } })).toMatchObject({ outcome: "new" });
  });

  it("several contacts hold the email: the one with the sheet's name gets the visit, not the newest; with none, every holder is offered", async () => {
    const { t, orgA, house, owner } = await setup();
    const rosa = await createTestContact(t, orgA, { primaryName: "Rosa Delgado", primaryEmail: "delgados@example.com" });
    const luis = await createTestContact(t, orgA, { primaryName: "Luis Delgado", primaryEmail: "delgados@example.com" });
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("ROSA delgado", "delgados@example.com") })).toMatchObject({
      contactId: rosa,
      outcome: "matched",
    });
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Maria Delgado", "delgados@example.com") })).toMatchObject({
      outcome: "ask",
      candidates: [{ contactId: luis, name: "Luis Delgado" }, { contactId: rosa, name: "Rosa Delgado" }],
    });
  });

  it("a family on one email and the sheet says only a first name: every holder is offered, the likelier first, and the right one can be picked", async () => {
    const { t, orgA, house, owner } = await setup();
    const ana = await createTestContact(t, orgA, { primaryName: "Ana Ruiz", primaryEmail: "fam@example.com" });
    const ben = await createTestContact(t, orgA, { primaryName: "Ben Ruiz", primaryEmail: "fam@example.com" });
    const cat = await createTestContact(t, orgA, { primaryName: "Cat Ruiz", primaryEmail: "fam@example.com", primaryPhone: "239-555-0177" });
    const before = await written(t);
    const asked = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana", "fam@example.com", "239 555 0177") });
    expect(asked).toEqual({
      outcome: "ask",
      sheetName: "Ana",
      candidates: [
        { contactId: ana, name: "Ana Ruiz" },
        { contactId: cat, name: "Cat Ruiz" },
        { contactId: ben, name: "Ben Ruiz" },
      ],
      holds: "email",
      more: false,
    });
    expect(await written(t)).toEqual(before);
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana", "fam@example.com"), choice: { kind: "same", contactId: ana } })).toMatchObject({
      contactId: ana,
      outcome: "matched",
    });
    // A holder of the phone only joins the list after the email's holders; "both" when they hold different things.
    const dan = await createTestContact(t, orgA, { primaryName: "Dan Ruiz", primaryPhone: "239-555-0188" });
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Eve", "fam@example.com", "239 555 0188") })).toMatchObject({
      holds: "both",
      candidates: [{ contactId: cat }, { contactId: ben }, { contactId: ana }, { contactId: dan }],
    });
  });

  it("more holders than are read: says there may be more", async () => {
    const { t, orgA, house, owner } = await setup();
    for (let i = 0; i < 26; i++) await createTestContact(t, orgA, { primaryName: `Office ${i}`, primaryEmail: "office@example.com" });
    const asked = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Front Desk", "office@example.com") });
    if (asked.outcome !== "ask") throw new Error("asked");
    expect(asked.candidates).toHaveLength(25);
    expect(asked.more).toBe(true);
  });

  it("a new contact made at an email another contact there stopped starts stopped too", async () => {
    const { t, orgA, house, owner } = await setup();
    await createTestContact(t, orgA, { primaryName: "Rosa Delgado", primaryEmail: "delgados@example.com" });
    await t.run((ctx) => writeAddress(ctx, orgA, "delgados@example.com", { decision: "stopped", source: "agent" }, { createdAt: 1 }));
    const luis = await owner.mutation(api.openHouseVisits.addFromPaper, {
      propertyId: house,
      ...visitor("Luis Delgado", "delgados@example.com"),
      choice: { kind: "new" },
    });
    if (luis.outcome === "ask") throw new Error("not asked");
    expect((await t.run((ctx) => ctx.db.get(luis.contactId)))?.unsubscribed).toBe(true);
  });

  it("a removed contact is not matched: the visitor becomes a new contact", async () => {
    const { t, orgA, house, owner } = await setup();
    await createTestContact(t, orgA, { primaryName: "Gone", primaryEmail: "gone@example.com", deletedAt: 1 });
    const result = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Back Again", "gone@example.com") });
    expect(result.outcome).toBe("new");
  });

  it("the same person at a second open house is a second visit", async () => {
    const { house, owner } = await setup();
    await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana", "ana@example.com", "", "2026-12-05") });
    const again = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana", "ana@example.com", "", "2026-12-12") });
    expect(again.outcome).toBe("matched");
    const { visitors } = await owner.query(api.openHouseVisits.list, { propertyId: house });
    expect(visitors.map((v) => v.visitedOn)).toEqual(["2026-12-12", "2026-12-05"]);
  });

  it("with the agent's say-so, a visitor is added with the name only: a contact with no email or phone, once per open house", async () => {
    const { t, house, owner } = await setup();
    await expect(owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("T. Nguyen") })).rejects.toThrow(VISITOR_MESSAGES.neither);
    const added = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("T. Nguyen"), nameOnly: true });
    expect(added).toMatchObject({ name: "T. Nguyen", outcome: "new" });
    if (added.outcome === "ask") throw new Error("not asked");
    const contact = await t.run((ctx) => ctx.db.get(added.contactId));
    expect(contact).toMatchObject({ primaryName: "T. Nguyen", source: "openHouse", tags: ["Open House"] });
    expect(contact?.primaryEmail).toBeUndefined();
    expect(contact?.primaryPhone).toBeUndefined();
    // Typed twice for the same open house: already on the list (a name alone cannot tell people apart across days).
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("t nguyen"), nameOnly: true })).toMatchObject({
      contactId: added.contactId,
      outcome: "already",
    });
    // nameOnly never lets a half-typed email through.
    await expect(owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("T. Nguyen", "tn@"), nameOnly: true })).rejects.toThrow(
      VISITOR_MESSAGES.email,
    );
    expect(VISITOR_MESSAGES.email).toBe("That email does not look complete. Check the sheet, or clear it: a visitor can be added with a phone, or with the name only.");
    const { visitors } = await owner.query(api.openHouseVisits.list, { propertyId: house });
    expect(visitors).toEqual([expect.objectContaining({ name: "T. Nguyen", email: null, phone: null, sheetName: null })]);
  });

  it("a name-only line whose name is a contact's is asked about, never matched or duplicated silently", async () => {
    const { t, orgA, house, owner } = await setup();
    const helen = await named(t, orgA, { primaryName: "Helen Parks", primaryEmail: "helen@example.com" });
    const other = await named(t, orgA, { primaryName: "HELEN PARKS", primaryPhone: "2395550144" });
    await t.run((ctx) => ctx.db.patch(other, { primaryEmail: undefined }));
    await named(t, orgA, { primaryName: "Helen Parker", primaryEmail: "hp@example.com" });
    const before = await written(t);
    const asked = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Parks, Helen"), nameOnly: true });
    expect(asked).toEqual({
      outcome: "ask",
      sheetName: "Parks, Helen",
      holds: "name",
      more: false,
      candidates: [
        { contactId: helen, name: "Helen Parks", detail: "helen@example.com" },
        { contactId: other, name: "HELEN PARKS", detail: "(239) 555-0144" },
      ],
    });
    // Nothing written until the agent answers.
    expect(await written(t)).toEqual(before);
    // "Same person": the visit goes to the one picked.
    expect(
      await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Parks, Helen"), nameOnly: true, choice: { kind: "same", contactId: other } }),
    ).toMatchObject({ contactId: other, outcome: "matched" });
    // "New": a new contact, as asked.
    const made = await owner.mutation(api.openHouseVisits.addFromPaper, {
      propertyId: house,
      ...visitor("Helen Parks", "", "", "2026-12-05"),
      nameOnly: true,
      choice: { kind: "new" },
    });
    expect(made).toMatchObject({ outcome: "new" });
    expect(await t.run((ctx) => ctx.db.query("contacts").collect())).toHaveLength(4);
    // A contact not going by the name cannot be picked for a name-only line.
    const parker = (await t.run((ctx) => ctx.db.query("contacts").collect())).find((c) => c.primaryName === "Helen Parker")!;
    await expect(
      owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Helen Parks"), nameOnly: true, choice: { kind: "same", contactId: parker._id } }),
    ).rejects.toThrow("That contact no longer goes by this name. Add the visitor again.");
  });

  it("a name-only line with many contacts of that name offers three and says there are more", async () => {
    const { t, orgA, orgB, house, owner } = await setup();
    for (let at = 0; at < 5; at++) await named(t, orgA, { primaryName: "Ana Ruiz", primaryEmail: `ana${at}@example.com` });
    await named(t, orgB, { primaryName: "Ana Ruiz", primaryEmail: "elsewhere@example.com" });
    const asked = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana Ruiz"), nameOnly: true });
    if (asked.outcome !== "ask") throw new Error("not asked");
    expect(asked.candidates).toHaveLength(3);
    expect(asked.more).toBe(true);
    // Another workspace's contact of the name is never offered, and nothing was added.
    expect(JSON.stringify(asked.candidates)).not.toContain("elsewhere@example.com");
    const { visitors } = await owner.query(api.openHouseVisits.list, { propertyId: house });
    expect(visitors).toHaveLength(0);
  });

  it("refuses what the screen refuses, in the same words", async () => {
    const { house, owner } = await setup();
    await expect(owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("No Way") })).rejects.toThrow(VISITOR_MESSAGES.neither);
    await expect(owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana", "ana@x") })).rejects.toThrow(VISITOR_MESSAGES.email);
    await expect(owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana", "a@b.co", "", "2026-12-20") })).rejects.toThrow(VISITOR_MESSAGES.dateFuture);
  });

  it("a property holds up to the limit; at the limit, someone typed again is still 'already on the list'", async () => {
    const { t, orgA, house, owner } = await setup();
    const contact = await createTestContact(t, orgA, { primaryName: "Full House", primaryEmail: "full@example.com" });
    await t.run(async (ctx) => {
      for (let i = 0; i < OPEN_HOUSE_VISITS_MAX; i++) {
        await ctx.db.insert("openHouseVisits", {
          organizationId: orgA, propertyId: house, contactId: contact, visitedOn: "2026-12-05", sheetName: "Full House", enteredBy: "x", createdAt: i,
        });
      }
    });
    await expect(owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("One More", "more@example.com") })).rejects.toThrow(
      `A property holds up to ${OPEN_HOUSE_VISITS_MAX} visitors. Remove one to add another.`,
    );
    expect(await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Full House", "full@example.com", "", "2026-12-05") })).toMatchObject({
      outcome: "already",
    });
    const list = await owner.query(api.openHouseVisits.list, { propertyId: house });
    expect(list.visitors).toHaveLength(OPEN_HOUSE_VISITS_MAX);
    expect(list.full).toBe(true);
  });
});

describe("open house visitors: never scored, never an alert", () => {
  it("after the scoring job runs, a new and a matched contact are exactly as they were, and there are no alerts", async () => {
    const { t, orgA, house, owner } = await setup();
    // A contact the job would count 15 for, and tell the agent about, if it looked at them again: three visits signed
    // in on the page last week, a count not yet brought up to date.
    const known = await createTestContact(t, orgA, { primaryName: "Known Buyer", primaryEmail: "known@example.com" });
    await t.run(async (ctx) => {
      for (const daysAgo of [3, 4, 5]) {
        await ctx.db.insert("contactActivity", {
          organizationId: orgA, contactId: known, activityType: "open_house_visit", timestamp: Date.now() - daysAgo * 86_400_000,
        });
      }
    });
    const fresh = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("New Person", "new@example.com") });
    if (fresh.outcome === "ask") throw new Error("not asked");
    // Three sheets typed in: three paper visits for the known buyer (today's included).
    for (const day of ["2026-12-06", "2026-12-12", "2026-12-13"]) {
      await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Known Buyer", "known@example.com", "", day) });
    }
    const before = await t.run(async (ctx) => [await ctx.db.get(known), await ctx.db.get(fresh.contactId)]);

    await t.mutation(internal.scoring.processRecentActivity, {});

    expect(await t.run(async (ctx) => [await ctx.db.get(known), await ctx.db.get(fresh.contactId)])).toEqual(before);
    expect(await t.run((ctx) => ctx.db.query("alerts").collect())).toHaveLength(0);
    // Were a score ever worked out again, a paper visit counts for nothing.
    expect(await t.mutation(internal.scoring.recalculateScore, { contactId: fresh.contactId })).toBe(0);
  });

  it("by contrast, a visit signed in on the page just now is still scored as before", async () => {
    const { t, orgA } = await setup();
    const scanned = await createTestContact(t, orgA, { primaryName: "Page Visitor", primaryEmail: "page@example.com" });
    await t.run((ctx) => ctx.db.insert("contactActivity", { organizationId: orgA, contactId: scanned, activityType: "open_house_visit", timestamp: Date.now() }));
    await t.mutation(internal.scoring.processRecentActivity, {});
    expect((await t.run((ctx) => ctx.db.get(scanned)))?.behavioralScore).toBe(5);
  });
});

describe("open house visitors: who may see and change them", () => {
  it("another workspace can neither read nor add to this property, and a removed contact shows as removed", async () => {
    const { t, house, other, owner, stranger } = await setup();
    const added = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana", "ana@example.com") });
    if (added.outcome === "ask") throw new Error("not asked");
    await expect(stranger.query(api.openHouseVisits.list, { propertyId: house })).rejects.toThrow("Property not found");
    await expect(stranger.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("X", "x@example.com") })).rejects.toThrow("Property not found");
    await expect(owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: other, ...visitor("X", "x@example.com") })).rejects.toThrow("Property not found");
    const [visit] = await t.run((ctx) => ctx.db.query("openHouseVisits").collect());
    await expect(stranger.mutation(api.openHouseVisits.remove, { id: visit._id })).rejects.toThrow("This visitor is no longer on the list.");
    await t.run((ctx) => ctx.db.patch(added.contactId, { deletedAt: 5 }));
    expect((await owner.query(api.openHouseVisits.list, { propertyId: house })).visitors[0]).toMatchObject({
      name: "Removed contact", sheetName: null, contactId: null, email: null, phone: null, texting: "removed",
    });
  });

  it("a member who may not edit reads the list but cannot add or remove", async () => {
    const { t, house, owner, helper } = await setup();
    await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana", "ana@example.com") });
    expect((await helper.query(api.openHouseVisits.list, { propertyId: house })).visitors).toHaveLength(1);
    await expect(helper.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("X", "x@example.com") })).rejects.toThrow();
    const [visit] = await t.run((ctx) => ctx.db.query("openHouseVisits").collect());
    await expect(helper.mutation(api.openHouseVisits.remove, { id: visit._id })).rejects.toThrow();
  });

  it("removing a visit keeps the contact", async () => {
    const { t, house, owner } = await setup();
    const added = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana", "ana@example.com") });
    if (added.outcome === "ask") throw new Error("not asked");
    const [visit] = await t.run((ctx) => ctx.db.query("openHouseVisits").collect());
    await owner.mutation(api.openHouseVisits.remove, { id: visit._id });
    expect((await owner.query(api.openHouseVisits.list, { propertyId: house })).visitors).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.get(added.contactId))).not.toBeNull();
  });

  it("says for every visitor whether they can be texted, in the order of the texting rules", async () => {
    const { t, orgA, house, owner } = await setup();
    const made = async (name: string, patch: Record<string, unknown>) => {
      const id = await createTestContact(t, orgA, { primaryName: name, primaryEmail: `${name.toLowerCase()}@example.com` });
      await t.run((ctx) => ctx.db.patch(id, patch));
      await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor(name, `${name.toLowerCase()}@example.com`) });
    };
    await made("Agreed", { smsConsent: "granted" });
    await made("Refused", { smsConsent: "revoked" });
    await made("Stopped", { smsConsent: "granted", unsubscribed: true });
    await made("Never", {});
    const listed = () => owner.query(api.openHouseVisits.list, { propertyId: house });
    const states = async () => Object.fromEntries((await listed()).visitors.map((v) => [v.name, v.texting]));
    expect(await states()).toEqual({ Agreed: "agreed", Refused: "askedNot", Stopped: "marketingStopped", Never: "notAgreed" });
    // Whether the workspace can text at all is said once, for the whole list.
    expect((await listed()).textingSetUp).toBe(false);
    await t.run((ctx) => ctx.db.patch(orgA, { twilio10dlcStatus: "approved" }));
    expect((await listed()).textingSetUp).toBe(true);
  });

  it("never says agreed for someone whose number asked to stop on another contact", async () => {
    const { t, orgA, house, owner } = await setup();
    for (const name of ["First", "Second"]) {
      const id = await createTestContact(t, orgA, { primaryName: name, primaryEmail: `${name.toLowerCase()}@example.com`, primaryPhone: "239-555-0150" });
      await t.run((ctx) => ctx.db.patch(id, { smsConsent: "granted" }));
      await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor(name, `${name.toLowerCase()}@example.com`) });
      if (name === "First") await owner.mutation(api.consent.stopTexting, { contactId: id });
    }
    const list = await owner.query(api.openHouseVisits.list, { propertyId: house });
    expect(Object.fromEntries(list.visitors.map((one) => [one.name, one.texting]))).toEqual({ First: "askedNot", Second: "askedNot" });
  });
});

describe("open house visitors: \"First open house held\" ticks itself, once", () => {
  const steps = async (base: Awaited<ReturnType<typeof setup>>) => (await base.t.run((ctx) => ctx.db.get(base.house)))!.completedSteps ?? [];
  const add = (base: Awaited<ReturnType<typeof setup>>, name: string, visitedOn: string, today?: string) =>
    base.owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: base.house, ...visitor(name, "", "", visitedOn), nameOnly: true, ...(today ? { today } : {}) });

  it("the first visitor from a past open house ticks it, and says so; a second visitor does not tick it again", async () => {
    const base = await setup();
    expect(await add(base, "Ana Ruiz", "2026-12-12")).toMatchObject({ outcome: "new", heldTicked: true });
    expect(await steps(base)).toEqual([OPEN_HOUSE_HELD_STEP]);
    // Unticked by the agent: later visitors leave it as the agent set it.
    await base.owner.mutation(api.properties.setStepDone, { id: base.house, key: OPEN_HOUSE_HELD_STEP, done: false });
    expect(await add(base, "Bo Lee", "2026-12-12")).not.toHaveProperty("heldTicked");
    expect(await add(base, "Cy Dunn", "2026-12-06")).not.toHaveProperty("heldTicked");
    expect(await steps(base)).toEqual([]);
  });

  it("today counts on the agent's calendar; a day still to come never ticks it, and a later held one does", async () => {
    // 15:00 UTC on December 13 is still the 13th in Florida.
    const base = await setup();
    expect(await add(base, "Ana Ruiz", "2026-12-14", "2026-12-13")).not.toHaveProperty("heldTicked");
    expect(await steps(base)).toEqual([]);
    expect(await add(base, "Bo Lee", "2026-12-13", "2026-12-13")).toMatchObject({ heldTicked: true });
    expect(await steps(base)).toEqual([OPEN_HOUSE_HELD_STEP]);
  });

  it("before seven on a winter morning in Florida (eight in summer) the day has not come: nothing is ticked, and after an untick nothing ticks it again", async () => {
    const base = await setup();
    vi.setSystemTime(new Date("2026-12-13T11:00:00Z"));
    expect(await add(base, "Ana Ruiz", "2026-12-13", "2026-12-13")).not.toHaveProperty("heldTicked");
    vi.setSystemTime(new Date("2026-12-13T18:00:00Z"));
    expect(await add(base, "Bo Lee", "2026-12-13", "2026-12-13")).toMatchObject({ heldTicked: true });
    await base.owner.mutation(api.properties.setStepDone, { id: base.house, key: OPEN_HOUSE_HELD_STEP, done: false });
    expect(await add(base, "Cy Dunn", "2026-12-13", "2026-12-13")).not.toHaveProperty("heldTicked");
    expect(await steps(base)).toEqual([]);
  });

  it("already ticked by hand: left as it is, and nothing said; other steps are kept", async () => {
    const base = await setup();
    await base.t.run((ctx) => ctx.db.patch(base.house, { completedSteps: ["mls_entered", OPEN_HOUSE_HELD_STEP] }));
    expect(await add(base, "Ana Ruiz", "2026-12-12")).not.toHaveProperty("heldTicked");
    expect(await steps(base)).toEqual(["mls_entered", OPEN_HOUSE_HELD_STEP]);
    const fresh = await setup();
    await fresh.t.run((ctx) => ctx.db.patch(fresh.house, { completedSteps: ["mls_entered"] }));
    await add(fresh, "Ana Ruiz", "2026-12-12");
    expect(await steps(fresh)).toEqual(["mls_entered", OPEN_HOUSE_HELD_STEP]);
  });

  it("a question back ticks nothing; nor does adding to another workspace's property", async () => {
    const other = await setup();
    await expect(
      other.owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: other.other, ...visitor("Ana Ruiz", "", "", "2026-12-12"), nameOnly: true }),
    ).rejects.toThrow("Property not found");
    expect((await other.t.run((ctx) => ctx.db.get(other.other)))!.completedSteps ?? []).toEqual([]);
    await named(other.t, other.orgA, { primaryName: "Ana Ruiz" });
    expect(await add(other, "Ana Ruiz", "2026-12-12")).toMatchObject({ outcome: "ask" });
    expect(await steps(other)).toEqual([]);
  });

  it("only on a Live property, where the checklist has the step: other stages tick nothing and say nothing", async () => {
    for (const stage of ["prospect", "prep", "marketing", "under_contract", "closed"]) {
      const base = await setup();
      await base.t.run((ctx) => ctx.db.patch(base.house, { stage } as never));
      expect(await add(base, "Ana Ruiz", "2026-12-12")).not.toHaveProperty("heldTicked");
      expect(await steps(base)).toEqual([]);
    }
  });

  it("with every held visitor removed after an untick, the next one ticks it again, and says so", async () => {
    const base = await setup();
    const first = await add(base, "Ana Ruiz", "2026-12-12");
    await base.owner.mutation(api.properties.setStepDone, { id: base.house, key: OPEN_HOUSE_HELD_STEP, done: false });
    const visit = await base.t.run(async (ctx) => (await ctx.db.query("openHouseVisits").collect()).find((each) => each.contactId === (first as { contactId: Id<"contacts"> }).contactId)!);
    await base.owner.mutation(api.openHouseVisits.remove, { id: visit._id });
    expect(await add(base, "Bo Lee", "2026-12-12")).toMatchObject({ heldTicked: true });
    expect(await steps(base)).toEqual([OPEN_HOUSE_HELD_STEP]);
  });

  it("the agent's today is trusted only within what a real clock can say", () => {
    const now = Date.parse("2026-12-13T15:00:00Z");
    expect(agentToday("2026-12-13", now)).toBe("2026-12-13");
    expect(agentToday("2026-12-14", now)).toBe("2026-12-14");
    // Further than any time zone: the earliest today anywhere instead.
    expect(agentToday("2026-12-20", now)).toBe("2026-12-13");
    expect(agentToday("2027-12-13", now)).toBe("2026-12-13");
    expect(agentToday("2026-12-11", now)).toBe("2026-12-13");
    expect(agentToday("soon", now)).toBe("2026-12-13");
    expect(agentToday(undefined, Date.parse("2026-12-14T03:00:00Z"))).toBe("2026-12-13");
  });
});

describe("A14: a contact's open house visits, for their page", () => {
  async function twoVisits() {
    const base = await setup();
    const { t, orgA, owner, house } = base;
    const second = await t.run((ctx) =>
      ctx.db.insert("properties", {
        organizationId: orgA, address: "48 Heron Lane", stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, createdAt: 1,
      } as never),
    ) as Id<"properties">;
    const first = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: house, ...visitor("Ana Ruiz", "ana@example.com") });
    if (first.outcome === "ask") throw new Error("not asked");
    const again = await owner.mutation(api.openHouseVisits.addFromPaper, { propertyId: second, ...visitor("Ana Ruiz", "ana@example.com", "", "2026-12-13") });
    if (again.outcome === "ask") throw new Error("not asked");
    expect(again.contactId).toBe(first.contactId);
    return { ...base, second, contactId: first.contactId };
  }

  it("lists each house and day, newest first, for anyone in the workspace (a viewer too)", async () => {
    const { owner, helper, contactId, house, second } = await twoVisits();
    const found = await owner.query(api.openHouseVisits.forContact, { contactId });
    expect(found.more).toBe(false);
    expect(found.visits.map(({ propertyId, address, archived, visitedOn, day }) => ({ propertyId, address, archived, visitedOn, day }))).toEqual([
      { propertyId: second, address: "48 Heron Lane", archived: false, visitedOn: "2026-12-13", day: "Sunday, December 13, 2026" },
      { propertyId: house, address: "7 Egret Court", archived: false, visitedOn: "2026-12-12", day: "Saturday, December 12, 2026" },
    ]);
    expect(await helper.query(api.openHouseVisits.forContact, { contactId })).toEqual(found);
  });

  it("never shows another workspace's contact or visits", async () => {
    const { stranger, owner, contactId, t, orgB, other } = await twoVisits();
    expect(await stranger.query(api.openHouseVisits.forContact, { contactId })).toEqual({ visits: [], more: false });
    // Their own contact's visit is theirs to see, and ours is not shown to them, nor theirs to us.
    const theirs = await named(t, orgB, { primaryName: "Bo Lee" });
    await t.run((ctx) =>
      ctx.db.insert("openHouseVisits", { organizationId: orgB, propertyId: other, contactId: theirs, visitedOn: "2026-12-12", sheetName: "Bo Lee", enteredBy: "user_b", createdAt: 1 }),
    );
    expect((await stranger.query(api.openHouseVisits.forContact, { contactId: theirs })).visits.map((visit) => visit.address)).toEqual(["9 Bay St"]);
    expect(await owner.query(api.openHouseVisits.forContact, { contactId: theirs })).toEqual({ visits: [], more: false });
  });

  it("a visit taken off the list goes; an archived house's stays and says so; a deleted house's visits go with it", async () => {
    const { owner, t, contactId, house } = await twoVisits();
    const [onSecond] = (await owner.query(api.openHouseVisits.forContact, { contactId })).visits;
    await owner.mutation(api.openHouseVisits.remove, { id: onSecond._id as Id<"openHouseVisits"> });
    expect((await owner.query(api.openHouseVisits.forContact, { contactId })).visits.map((visit) => visit.propertyId)).toEqual([house]);
    await t.run((ctx) => ctx.db.patch(house, { archivedAt: 5 }));
    expect((await owner.query(api.openHouseVisits.forContact, { contactId })).visits[0].archived).toBe(true);
    expect(await owner.mutation(api.propertyRemove.remove, { id: house })).toEqual({ ok: true });
    expect((await owner.query(api.openHouseVisits.forContact, { contactId })).visits).toEqual([]);
  });

  it("nothing for a removed contact", async () => {
    const { owner, contactId } = await twoVisits();
    await owner.mutation(api.contacts.remove, { id: contactId });
    expect(await owner.query(api.openHouseVisits.forContact, { contactId })).toEqual({ visits: [], more: false });
  });

  it(`reads at most ${CONTACT_VISITS_SHOWN} + 1 and says when there are more`, async () => {
    const { owner, t, orgA, house, contactId } = await twoVisits();
    await t.run(async (ctx) => {
      for (let day = 1; day <= CONTACT_VISITS_SHOWN; day++) {
        await ctx.db.insert("openHouseVisits", {
          organizationId: orgA, propertyId: house, contactId, visitedOn: `2026-11-${String(day).padStart(2, "0")}`, sheetName: "Ana Ruiz", enteredBy: "x", createdAt: day,
        });
      }
    });
    const found = await owner.query(api.openHouseVisits.forContact, { contactId });
    expect(found.visits).toHaveLength(CONTACT_VISITS_SHOWN);
    expect(found.more).toBe(true);
    expect(found.visits[0].visitedOn).toBe("2026-12-13");
  });
});
