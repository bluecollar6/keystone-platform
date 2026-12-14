import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

const at = (day: string) => Date.parse(day);
const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run((ctx) => ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_looks", role: "assistant", name: "L", email: "l@example.test", createdAt: 1 }));
  const contactId = await createTestContact(t, orgA, { primaryName: "Dana Buyer" });
  const a = t.withIdentity(makeIdentity("org_a"));
  type Who = Pick<typeof a, "query">;
  return {
    t, a, orgA, orgB, contactId,
    b: t.withIdentity(makeIdentity("org_b", "user_b")),
    looks: t.withIdentity(makeIdentity("org_a", "user_looks")),
    /** A deal with dated items on it ("title": day), written as they are kept. */
    deal: (status: Doc<"transactions">["status"], items: Record<string, number | undefined> = {}, more: { closingDate?: number; deletingAt?: number } = {}) =>
      t.run(async (ctx) => {
        const id = await ctx.db.insert("transactions", { organizationId: orgA, contactId, propertyAddress: `${status} St`, type: "buyer", status, createdAt: 1, ...more });
        for (const [title, dueDate] of Object.entries(items)) {
          await ctx.db.insert("transactionChecklistItems", { organizationId: orgA, transactionId: id, itemId: title, title, dueDate, completed: false, order: 0 });
        }
        return id;
      }),
    items: (who: Who, stretch: { from?: string; to: string } = DECEMBER, numItems = 50, cursor: string | null = null) =>
      who.query(api.transactions.openItemDates, { ...stretch, paginationOpts: { numItems, cursor } }),
    closings: (who: Who, stretch: { from?: string; to: string } = DECEMBER) => who.query(api.transactions.openClosings, stretch),
  };
}
const said = (rows: { title: string; day: string }[]) => rows.map(({ title, day }) => `${day} ${title}`);

describe("the open dates of every deal", () => {
  it("takes plain days, both ends counted, soonest first; without a first day, all up to the last, latest first", async () => {
    const { a, deal, items, closings } = await setup();
    await deal("pending", { "Last": at("2026-12-31"), "First": at("2026-12-01"), "Before": at("2026-11-30"), "After": at("2027-01-01"), "No date": undefined, "Long ago": at("2025-03-02") }, { closingDate: at("2026-12-31") });
    // One kept with a time of its day, as an earlier version could, is still on its day.
    const old = await deal("active", { "Late evening": at("2026-12-31T23:59:59Z") }, { closingDate: at("2026-12-01") });
    expect(said((await items(a)).page)).toEqual(["2026-12-01 First", "2026-12-31 Last", "2026-12-31 Late evening"]);
    // Each says which checklist item it is, so a date can be followed to its own line on the deal.
    expect((await items(a)).page[0]).toMatchObject({ itemId: "First", title: "First" });
    expect(said((await items(a, { to: "2026-11-30" })).page)).toEqual(["2026-11-30 Before", "2025-03-02 Long ago"]);
    expect(said((await items(a, { from: "2027-01-01", to: "2027-01-31" })).page)).toEqual(["2027-01-01 After"]);
    const found = await closings(a);
    expect(found.more).toBe(false);
    expect(found.closings).toEqual([
      { transactionId: old, day: "2026-12-01", propertyAddress: "active St", contactName: "Dana Buyer" },
      expect.objectContaining({ day: "2026-12-31", propertyAddress: "pending St" }),
    ]);
    expect((await closings(a, { to: "2026-11-30" })).closings).toEqual([]);
    for (const to of ["2026-12-32", "2026-12-31T00:00:00Z", ""]) {
      await expect(items(a, { to })).rejects.toThrow();
      await expect(closings(a, { to })).rejects.toThrow();
    }
    for (const size of [0, 51]) await expect(items(a, DECEMBER, size)).rejects.toThrow("Ask for 1 to 50");
  });

  it("leaves out what is ticked, and deals that are closed, canceled or being deleted; a reopened one is back", async () => {
    const { a, deal, items, closings } = await setup();
    const date = at("2026-12-20");
    const open = await deal("active", { Kept: date, Ticked: date }, { closingDate: date });
    const closed = await deal("closed", { Closed: date }, { closingDate: date });
    await deal("canceled", { Canceled: date }, { closingDate: date });
    await deal("pending", { Deleted: date }, { closingDate: date, deletingAt: 1 });
    await a.mutation(api.transactions.toggleChecklistItem, { transactionId: open, itemId: "Ticked" });
    expect(said((await items(a)).page)).toEqual(["2026-12-20 Kept"]);
    expect((await closings(a)).closings.map((one) => one.transactionId)).toEqual([open]);
    await a.mutation(api.transactions.updateStatus, { id: closed, status: "active" });
    expect(said((await items(a)).page)).toEqual(["2026-12-20 Kept", "2026-12-20 Closed"]);
    expect((await closings(a)).closings).toHaveLength(2);
  });

  it("is the workspace's own, for everyone in it, also one who may only look", async () => {
    const { t, a, b, looks, orgB, deal, items, closings } = await setup();
    const mine = await deal("active", { Mine: at("2026-12-20") }, { closingDate: at("2026-12-21") });
    for (const who of [a, looks]) {
      expect((await items(who)).page).toHaveLength(1);
      expect((await closings(who)).closings).toHaveLength(1);
    }
    // Even an item of their own that points at this workspace's deal shows them nothing of it.
    await t.run((ctx) => ctx.db.insert("transactionChecklistItems", { organizationId: orgB, transactionId: mine, itemId: "x", title: "Stray", dueDate: at("2026-12-20"), completed: false, order: 0 }));
    expect((await items(b)).page).toEqual([]);
    expect((await closings(b)).closings).toEqual([]);
    await expect(items(t)).rejects.toThrow();
    await expect(closings(t)).rejects.toThrow();
  });

  it("a page of other deals' items comes back empty but not done, and the next one has the rest", async () => {
    const { a, deal, items } = await setup();
    await deal("closed", { One: at("2026-12-02"), Two: at("2026-12-03") });
    await deal("active", { Three: at("2026-12-04") });
    const first = await items(a, DECEMBER, 2);
    expect([first.page, first.isDone]).toEqual([[], false]);
    expect(said((await items(a, DECEMBER, 2, first.continueCursor)).page)).toEqual(["2026-12-04 Three"]);
  });

  it("says when closing dates are left out: past 100 active or 100 pending", async () => {
    const { t, a, orgA, contactId, deal, closings } = await setup();
    await t.run(async (ctx) => {
      for (let n = 0; n < 100; n++) await ctx.db.insert("transactions", { organizationId: orgA, contactId, propertyAddress: `${n}`, type: "buyer", status: "active", closingDate: at("2026-12-05"), createdAt: 1 });
    });
    await deal("pending", {}, { closingDate: at("2026-12-06") });
    const full = await closings(a);
    expect([full.closings.length, full.more]).toEqual([101, false]);
    await deal("active", {}, { closingDate: at("2026-12-07") });
    const over = await closings(a);
    expect([over.closings.length, over.more]).toEqual([101, true]);
  });
});
