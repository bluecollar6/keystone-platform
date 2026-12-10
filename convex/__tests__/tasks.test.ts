import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import { moreTasksLine, TASKS_DONE_MAX, TASKS_OPEN_MAX } from "../lib/tasks";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const add = (rows: Partial<Doc<"tasks">>[], organizationId: Id<"organizations"> = orgA) =>
    t.run(async (ctx) => {
      for (const row of rows) {
        await ctx.db.insert("tasks", { organizationId, title: "Task", status: "pending", createdAt: 1, ...row });
      }
    });
  return { t, orgA, orgB, add, a: t.withIdentity(makeIdentity("org_a")), b: t.withIdentity(makeIdentity("org_b", "user_b")) };
}
const titles = (tasks: { title: string }[]) => tasks.map((task) => task.title);
const many = (count: number, row: (n: number) => Partial<Doc<"tasks">>) => Array.from({ length: count }, (_, n) => row(n));

describe("tasks: the Tasks screen's list", () => {
  it("lists unfinished tasks soonest first, then undated by priority, then finished ones", async () => {
    const { a, add } = await setup();
    await add([
      { title: "Done", status: "completed", dueDate: 5 },
      { title: "Low, no date", priority: "low" },
      { title: "High, no date", priority: "high", status: "in_progress" },
      { title: "Later", dueDate: 300 },
      { title: "Sooner", dueDate: 200, status: "in_progress" },
      { title: "Same day, added second", dueDate: 300 },
    ]);
    const board = await a.query(api.tasksCrud.board, {});
    expect(titles(board.tasks)).toEqual(["Sooner", "Later", "Same day, added second", "High, no date", "Low, no date", "Done"]);
    expect(board.more).toEqual({ open: false, done: false });
    expect(titles(await a.query(api.tasksCrud.list, {}))).toEqual(titles(board.tasks));
  });

  it("filters by status, priority and words in the title or description", async () => {
    const { a, add } = await setup();
    await add([
      { title: "Call Dana", priority: "high" },
      { title: "Write", description: "to DANA about the roof", status: "completed" },
      { title: "Visit", priority: "low", status: "in_progress" },
    ]);
    const found = async (args: { status?: Doc<"tasks">["status"]; priority?: "low" | "high"; search?: string }) =>
      titles((await a.query(api.tasksCrud.board, args)).tasks);
    expect(await found({ search: "dana" })).toEqual(["Call Dana", "Write"]);
    expect(await found({ status: "completed" })).toEqual(["Write"]);
    expect(await found({ status: "in_progress" })).toEqual(["Visit"]);
    expect(await found({ priority: "high", search: "dana" })).toEqual(["Call Dana"]);
  });

  it("past the limit keeps what is due soonest, even when it was added last, and says some were left out", async () => {
    const { a, add } = await setup();
    await add(many(TASKS_OPEN_MAX - 1, (n) => ({ title: `No date ${n}` })));
    await add([{ title: "Due", dueDate: 1 }]);
    const full = await a.query(api.tasksCrud.board, {});
    expect([full.tasks.length, full.more.open]).toEqual([TASKS_OPEN_MAX, false]);

    await add([{ title: "Newest, no date", status: "in_progress" }]);
    const over = await a.query(api.tasksCrud.board, {});
    expect([over.tasks.length, over.tasks[0].title, over.more]).toEqual([TASKS_OPEN_MAX, "Due", { open: true, done: false }]);
    // The oldest undated one is what is left out.
    expect(titles(over.tasks)).toContain("Newest, no date");
    expect(titles(over.tasks)).not.toContain("No date 0");
    expect((await a.query(api.tasksCrud.board, { status: "completed" })).more).toEqual({ open: false, done: false });
  });

  it("past the limit keeps the finished tasks with the latest dates, and never crowds out unfinished ones", async () => {
    const { a, add } = await setup();
    await add(many(TASKS_DONE_MAX + 1, (n) => ({ title: `Done ${n}`, status: "completed", dueDate: n + 1 })));
    await add([{ title: "To do" }]);
    const board = await a.query(api.tasksCrud.board, {});
    expect([board.tasks.length, board.tasks[0].title, board.more]).toEqual([TASKS_DONE_MAX + 1, "To do", { open: false, done: true }]);
    expect(titles(board.tasks)).not.toContain("Done 0");
  });

  it("says plainly what is left out, and nothing when nothing is", () => {
    expect(moreTasksLine({ open: false, done: false })).toBeNull();
    expect(moreTasksLine({ open: true, done: false })).toBe(
      "You have more than 500 unfinished tasks. This screen lists and searches 500 of them: those due soonest, then the newest without a date.",
    );
    expect(moreTasksLine({ open: false, done: true })).toBe(
      "Only 200 finished tasks are listed and searched here: those with the latest due dates.",
    );
  });
});

describe("tasks: the other lists", () => {
  it("finds a contact's and a deal's own tasks however many others there are", async () => {
    const { t, orgA, a, add } = await setup();
    const dana = await createTestContact(t, orgA, { primaryName: "Dana" });
    const deal = await a.mutation(api.transactions.create, { contactId: dana, propertyAddress: "1 A St", type: "buyer" });
    await add([{ title: "For Dana", linkedContactId: dana }, { title: "For the deal", linkedTransactionId: deal, status: "completed" }]);
    await add(many(TASKS_OPEN_MAX + 5, (n) => ({ title: `Other ${n}`, dueDate: 1 })));
    const own = await a.query(api.tasksCrud.list, { linkedContactId: dana });
    expect(own).toMatchObject([{ title: "For Dana", contactName: "Dana" }]);
    expect(await a.query(api.tasksCrud.list, { linkedTransactionId: deal })).toMatchObject([{ title: "For the deal", transactionAddress: "1 A St" }]);
    expect(await a.query(api.tasksCrud.list, { linkedContactId: dana, linkedTransactionId: deal })).toEqual([]);
  });

  it("finds what is due this week when hundreds of undated tasks were added first", async () => {
    const { a, add } = await setup();
    await add(many(TASKS_OPEN_MAX + 5, (n) => ({ title: `No date ${n}` })));
    await add([{ title: "Next month", dueDate: Date.now() + 30 * 86_400_000 }, { title: "Due", dueDate: Date.now() }]);
    expect(titles(await a.query(api.tasksCrud.listUpcoming, {}))).toEqual(["Due"]);
  });

  it("never shows another workspace's tasks, or lets a link to one of its contacts find any", async () => {
    const { t, orgA, orgB, a, b, add } = await setup();
    const dana = await createTestContact(t, orgA, { primaryName: "Dana" });
    await add([{ title: "Ours", linkedContactId: dana, dueDate: Date.now() }]);
    await add([{ title: "Theirs", dueDate: Date.now() }], orgB);
    expect(titles((await a.query(api.tasksCrud.board, {})).tasks)).toEqual(["Ours"]);
    expect(titles((await b.query(api.tasksCrud.board, {})).tasks)).toEqual(["Theirs"]);
    expect(titles(await b.query(api.tasksCrud.listUpcoming, {}))).toEqual(["Theirs"]);
    expect(await b.query(api.tasksCrud.list, { linkedContactId: dana })).toEqual([]);
    await expect(t.query(api.tasksCrud.board, {})).rejects.toThrow();
  });
});
