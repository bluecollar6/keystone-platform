import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import crons from "../crons";
import { closingNotice, itemNotice, MORE_NOTICE, NOTICES_A_DAY } from "../dealNotices";
import { CHECKLIST_MAX } from "../lib/deals";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

const at = (day: string) => Date.parse(day);
const TODAY = "2026-12-11";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T11:00:00Z`));
});
afterEach(() => void vi.useRealTimers());

async function setup() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const contactId = await createTestContact(t, org, { primaryName: "Dana Buyer" });
  type More = Partial<Pick<Doc<"transactions">, "closingDate" | "deletingAt" | "status" | "propertyAddress">>;
  return {
    t, org, contactId,
    a: t.withIdentity(makeIdentity("org_a")),
    deal: (items: [title: string, day: string | undefined, completed?: boolean][] = [], more: More = {}, organizationId: Id<"organizations"> = org) =>
      t.run(async (ctx) => {
        const id = await ctx.db.insert("transactions", { organizationId, contactId, propertyAddress: "12 Palm St", type: "buyer", status: "active", createdAt: 1, ...more });
        for (const [order, [title, day, completed = false]] of items.entries()) {
          await ctx.db.insert("transactionChecklistItems", { organizationId, transactionId: id, itemId: title, title, dueDate: day === undefined ? undefined : at(day), completed, order });
        }
        return id;
      }),
    /** A whole day's run, and every notice there is after it, oldest first. */
    run: async (day?: string) => {
      if (day) vi.setSystemTime(new Date(`${day}T11:00:00Z`));
      await t.mutation(internal.dealNotices.startDaily, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      return (await t.run((ctx) => ctx.db.query("alerts").collect())).map((alert) => alert.message);
    },
  };
}

describe("the notices of deal dates", () => {
  it("come the day before, for closing dates and items not ticked, from a week back up to tomorrow", async () => {
    const { deal, run, t, org } = await setup();
    await deal(
      [["Day after tomorrow", "2026-12-13"], ["Tomorrow", "2026-12-12"], ["Today", TODAY], ["A week ago", "2026-12-04"], ["Longer ago", "2026-12-03"], ["Ticked", "2026-12-12", true], ["No date", undefined]],
      { closingDate: at("2026-12-12") },
    );
    await deal([], { closingDate: at("2026-12-09"), status: "pending", propertyAddress: "9 Bay Rd" });
    await deal([], { closingDate: at("2026-12-13"), propertyAddress: "Too early" });
    await deal([], { closingDate: at("2026-12-03"), propertyAddress: "Longer ago" });
    await deal([["Of a pending deal", "2026-12-12"]], { status: "pending", propertyAddress: "3 Cove Ln" });
    expect(await run()).toEqual([
      "Closing date Dec 12: 12 Palm St.",
      "Due Dec 12 on 3 Cove Ln: “Of a pending deal”.",
      "Due Dec 12 on 12 Palm St: “Tomorrow”.",
      "Due Dec 11 on 12 Palm St: “Today”.",
      "The closing date of 9 Bay Rd was Dec 9, and the deal is still open.",
      "Was due Dec 4 on 12 Palm St: “A week ago”.",
    ]);
    const [alert] = await t.run((ctx) => ctx.db.query("alerts").take(1));
    expect(alert).toMatchObject({ organizationId: org, type: "system", isRead: false });
  });

  it("by Hawaii's day at any hour, so a date that is still today for someone is never said to be past", async () => {
    for (const [now, told] of [
      ["2026-12-11T01:00:00Z", "Due Dec 10 on 12 Palm St: “Today in Florida”."],
      ["2026-12-11T09:59:59Z", "Due Dec 10 on 12 Palm St: “Today in Florida”."],
      ["2026-12-11T10:00:00Z", "Was due Dec 10 on 12 Palm St: “Today in Florida”."],
    ]) {
      const { t, deal } = await setup();
      await deal([["Today in Florida", "2026-12-10"]]);
      vi.setSystemTime(new Date(now));
      await t.mutation(internal.dealNotices.startDaily, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect((await t.run((ctx) => ctx.db.query("alerts").collect())).map((alert) => alert.message)).toEqual([told]);
    }
  });

  it("leave out a closing line's own date where the deal has a closing date, which has notices of its own", async () => {
    const { deal, run, t } = await setup();
    const mark = (id: Id<"transactions">, closing: boolean, title?: string) =>
      t.run(async (ctx) => {
        for (const row of await ctx.db.query("transactionChecklistItems").withIndex("by_transactionId", (q) => q.eq("transactionId", id)).collect()) {
          if (title === undefined || row.title === title) await ctx.db.patch(row._id, { closing });
        }
      });
    // Deals made before lines were marked: "Attend closing" is the closing line.
    await deal([["Attend closing", "2026-12-12"], ["Walkthrough", "2026-12-12"]], { closingDate: at("2026-12-20") });
    await deal([["Attend closing", "2026-12-04"]], { propertyAddress: "5 Old Rd", closingDate: at("2026-12-30") });
    // An older deal with a line added since (marked as no closing line): its "Attend closing" is still the closing line.
    await mark(await deal([["Attend closing", "2026-12-12"], ["Added later", "2026-12-12"]], { propertyAddress: "4 Mixed Ln", closingDate: at("2026-12-20") }), false, "Added later");
    // With no closing date, the line's own date is the only date there is, and is told of.
    await deal([["Attend closing", "2026-12-12"]], { propertyAddress: "7 No Close Rd" });
    // On a deal whose lines are marked, one only titled so is not the closing line, and is told of.
    await mark(await deal([["Attend closing", "2026-12-12"]], { propertyAddress: "9 Bay Rd", closingDate: at("2026-12-20") }), false);
    // In any order: all are due the same day.
    expect((await run()).sort()).toEqual(
      [
        "Due Dec 12 on 12 Palm St: “Walkthrough”.",
        "Due Dec 12 on 4 Mixed Ln: “Added later”.",
        "Due Dec 12 on 7 No Close Rd: “Attend closing”.",
        "Due Dec 12 on 9 Bay Rd: “Attend closing”.",
      ].sort(),
    );
  });

  it("tell of a date once, also when run twice or day after day; one moved gets one more", async () => {
    const { a, deal, run } = await setup();
    const id = await deal([["Order inspection", "2026-12-12"]], { closingDate: at("2026-12-12") });
    expect(await run()).toHaveLength(2);
    expect(await run()).toHaveLength(2);
    for (const day of ["2026-12-12", "2026-12-13", "2026-12-14"]) expect(await run(day)).toHaveLength(2);
    await a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: "Order inspection", dueDate: at("2026-12-16") });
    await a.mutation(api.transactions.update, { id, closingDate: at("2026-12-20") });
    expect(await run("2026-12-14")).toHaveLength(2);
    expect((await run("2026-12-15")).slice(2)).toEqual(["Due Dec 16 on 12 Palm St: “Order inspection”."]);
    expect((await run("2026-12-19")).slice(3)).toEqual(["Closing date Dec 20: 12 Palm St."]);
  });

  it("keep the date told of and the day it was, so a second notice for a late one can be added with nothing to fill in", async () => {
    const { t, deal, run } = await setup();
    const id = await deal([["Early", "2026-12-12"], ["Late", "2026-12-09"]], { closingDate: at("2026-12-12") });
    await run();
    const { items, closing } = await t.run(async (ctx) => ({ items: await ctx.db.query("transactionChecklistItems").collect(), closing: (await ctx.db.get(id))?.told }));
    expect(items.map((item) => item.told)).toEqual([{ date: at("2026-12-12"), on: TODAY }, { date: at("2026-12-09"), on: TODAY }]);
    expect(closing).toEqual({ date: at("2026-12-12"), on: TODAY });
  });

  it("are not raised for closed, canceled or deleted deals; one opened again still gets its own", async () => {
    const { a, deal, run } = await setup();
    const dates = [["Walkthrough", "2026-12-12"]] as [string, string][];
    const closed = await deal(dates, { status: "closed", closingDate: at("2026-12-12") });
    await deal(dates, { status: "canceled", closingDate: at("2026-12-12") });
    await deal(dates, { deletingAt: 1, closingDate: at("2026-12-12") });
    expect(await run()).toEqual([]);
    await a.mutation(api.transactions.updateStatus, { id: closed, status: "active" });
    expect(await run("2026-12-12")).toEqual(["Closing date Dec 12: 12 Palm St.", "Due Dec 12 on 12 Palm St: “Walkthrough”."]);
  });

  it("go to the deal's own workspace, and only one with a plan or in its trial", async () => {
    const { t, org, deal, run } = await setup();
    const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    const ended = await createTestOrg(t, { clerkOrgId: "org_c", subdomain: "c", ownerId: "user_c" });
    const unpaid = await createTestOrg(t, { clerkOrgId: "org_d", subdomain: "d", ownerId: "user_d" });
    await t.run(async (ctx) => {
      await ctx.db.patch(other, { status: "trialing" });
      await ctx.db.patch(ended, { status: "canceled" });
      await ctx.db.patch(unpaid, { status: "past_due" });
    });
    const mine = await deal([["Mine", "2026-12-12"]]);
    await deal([["Theirs", "2026-12-12"]], { propertyAddress: "2 Bay Rd" }, other);
    await deal([["Ended", "2026-12-12"]], { closingDate: at("2026-12-12") }, ended);
    await deal([["Unpaid", "2026-12-12"]], { closingDate: at("2026-12-12") }, unpaid);
    // The plan ended between the start of the run and its turn.
    for (const organizationId of [ended, unpaid]) await t.mutation(internal.dealNotices.forWorkspace, { organizationId, day: TODAY, step: 0, raised: 0 });
    // An item of another workspace that points at this one's deal tells nobody of it.
    await t.run((ctx) => ctx.db.insert("transactionChecklistItems", { organizationId: other, transactionId: mine, itemId: "x", title: "Stray", dueDate: at("2026-12-12"), completed: false, order: 0 }));
    await run();
    const alerts = await t.run((ctx) => ctx.db.query("alerts").collect());
    expect(alerts.map((alert) => [alert.organizationId, alert.message])).toEqual(
      expect.arrayContaining([[org, "Due Dec 12 on 12 Palm St: “Mine”."], [other, "Due Dec 12 on 2 Bay Rd: “Theirs”."]]),
    );
    expect(alerts).toHaveLength(2);
  });

  it("are one for a deal's items of one day, and a run of more than one page goes to the last of them", async () => {
    const { t, deal, run } = await setup();
    await deal([["A", "2026-12-12"], ["B", "2026-12-12"], ["C", "2026-12-12"], ["D", "2026-12-12"], ["E", "2026-12-12"], ["Other day", TODAY]]);
    expect(await run()).toEqual(["Due Dec 12 on 12 Palm St: “A”, “B”, “C” and 2 more.", "Due Dec 11 on 12 Palm St: “Other day”."]);
    // More than a page of items told of before, or of a deal not open, and one after them.
    await deal([["Last", "2026-12-12"]], { propertyAddress: "First made" });
    for (let n = 0; n < 2; n++) await deal(Array.from({ length: 60 }, (_, at) => [`${at}`, "2026-12-12"]), { status: "closed" });
    expect((await run()).slice(2)).toEqual(["Due Dec 12 on First made: “Last”."]);
    expect((await t.run((ctx) => ctx.db.query("transactionChecklistItems").collect())).filter((item) => item.told).length).toBe(7);
  });

  it("are one also when a page ends between two of a deal's items", async () => {
    const { deal, run } = await setup();
    await deal([["First", "2026-12-12"], ["Second", "2026-12-12"], ["Ticked", "2026-12-12", true], ["Other day", TODAY]], { propertyAddress: "A" });
    await deal(Array.from({ length: 99 }, (_, n) => [`b${n}`, "2026-12-12"]), { propertyAddress: "B" });
    const all = await run();
    expect(all).toHaveLength(3);
    expect(all).toEqual(expect.arrayContaining(["Due Dec 12 on A: “First” and “Second”.", "Due Dec 12 on B: “b0”, “b1”, “b2” and 96 more.", "Due Dec 11 on A: “Other day”."]));
  });

  it("name the items past the most a list is read to, once, where a list is longer than it may be", async () => {
    const { deal, run } = await setup();
    await deal([
      ...Array.from({ length: CHECKLIST_MAX }, (_, n): [string, undefined] => [`Item ${n}`, undefined]),
      ["Radon test", "2026-12-12"],
      ["Termite report", "2026-12-12"],
    ]);
    expect(await run()).toEqual(["Due Dec 12 on 12 Palm St: “Radon test” and “Termite report”."]);
    expect(await run()).toHaveLength(1);
  });

  it("are at most 20 a day, what is ahead before what is late, with one line for the rest, which are named another day", async () => {
    const { t, deal, run } = await setup();
    for (let n = 0; n < 12; n++) await deal([["Old", "2026-12-06"]], { closingDate: at("2026-12-06"), propertyAddress: `${n} Old Rd` });
    for (let n = 0; n < 3; n++) await deal([["Less old", "2026-12-09"]], { propertyAddress: `${n} Mid Rd` });
    for (let n = 0; n < 3; n++) await deal([["Soon", "2026-12-12"]], { propertyAddress: `${n} New Rd` });
    const count = (messages: string[], words: string) => messages.filter((message) => message.includes(words)).length;
    const first = await run();
    expect(first).toHaveLength(NOTICES_A_DAY + 1);
    // The items of tomorrow before even the closing dates gone by; of those gone by, the newest first in each.
    expect([count(first.slice(0, 3), "New Rd"), count(first.slice(3, 15), "closing date of"), count(first.slice(15, 18), "Mid Rd"), count(first.slice(18, 20), "“Old”")]).toEqual([3, 12, 3, 2]);
    expect(first[NOTICES_A_DAY]).toBe(MORE_NOTICE);
    const owed = async () => (await t.run((ctx) => ctx.db.query("transactionChecklistItems").collect())).filter((item) => item.told === undefined).length;
    expect(await owed()).toBe(10);
    const second = (await run("2026-12-12")).slice(first.length);
    expect([second.length, count(second, "“Old”"), count(second, MORE_NOTICE), await owed()]).toEqual([10, 10, 0, 0]);
    expect((await run("2026-12-13")).length).toBe(first.length + second.length);
  });

  it("exactly 20 have no line after them, and more have one", async () => {
    const { deal, run } = await setup();
    for (let n = 0; n < NOTICES_A_DAY; n++) await deal([], { closingDate: at("2026-12-12"), propertyAddress: `${n} St` });
    const all = await run();
    expect([all.length, all.includes(MORE_NOTICE)]).toEqual([NOTICES_A_DAY, false]);
    // Closing dates alone can be too many as well: one line, and the run ends there.
    for (let n = 0; n < NOTICES_A_DAY + 3; n++) await deal([["Item", "2026-12-13"]], { closingDate: at("2026-12-13"), propertyAddress: `${n} Rd` });
    const more = (await run("2026-12-12")).slice(NOTICES_A_DAY);
    expect(more.length).toBe(NOTICES_A_DAY + 1);
    expect(more.filter((message) => message === MORE_NOTICE)).toEqual([more[NOTICES_A_DAY]]);
  });

  it("what is kept of them does not reach the browser with the deal", async () => {
    const { a, deal, run } = await setup();
    const id = await deal([["One", "2026-12-12"]], { closingDate: at("2026-12-12") });
    expect(await run()).toHaveLength(2);
    expect(JSON.stringify(await a.query(api.transactions.get, { id }))).not.toContain("told");
  });

  it("reach every workspace, past the first page of them", async () => {
    const { t, deal, run } = await setup();
    let last = null as Id<"organizations"> | null;
    for (let n = 0; n < 55; n++) last = await createTestOrg(t, { clerkOrgId: `org_${n}`, subdomain: `s${n}`, ownerId: `user_${n}` });
    await deal([["Far", "2026-12-12"]], {}, last!);
    expect(await run()).toEqual(["Due Dec 12 on 12 Palm St: “Far”."]);
  });

  it("pick up after days without a run", async () => {
    const { deal, run } = await setup();
    await deal([["Missed", "2026-12-12"]]);
    expect(await run("2026-12-15")).toEqual(["Was due Dec 12 on 12 Palm St: “Missed”."]);
  });

  it("are not run by anything while Deals is hidden", () => {
    expect(JSON.stringify(crons.crons)).not.toContain("dealNotices");
  });
});

describe("the words of a notice", () => {
  it("give the date, with the year when it is another, and cut what is too long", () => {
    expect(itemNotice(["A", "B"], at("2027-01-01"), "1 St", "2026-12-31")).toBe("Due Jan 1, 2027 on 1 St: “A” and “B”.");
    expect(itemNotice(["A", "B", "C"], at("2026-12-31"), "1 St", "2027-01-01")).toBe("Was due Dec 31, 2026 on 1 St: “A”, “B” and “C”.");
    expect(closingNotice(at("2027-01-01"), "1 St", "2026-12-31")).toBe("Closing date Jan 1, 2027: 1 St.");
    const long = itemNotice(["🏡".repeat(300)], at("2026-12-12"), "x".repeat(300), "2026-12-11");
    expect(long).toBe(`Due Dec 12 on ${"x".repeat(99)}…: “${"🏡".repeat(79)}…”.`);
    // Not on the sign that joins two pictures into one.
    const welder = "👩‍🔧";
    expect(closingNotice(at("2026-12-12"), `x${welder.repeat(40)}`, "2026-12-11")).toBe(`Closing date Dec 12: x${welder.repeat(32)}👩….`);
  });
});
