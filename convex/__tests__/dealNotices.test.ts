import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import crons from "../crons";
import { closingNotice, itemNotice, MORE_NOTICE, NOTICES_A_DAY } from "../dealNotices";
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
    expect(await run()).toEqual([
      "Closing date Dec 12: 12 Palm St.",
      "The closing date of 9 Bay Rd was Dec 9, and the deal is still open.",
      "Was due Dec 4 on 12 Palm St: “A week ago”.",
      "Due Dec 11 on 12 Palm St: “Today”.",
      "Due Dec 12 on 12 Palm St: “Tomorrow”.",
    ]);
    const [alert] = await t.run((ctx) => ctx.db.query("alerts").take(1));
    expect(alert).toMatchObject({ organizationId: org, type: "system", isRead: false });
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
    await t.run(async (ctx) => {
      await ctx.db.patch(other, { status: "trialing" });
      await ctx.db.patch(ended, { status: "canceled" });
    });
    const mine = await deal([["Mine", "2026-12-12"]]);
    await deal([["Theirs", "2026-12-12"]], { propertyAddress: "2 Bay Rd" }, other);
    await deal([["Ended", "2026-12-12"]], { closingDate: at("2026-12-12") }, ended);
    // An item of another workspace that points at this one's deal tells nobody of it.
    await t.run((ctx) => ctx.db.insert("transactionChecklistItems", { organizationId: other, transactionId: mine, itemId: "x", title: "Stray", dueDate: at("2026-12-12"), completed: false, order: 0 }));
    await run();
    const alerts = await t.run((ctx) => ctx.db.query("alerts").collect());
    expect(alerts.map((alert) => [alert.organizationId, alert.message])).toEqual(
      expect.arrayContaining([[org, "Due Dec 12 on 12 Palm St: “Mine”."], [other, "Due Dec 12 on 2 Bay Rd: “Theirs”."]]),
    );
    expect(alerts).toHaveLength(2);
  });

  it("are one for a deal's items of one day, and at most 20 a day with one line for the rest, which are then told of", async () => {
    const { t, deal, run } = await setup();
    await deal([["A", "2026-12-12"], ["B", "2026-12-12"], ["C", "2026-12-12"], ["D", "2026-12-12"], ["E", "2026-12-12"], ["Other day", TODAY]]);
    expect(await run()).toEqual(["Due Dec 11 on 12 Palm St: “Other day”.", "Due Dec 12 on 12 Palm St: “A”, “B”, “C” and 2 more."]);
    // Over more than one page of each.
    for (let n = 0; n < 15; n++) await deal([["One", "2026-12-13"]], { closingDate: at("2026-12-13"), propertyAddress: `${n} St` });
    for (let n = 0; n < 105; n++) await deal([["Two", "2026-12-13"]], { propertyAddress: `${n} Rd` });
    const after = (await run("2026-12-12")).slice(2);
    expect(after).toHaveLength(NOTICES_A_DAY + 1);
    expect(after.filter((message) => message === MORE_NOTICE)).toHaveLength(1);
    expect(after[NOTICES_A_DAY]).toBe(MORE_NOTICE);
    // To the last of them, on the second page.
    const told = await t.run(async (ctx) => (await ctx.db.query("transactionChecklistItems").collect()).filter((item) => item.told === undefined));
    expect(told).toEqual([]);
    expect(await run("2026-12-13")).toHaveLength(2 + NOTICES_A_DAY + 1);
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
  });
});
