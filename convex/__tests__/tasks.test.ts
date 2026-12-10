import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

// How the lists were chosen and ordered when every task was read (before the limits). Below the limits nothing may
// differ from this, down to the order of tasks due the same day.
type Filters = {
  status?: Doc<"tasks">["status"]; priority?: Doc<"tasks">["priority"]; search?: string;
  linkedContactId?: Id<"contacts">; linkedTransactionId?: Id<"transactions">;
};
async function everyTask(t: ReturnType<typeof createTestConvex>, organizationId: Id<"organizations">) {
  return await t.run((ctx) => ctx.db.query("tasks").withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId)).collect());
}
function listBefore(all: Doc<"tasks">[], args: Filters) {
  const term = args.search?.toLowerCase();
  const weight = { high: 0, medium: 1, low: 2 };
  return all
    .filter((t) => !args.status || t.status === args.status)
    .filter((t) => !args.priority || t.priority === args.priority)
    .filter((t) => !args.linkedTransactionId || t.linkedTransactionId === args.linkedTransactionId)
    .filter((t) => !args.linkedContactId || t.linkedContactId === args.linkedContactId)
    .filter((t) => !term || t.title.toLowerCase().includes(term) || (t.description?.toLowerCase().includes(term) ?? false))
    .sort((a, b) => {
      if (a.status === "completed" && b.status !== "completed") return 1;
      if (b.status === "completed" && a.status !== "completed") return -1;
      if (a.dueDate && b.dueDate) return a.dueDate - b.dueDate;
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return weight[a.priority ?? "medium"] - weight[b.priority ?? "medium"];
    });
}
const upcomingBefore = (all: Doc<"tasks">[], now: number) =>
  all
    .filter((t) => t.status !== "completed" && t.dueDate && t.dueDate <= now + 7 * 86_400_000)
    .sort((a, b) => (a.dueDate ?? 0) - (b.dueDate ?? 0));

describe("tasks: below the limits nothing changed when the limits came in", () => {
  const NOW = Date.UTC(2026, 11, 10, 15);
  const DAY = 86_400_000;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps two tasks due the same day in the order they were added, when the first is in progress", async () => {
    const { a } = await setup();
    const dueDate = NOW + DAY;
    const first = await a.mutation(api.tasksCrud.create, { title: "Added first", dueDate });
    await a.mutation(api.tasksCrud.create, { title: "Added second", dueDate });
    await a.mutation(api.tasksCrud.update, { id: first, status: "in_progress" });
    const order = ["Added first", "Added second"];
    expect(titles(await a.query(api.tasksCrud.listUpcoming, {}))).toEqual(order);
    expect(titles(await a.query(api.tasksCrud.list, {}))).toEqual(order);
    expect(titles((await a.query(api.tasksCrud.board, {})).tasks)).toEqual(order);
  });

  it.each([[1, 12], [2, 40], [3, 90], [4, 250], [5, 480]])("gives the same tasks in the same order (workspace %i, %i tasks)", async (seed, count) => {
    const { t, orgA, orgB, a, b, add } = await setup();
    const people = [await createTestContact(t, orgA, { primaryName: "Dana" }), await createTestContact(t, orgA, { primaryName: "Eli" })];
    const deal = await a.mutation(api.transactions.create, { contactId: people[0], propertyAddress: "1 A St", type: "buyer" });
    let state = seed;
    const random = () => (state = (state * 1_664_525 + 1_013_904_223) >>> 0) / 4_294_967_296;
    const pick = <T,>(from: T[]) => from[Math.floor(random() * from.length)];
    // Few dates, so many are shared across every status; some sit on the edges of the week; some tasks have none.
    const dates = [undefined, undefined, NOW - 30 * DAY, NOW - DAY, NOW, NOW + DAY, NOW + DAY, NOW + 7 * DAY, NOW + 7 * DAY + 1, NOW + 60 * DAY, 0];
    for (const organizationId of [orgA, orgB]) {
      await add(many(organizationId === orgA ? count : 10, (n) => {
        const dueDate = pick(dates);
        const priority = pick([undefined, "low", "medium", "high"] as const);
        return {
          title: `${pick(["Call", "Write", "call back"])} ${n}`,
          status: pick(["pending", "pending", "in_progress", "completed"] as const),
          ...(random() < 0.3 ? { description: pick(["call the lender", "Urgent"]) } : {}),
          ...(priority ? { priority } : {}),
          ...(dueDate === undefined ? {} : { dueDate }),
          ...(organizationId === orgA && random() < 0.4 ? { linkedContactId: pick(people) } : {}),
          ...(organizationId === orgA && random() < 0.2 ? { linkedTransactionId: deal } : {}),
        };
      }), organizationId);
    }

    const ids = (tasks: { _id: Id<"tasks"> }[]) => tasks.map((task) => task._id);
    const filters: Filters[] = [
      {}, { status: "pending" }, { status: "in_progress" }, { status: "completed" }, { priority: "high" }, { priority: "medium" },
      { search: "call" }, { search: "URGENT" }, { status: "pending", priority: "low", search: "write" },
    ];
    for (const [who, organizationId] of [[a, orgA], [b, orgB]] as const) {
      const all = await everyTask(t, organizationId);
      expect(ids(await who.query(api.tasksCrud.listUpcoming, {}))).toEqual(ids(upcomingBefore(all, NOW)));
      for (const filter of filters) {
        const before = ids(listBefore(all, filter));
        expect(ids(await who.query(api.tasksCrud.list, filter)), JSON.stringify(filter)).toEqual(before);
        const board = await who.query(api.tasksCrud.board, filter);
        expect(ids(board.tasks), JSON.stringify(filter)).toEqual(before);
        expect(board.more).toEqual({ open: false, done: false });
      }
      for (const filter of [{ linkedContactId: people[0] }, { linkedTransactionId: deal }, { linkedContactId: people[0], linkedTransactionId: deal, status: "pending" as const }]) {
        expect(ids(await who.query(api.tasksCrud.list, filter)), JSON.stringify(filter)).toEqual(ids(listBefore(all, filter)));
      }
    }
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
