import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import { serverMessage } from "../../src/lib/server-message";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { DEAL_MESSAGES, PEOPLE_MAX } from "../lib/deals";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * The other people on a deal (co-buyer, lender, title company, the other side's agent…): kept by deal, in the deal's
 * own workspace only, changed only by someone who can edit, told in the timeline without a phone number or an email
 * address, and sent nothing.
 */

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const a = t.withIdentity(makeIdentity("org_a"));
  const b = t.withIdentity(makeIdentity("org_b", "user_b"));
  const dana = await createTestContact(t, orgA, { primaryName: "Dana Buyer" });
  const lee = await createTestContact(t, orgA, { primaryName: "Lee Lender", primaryPhone: "(239) 555-0142", primaryEmail: "lee@bank.test" });
  const bea = await createTestContact(t, orgB, { primaryName: "Bea B", primaryPhone: "239 555 0100", primaryEmail: "bea@b.test" });
  const deal = await a.mutation(api.transactions.create, { contactId: dana, propertyAddress: "1 A St", type: "buyer" });
  const dealB = await b.mutation(api.transactions.create, { contactId: bea, propertyAddress: "9 B St", type: "seller" });
  return { t, orgA, orgB, a, b, dana, lee, bea, deal, dealB };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const people = (s: Setup, transactionId: Id<"transactions"> = s.deal) => s.a.query(api.dealPeople.list, { transactionId });
const timeline = async (s: Setup) => ((await s.a.query(api.transactions.get, { id: s.deal }))?.timeline ?? []).map((event) => event.details).slice(1);
/** What a person would read for a refusal, as the browser gets it from a live backend. */
const said = (work: Promise<unknown>) =>
  work.then(
    () => "not refused",
    (error: unknown) => {
      const live = error instanceof ConvexError ? Object.assign(new ConvexError(error.data), { message: "Server Error" }) : new Error("Server Error");
      return serverMessage(live, "fallback");
    },
  );
const as = (person: { role: string; roleWords?: string | null; name: string; phone?: string | null; email?: string | null }) => ({
  role: person.role as "lender",
  roleWords: person.roleWords ?? null,
  name: person.name,
  phone: person.phone ?? null,
  email: person.email ?? null,
});

describe("the other people on a deal", () => {
  it("are added, listed in the order added, changed and removed, each told in the timeline without a phone or email", async () => {
    const s = await setup();
    const jo = await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: " Jo Smith ", phone: "(239) 555-0199", email: "jo@bank.test" });
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "other", roleWords: "Appraiser", name: "Al Price" });
    expect(await people(s)).toMatchObject([
      { _id: jo, role: "lender", name: "Jo Smith", phone: "(239) 555-0199", email: "jo@bank.test" },
      { role: "other", roleWords: "Appraiser", name: "Al Price" },
    ]);
    const [first] = await people(s);
    await s.a.mutation(api.dealPeople.change, { personId: jo, expected: as(first), phone: "239-555-0100", email: "" });
    expect((await people(s))[0]).toMatchObject({ name: "Jo Smith", phone: "239-555-0100" });
    expect((await people(s))[0].email).toBeUndefined();
    // Nothing different: nothing written, nothing told.
    const [same] = await people(s);
    await s.a.mutation(api.dealPeople.change, { personId: jo, expected: as(same), name: "Jo Smith" });
    await s.a.mutation(api.dealPeople.remove, { personId: jo });
    expect((await people(s)).map((one) => one.name)).toEqual(["Al Price"]);
    const told = await timeline(s);
    expect(told).toEqual(["Added Jo Smith (Lender)", "Added Al Price (Appraiser)", "Changed Jo Smith (Lender): phone, email", "Removed Jo Smith (Lender)"]);
    expect(told.join(" ")).not.toMatch(/555|@/);
  });

  it("of one workspace are never seen or touched from another, by the deal or by the person", async () => {
    const s = await setup();
    const jo = await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: "Jo Smith" });
    const [shown] = await people(s);
    expect(await s.b.query(api.dealPeople.list, { transactionId: s.deal })).toEqual([]);
    expect(await said(s.b.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: "Mallory" }))).toBe(DEAL_MESSAGES.notFound);
    expect(await said(s.b.mutation(api.dealPeople.change, { personId: jo, expected: as(shown), name: "Mallory" }))).toBe(DEAL_MESSAGES.personNotFound);
    expect(await said(s.b.mutation(api.dealPeople.remove, { personId: jo }))).toBe(DEAL_MESSAGES.personNotFound);
    // Nor the other way: A's own deal list never shows B's.
    await s.b.mutation(api.dealPeople.add, { transactionId: s.dealB, role: "title", name: "Bob Title" });
    expect(await people(s, s.dealB)).toEqual([]);
    expect((await people(s)).map((one) => one.name)).toEqual(["Jo Smith"]);
  });

  it("can be picked from the contacts: their name, phone and email fill what was left empty, and the link is kept", async () => {
    const s = await setup();
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", contactId: s.lee });
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "co_buyer", contactId: s.lee, name: "Lee L.", email: "other@x.test" });
    expect(await people(s)).toMatchObject([
      { name: "Lee Lender", phone: "(239) 555-0142", email: "lee@bank.test", contactId: s.lee },
      { name: "Lee L.", phone: "(239) 555-0142", email: "other@x.test", contactId: s.lee },
    ]);
    // Another workspace's contact is not found; one deleted is said to be gone.
    expect(await said(s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", contactId: s.bea }))).toBe("Contact not found");
    await s.t.run((ctx) => ctx.db.patch(s.dana, { deletedAt: 1 }));
    expect(await said(s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", contactId: s.dana }))).toBe(DEAL_MESSAGES.contactGone);
    expect(await people(s)).toHaveLength(2);
  });

  it("keep their details when their contact is deleted or removed later, with no link and no error", async () => {
    const s = await setup();
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", contactId: s.lee });
    await s.t.run((ctx) => ctx.db.patch(s.lee, { deletedAt: 1 }));
    const [soft] = await people(s);
    expect(soft).toMatchObject({ name: "Lee Lender", phone: "(239) 555-0142" });
    expect(soft.contactId).toBeUndefined();
    // Gone altogether (merged into another, say): the same.
    await s.t.run((ctx) => ctx.db.delete(s.lee));
    const [hard] = await people(s);
    expect(hard).toMatchObject({ name: "Lee Lender" });
    expect(hard.contactId).toBeUndefined();
  });

  it("are seen by someone who can only look, who can change nothing", async () => {
    const s = await setup();
    const jo = await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: "Jo Smith" });
    await s.t.run((ctx) => ctx.db.insert("users", { organizationId: s.orgA, clerkUserId: "looker", role: "assistant", email: "l@example.test", name: "L", createdAt: 1 }));
    const look = s.t.withIdentity(makeIdentity("org_a", "looker"));
    const [shown] = await look.query(api.dealPeople.list, { transactionId: s.deal });
    expect(shown.name).toBe("Jo Smith");
    await expect(look.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: "X" })).rejects.toThrow();
    await expect(look.mutation(api.dealPeople.change, { personId: jo, expected: as(shown), name: "X" })).rejects.toThrow();
    await expect(look.mutation(api.dealPeople.remove, { personId: jo })).rejects.toThrow();
    expect((await people(s)).map((one) => one.name)).toEqual(["Jo Smith"]);
  });

  it("refuse what does not fit, each in its own words, and keep nothing of it", async () => {
    const s = await setup();
    const add = (more: Record<string, string>) => said(s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: "Jo", ...more }));
    expect(await add({ name: "  " })).toBe(DEAL_MESSAGES.personNameMissing);
    expect(await add({ name: "x".repeat(121) })).toBe(DEAL_MESSAGES.personNameLong);
    expect(await add({ role: "other" })).toBe(DEAL_MESSAGES.personRoleWordsMissing);
    expect(await add({ role: "other", roleWords: "x".repeat(61) })).toBe(DEAL_MESSAGES.personRoleWordsLong);
    expect(await add({ phone: "call me" })).toBe(DEAL_MESSAGES.personPhone);
    expect(await add({ phone: "555-01" })).toBe(DEAL_MESSAGES.personPhone);
    // 8 or 9 digits is a number cut short: 7 (no area code) or 10 and more only.
    expect(await add({ phone: "(239) 555-01" })).toBe(DEAL_MESSAGES.personPhone);
    expect(await add({ phone: "239 555 014" })).toBe(DEAL_MESSAGES.personPhone);
    expect(DEAL_MESSAGES.personPhone).toMatch(/7 digits, or 10 or more/);
    expect(await add({ company: "x".repeat(121) })).toBe(DEAL_MESSAGES.personCompanyLong);
    expect(await add({ company: "Gulf\nShore" })).toBe(DEAL_MESSAGES.personCompanyLine);
    // 41 characters once trimmed.
    expect(await add({ phone: "1 ".repeat(21) })).toBe(DEAL_MESSAGES.personPhone);
    expect(await add({ email: "jo at bank" })).toBe(DEAL_MESSAGES.personEmail);
    expect(await add({ email: `${"x".repeat(250)}@b.test` })).toBe(DEAL_MESSAGES.personEmail);
    // Nothing that would break a tap to call or a tap to write, nor a timeline line.
    expect(await add({ phone: "javascript:alert(1)" })).toBe(DEAL_MESSAGES.personPhone);
    expect(await add({ phone: "239 555\n0142" })).toBe(DEAL_MESSAGES.personPhone);
    expect(await add({ phone: "239\t555 0142" })).toBe(DEAL_MESSAGES.personPhone);
    expect(await add({ email: "a@b@c.test" })).toBe(DEAL_MESSAGES.personEmail);
    expect(await add({ email: "jo@bank.test\nbcc:x@y.test" })).toBe(DEAL_MESSAGES.personEmail);
    for (const odd of ["victim?subject=Wire&body=Send-it@bank.test", "jo%40x@bank.test", "jo#1@bank.test", "jo@bank.test,mal@x.test", "jo@bank.test;mal@x.test"]) {
      expect(await add({ email: odd })).toBe(DEAL_MESSAGES.personEmail);
    }
    expect(await add({ name: "Jo\nSmith" })).toBe(DEAL_MESSAGES.personNameLine);
    expect(await add({ role: "other", roleWords: "Apprai\nser" })).toBe(DEAL_MESSAGES.personRoleWordsLine);
    expect(await people(s)).toEqual([]);
    for (let n = 0; n < PEOPLE_MAX; n++) await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "other", roleWords: "Helper", name: `P${n}` });
    expect(await add({})).toBe(DEAL_MESSAGES.peopleFull);
    expect(await people(s)).toHaveLength(PEOPLE_MAX);
  });

  it("changed over what someone else saved meanwhile is refused, and nothing changes", async () => {
    const s = await setup();
    const jo = await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: "Jo Smith", phone: "239-555-0100" });
    const [shown] = await people(s);
    await s.a.mutation(api.dealPeople.change, { personId: jo, expected: as(shown), phone: "239-555-0111" });
    expect(await said(s.a.mutation(api.dealPeople.change, { personId: jo, expected: as(shown), phone: "239-555-0122" }))).toBe(DEAL_MESSAGES.personCrossed);
    expect((await people(s))[0].phone).toBe("239-555-0111");
    // One removed meanwhile is said to be gone.
    await s.a.mutation(api.dealPeople.remove, { personId: jo });
    expect(await said(s.a.mutation(api.dealPeople.change, { personId: jo, expected: as(shown), name: "Jo" }))).toBe(DEAL_MESSAGES.personNotFound);
  });

  it("on a row hung on another workspace's deal, or of another workspace, are not listed and not touched", async () => {
    const s = await setup();
    const { stray, foreign } = await s.t.run(async (ctx) => ({
      stray: await ctx.db.insert("transactionPeople", { organizationId: s.orgA, transactionId: s.dealB, role: "lender", name: "Stray", order: 0, createdAt: 1 }),
      foreign: await ctx.db.insert("transactionPeople", { organizationId: s.orgB, transactionId: s.deal, role: "lender", name: "Foreign", order: 0, createdAt: 1 }),
    }));
    expect(await people(s)).toEqual([]);
    expect(await people(s, s.dealB)).toEqual([]);
    expect(await s.b.query(api.dealPeople.list, { transactionId: s.dealB })).toEqual([]);
    const was = { role: "lender" as const, roleWords: null, name: "Stray", phone: null, email: null };
    expect(await said(s.a.mutation(api.dealPeople.remove, { personId: stray }))).toBe(DEAL_MESSAGES.personNotFound);
    expect(await said(s.a.mutation(api.dealPeople.change, { personId: stray, expected: was, name: "X" }))).toBe(DEAL_MESSAGES.personNotFound);
    expect(await said(s.a.mutation(api.dealPeople.remove, { personId: foreign }))).toBe(DEAL_MESSAGES.personNotFound);
    expect(await said(s.b.mutation(api.dealPeople.remove, { personId: foreign }))).toBe(DEAL_MESSAGES.personNotFound);
    // A wrong `expected` from another workspace is told the person is not there, not that it changed meanwhile.
    const jo = await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: "Jo Smith" });
    expect(await said(s.b.mutation(api.dealPeople.change, { personId: jo, expected: { ...was, name: "wrong" }, name: "X" }))).toBe(
      DEAL_MESSAGES.personNotFound,
    );
  });

  it("changed to Other need their own words, and changed away from Other drop them", async () => {
    const s = await setup();
    const jo = await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: "Jo Smith" });
    const [one] = await people(s);
    expect(await said(s.a.mutation(api.dealPeople.change, { personId: jo, expected: as(one), role: "other" }))).toBe(DEAL_MESSAGES.personRoleWordsMissing);
    await s.a.mutation(api.dealPeople.change, { personId: jo, expected: as(one), role: "other", roleWords: " Appraiser " });
    const [two] = await people(s);
    expect(two).toMatchObject({ role: "other", roleWords: "Appraiser" });
    await s.a.mutation(api.dealPeople.change, { personId: jo, expected: as(two), role: "title" });
    const [three] = await people(s);
    expect(three.role).toBe("title");
    expect(three.roleWords).toBeUndefined();
    expect(await timeline(s)).toEqual(["Added Jo Smith (Lender)", "Changed Jo Smith (Lender): what they are", "Changed Jo Smith (Appraiser): what they are"]);
  });

  it("picked from a contact whose phone or email would not be taken here, come without them; a name on two lines comes on one", async () => {
    const s = await setup();
    const odd = await createTestContact(s.t, s.orgA, { primaryName: "Odd\nOne", primaryPhone: "239 555\n0142", primaryEmail: "odd?cc=x@y.test" });
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", contactId: odd });
    const [one] = await people(s);
    expect(one).toMatchObject({ name: "Odd One", contactId: odd });
    expect(one.phone).toBeUndefined();
    expect(one.email).toBeUndefined();
  });

  it("go with their deal when it is deleted with all twelve, as a deal with none is deleted", async () => {
    const s = await setup();
    for (let n = 0; n < PEOPLE_MAX; n++) await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: `P${n}` });
    const empty = await s.a.mutation(api.transactions.create, { contactId: s.dana, propertyAddress: "2 A St", type: "buyer" });
    await s.a.mutation(api.transactions.remove, { id: s.deal });
    await s.a.mutation(api.transactions.remove, { id: empty });
    vi.useFakeTimers();
    try {
      await s.t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }
    expect(await s.t.run((ctx) => ctx.db.query("transactionPeople").take(20))).toEqual([]);
    expect(await s.t.run(async (ctx) => [await ctx.db.get(s.deal), await ctx.db.get(empty)])).toEqual([null, null]);
  });

  it("keep a company, if one is given, after the name, in the list and the timeline; a phone of 7 or 10 digits is taken", async () => {
    const s = await setup();
    const dana = await s.a.mutation(api.dealPeople.add, {
      transactionId: s.deal,
      role: "lender",
      name: "Dana Whitfield",
      company: " Gulf Shore Lending ",
      phone: "(239) 555-0142",
    });
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "inspector", name: "Ike", phone: "555-0142" });
    const [one, two] = await people(s);
    expect(one).toMatchObject({ name: "Dana Whitfield", company: "Gulf Shore Lending", phone: "(239) 555-0142" });
    expect(two.company).toBeUndefined();
    // `expected` may leave the company out (a screen from before it was kept), or say it.
    await s.a.mutation(api.dealPeople.change, { personId: dana, expected: as(one), company: "Gulf Shore Bank" });
    const [changed] = await people(s);
    expect(await said(s.a.mutation(api.dealPeople.change, { personId: dana, expected: { ...as(changed), company: "Gulf Shore Lending" }, name: "X" }))).toBe(
      DEAL_MESSAGES.personCrossed,
    );
    await s.a.mutation(api.dealPeople.change, { personId: dana, expected: { ...as(changed), company: "Gulf Shore Bank" }, company: "" });
    expect((await people(s))[0].company).toBeUndefined();
    expect(await timeline(s)).toEqual([
      "Added Dana Whitfield, Gulf Shore Lending (Lender)",
      "Added Ike (Inspector)",
      // A changed company is named as it is now; one taken away, not at all.
      "Changed Dana Whitfield, Gulf Shore Bank (Lender): company",
      "Changed Dana Whitfield (Lender): company",
    ]);
  });

  it("of a deal being deleted cannot be added to, and go with the deal", async () => {
    const s = await setup();
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: "Jo Smith" });
    await s.t.run((ctx) => ctx.db.patch(s.deal, { deletingAt: 1 }));
    expect(await said(s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", name: "X" }))).toBe(DEAL_MESSAGES.notFound);
    expect(await people(s)).toEqual([]);
    await s.t.run((ctx) => ctx.db.patch(s.deal, { deletingAt: undefined }));
    await s.a.mutation(api.transactions.remove, { id: s.deal });
    vi.useFakeTimers();
    try {
      await s.t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }
    expect(await s.t.run((ctx) => ctx.db.query("transactionPeople").take(10))).toEqual([]);
  });
});

describe("the deals a contact is on as someone other than the client", () => {
  const alsoOn = (s: Setup, contactId: Id<"contacts">, viewer: Setup["a"] = s.a) => viewer.query(api.dealPeople.forContact, { contactId });

  it("lists each deal they were picked onto, newest first, with what they are there, once per deal", async () => {
    const s = await setup();
    const second = await s.a.mutation(api.transactions.create, { contactId: s.dana, propertyAddress: "2 A St", type: "seller" });
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", contactId: s.lee });
    await s.a.mutation(api.dealPeople.add, { transactionId: second, role: "lender", contactId: s.lee });
    await s.a.mutation(api.dealPeople.add, { transactionId: second, role: "other", roleWords: "Appraiser", contactId: s.lee });
    // Typed by hand, not picked: not theirs.
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "title", name: "Lee Lender" });
    expect(await alsoOn(s, s.lee)).toEqual({
      rows: [
        { dealId: second, propertyAddress: "2 A St", status: "active", roles: ["Lender", "Appraiser"] },
        { dealId: s.deal, propertyAddress: "1 A St", status: "active", roles: ["Lender"] },
      ],
      more: false,
    });
  });

  it("leaves out a deal they are the client on, one being deleted, and anything of another workspace", async () => {
    const s = await setup();
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "co_buyer", contactId: s.dana });
    expect((await alsoOn(s, s.dana)).rows).toEqual([]);
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", contactId: s.lee });
    expect(await alsoOn(s, s.lee, s.b)).toEqual({ rows: [], more: false });
    await s.t.run((ctx) => ctx.db.patch(s.deal, { deletingAt: 1 }));
    expect((await alsoOn(s, s.lee)).rows).toEqual([]);
  });

  it("of a contact deleted, says nothing", async () => {
    const s = await setup();
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", contactId: s.lee });
    await s.t.run((ctx) => ctx.db.patch(s.lee, { deletedAt: 1 }));
    expect(await alsoOn(s, s.lee)).toEqual({ rows: [], more: false });
  });

  it("lists 25 at most, and says there are more", async () => {
    const s = await setup();
    await s.t.run(async (ctx) => {
      for (let n = 0; n < 26; n++) {
        const deal = await ctx.db.insert("transactions", { organizationId: s.orgA, contactId: s.dana, propertyAddress: `${n} Z St`, type: "buyer", status: "active", createdAt: n });
        await ctx.db.insert("transactionPeople", { organizationId: s.orgA, transactionId: deal, role: "lender", name: "Lee Lender", contactId: s.lee, order: 0, createdAt: n });
      }
    });
    const found = await alsoOn(s, s.lee);
    expect(found.rows).toHaveLength(25);
    expect(found.more).toBe(true);
    expect(found.rows[0].propertyAddress).toBe("25 Z St");
  });

  /** `lines` lines of Lee, spread over `deals` deals Dana is the client on. */
  const picked = (s: Setup, deals: number, lines: number) =>
    s.t.run(async (ctx) => {
      const ids = [];
      for (let n = 0; n < deals; n++) {
        ids.push(await ctx.db.insert("transactions", { organizationId: s.orgA, contactId: s.dana, propertyAddress: `${n} Y St`, type: "buyer", status: "active", createdAt: n }));
      }
      for (let n = 0; n < lines; n++) {
        await ctx.db.insert("transactionPeople", { organizationId: s.orgA, transactionId: ids[n % deals], role: "lender", name: "Lee Lender", contactId: s.lee, order: 0, createdAt: n });
      }
    });

  it("exactly 25 deals, or exactly 200 lines, are all of them: nothing more is said", async () => {
    const s = await setup();
    await picked(s, 25, 25);
    expect(await alsoOn(s, s.lee)).toMatchObject({ more: false });
    expect((await alsoOn(s, s.lee)).rows).toHaveLength(25);
    const t = await setup();
    await picked(t, 20, 200);
    const found = await alsoOn(t, t.lee);
    expect(found.rows).toHaveLength(20);
    expect(found.more).toBe(false);
  });

  it("reads 200 lines at most, and past them says there may be more", async () => {
    const s = await setup();
    await picked(s, 1, 201);
    const found = await alsoOn(s, s.lee);
    expect(found.rows).toHaveLength(1);
    expect(found.rows[0].roles).toEqual(["Lender"]);
    expect(found.more).toBe(true);
  });

  it("is read by someone who can only look", async () => {
    const s = await setup();
    await s.a.mutation(api.dealPeople.add, { transactionId: s.deal, role: "lender", contactId: s.lee });
    await s.t.run((ctx) => ctx.db.insert("users", { organizationId: s.orgA, clerkUserId: "looker", role: "assistant", email: "l@example.test", name: "L", createdAt: 1 }));
    const look = s.t.withIdentity(makeIdentity("org_a", "looker"));
    expect((await alsoOn(s, s.lee, look)).rows.map((row) => row.propertyAddress)).toEqual(["1 A St"]);
  });
});
