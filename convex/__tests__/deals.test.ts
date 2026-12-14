import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import { serverMessage } from "../../src/lib/server-message";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { CHECKLIST_MAX, cleanDay, DEAL_MESSAGES, dealLink, dealProgress, isLate, parseDealPrice } from "../lib/deals";
import { createTestContact, createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

const DAY = 24 * 60 * 60 * 1000;
const day = (date: string) => Date.parse(date);
const TODAY = "2026-12-10";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const a = t.withIdentity(makeIdentity("org_a"));
  const b = t.withIdentity(makeIdentity("org_b", "user_b"));
  const dana = await createTestContact(t, orgA, { primaryName: "Dana Buyer" });
  const deal = (propertyAddress = "1 A St", more: { closingDate?: number; price?: number } = {}) =>
    a.mutation(api.transactions.create, { contactId: dana, propertyAddress, type: "buyer", ...more });
  return { t, orgA, orgB, a, b, dana, deal };
}
type Setup = Awaited<ReturnType<typeof setup>>;

/** The deal as its page shows it: what is late is worked out from the agent's own date. */
const detail = async ({ a }: Setup, id: Id<"transactions">, today = TODAY) => {
  const deal = (await a.query(api.transactions.get, { id }))!;
  return { ...deal, ...dealProgress(deal.status, deal.checklist, today) };
};

const page = (
  { a }: Setup,
  args: { status: Doc<"transactions">["status"]; dated?: boolean; search?: string },
  numItems = 50,
) => a.query(api.transactions.listPage, { today: TODAY, paginationOpts: { numItems, cursor: null }, ...args });

async function settle(t: Setup["t"]) {
  vi.useFakeTimers();
  try {
    // Through the hour too: a large delete also looks again later, in case it stopped.
    await t.finishAllScheduledFunctions(vi.runAllTimers);
  } finally {
    vi.useRealTimers();
  }
}

async function storeFile(t: Setup["t"], type = "application/pdf") {
  return await t.run(async (ctx) => {
    const id = await ctx.storage.store(new Blob([new Uint8Array(10)], { type }));
    await (ctx.db as unknown as { patch: (id: string, value: { contentType: string }) => Promise<void> }).patch(id, { contentType: type });
    return id;
  });
}

describe("the rules a deal shares with its screens", () => {
  it("calls an item late only once its whole day is over, never the evening before or on the day", () => {
    const item = { completed: false, dueDate: day("2026-12-10") };
    expect(isLate(item, "2026-12-09")).toBe(false);
    expect(isLate(item, "2026-12-10")).toBe(false);
    expect(isLate(item, "2026-12-11")).toBe(true);
    expect(isLate({ ...item, completed: true }, "2026-12-11")).toBe(false);
    expect(isLate({ completed: false }, "2026-12-11")).toBe(false);
  });

  it("finds nothing late or due on a closed or canceled deal", () => {
    const items = [{ completed: false, dueDate: day("2026-12-01") }, { completed: true }];
    expect(dealProgress("active", items, TODAY)).toEqual({ done: 1, total: 2, late: 1, nextDue: day("2026-12-01") });
    expect(dealProgress("closed", items, TODAY)).toEqual({ done: 1, total: 2, late: 0 });
    expect(dealProgress("canceled", items, TODAY)).toEqual({ done: 1, total: 2, late: 0 });
  });

  it("opens only web addresses, and adds the start when it was left out", () => {
    expect(dealLink(" https://drive.example.com/x ")).toBe("https://drive.example.com/x");
    // Kept the way a browser writes it.
    expect(dealLink("http://Example.com")).toBe("http://example.com/");
    expect(dealLink("drive.google.com/file/1")).toBe("https://drive.google.com/file/1");
    expect(dealLink("files.example.com:8443/a?b=c:d")).toBe("https://files.example.com:8443/a?b=c:d");
    for (const bad of [
      "", "contract", "two words.com", "javascript:alert(1)", "JavaScript:alert(1)//a.com", "javascript://a.com/%0Aalert(1)", "data:text/html,x.y",
      "file:///etc/x.y", "ftp://a.com", "dana@example.com", "mailto:dana@example.com", "https://user:pass@a.com", "https://a.com/\u0000x", "https://a.com/\u007f",
      `https://a.com/${"x".repeat(2000)}`, `https://a.com/${"é".repeat(1000)}`,
    ]) {
      expect(dealLink(bad), bad).toBeNull();
    }
  });

  it("reads a price as typed, up to the most a deal can hold, and the sentence names that amount", () => {
    expect(parseDealPrice(" $412,345.50 ")).toEqual({ price: 412_345.5 });
    expect(parseDealPrice("999999999")).toEqual({ price: 999_999_999 });
    for (const bad of ["0", "-5", "400k", "41,23", "1.234", "999,999,999.01", "1000000000"]) {
      expect(parseDealPrice(bad), bad).toEqual({ problem: "Enter a price above $0 and up to $999,999,999, like 412,345, or leave it empty." });
    }
  });

  it("keeps a date as its calendar day and refuses what is not one", () => {
    expect(cleanDay(day("2026-12-10") + 5 * 3_600_000)).toBe(day("2026-12-10"));
    for (const bad of [NaN, Infinity, 0, 1e18, day("2101-01-01")]) expect(() => cleanDay(bad)).toThrow("Pick a real date.");
  });
});

describe("a deal's details", () => {
  it("refuses what cannot be right, in plain words, and saves nothing", async () => {
    const s = await setup();
    const make = (more: object) =>
      s.a.mutation(api.transactions.create, { contactId: s.dana, propertyAddress: "1 A St", type: "buyer", ...more });
    await expect(make({ propertyAddress: "   " })).rejects.toThrow("Enter the property address.");
    await expect(make({ propertyAddress: "x".repeat(301) })).rejects.toThrow("Keep the address to 300 characters.");
    for (const price of [0, -5, NaN, 1_000_000_000]) await expect(make({ price })).rejects.toThrow("Enter a price above $0");
    await expect(make({ closingDate: NaN })).rejects.toThrow("Pick a real date.");
    await expect(make({ notes: "x".repeat(10_001) })).rejects.toThrow("Keep the notes to 10,000 characters.");
    await s.t.run((ctx) => ctx.db.patch(s.dana, { deletedAt: 1 }));
    await expect(make({})).rejects.toThrow("That person is no longer in your contacts. Choose someone else.");
    expect(await s.t.run((ctx) => ctx.db.query("transactions").take(5))).toEqual([]);
    expect(await s.t.run((ctx) => ctx.db.query("transactionChecklistItems").take(5))).toEqual([]);
  });

  it("changes each detail, and empties the price, the date and the notes when asked", async () => {
    const s = await setup();
    const id = await s.deal("1 A St", { price: 400_000, closingDate: day("2026-12-20") });
    const eve = await createTestContact(s.t, s.orgA, { primaryName: "Eve Seller" });
    await s.a.mutation(api.transactions.update, { id, propertyAddress: " 2 B St ", price: 410_000.5, contactId: eve, type: "dual", notes: "Call the lender" });
    expect(await detail(s, id)).toMatchObject({ propertyAddress: "2 B St", price: 410_000.5, contactName: "Eve Seller", type: "dual", notes: "Call the lender" });

    await s.a.mutation(api.transactions.update, { id, clearFields: ["price", "closingDate", "notes"] });
    const cleared = await detail(s, id);
    expect([cleared.price, cleared.closingDate, cleared.notes]).toEqual([undefined, undefined, undefined]);
    expect(cleared.propertyAddress).toBe("2 B St");
    await expect(s.a.mutation(api.transactions.update, { id, price: 1, clearFields: ["price"] })).rejects.toThrow("Cannot set and clear");
  });

  it("saves nothing when a field being changed was changed somewhere else since, and says which; other fields are no bar", async () => {
    const s = await setup();
    const id = await s.deal("1 A St", { price: 400_000, closingDate: day("2026-12-20") });
    await s.a.mutation(api.transactions.update, { id, notes: "Gate 12" });
    const eve = await createTestContact(s.t, s.orgA, { primaryName: "Eve Seller" });
    const update = (more: object) => s.a.mutation(api.transactions.update, { id, ...more });
    const stored = () => s.t.run(async (ctx) => (await ctx.db.get(id))!);
    // Someone else moved the price meanwhile.
    expect(await update({ price: 405_000, expected: { price: 400_000 } })).toEqual({ ok: true });
    const before = await stored();
    for (const [more, changed] of [
      [{ price: 410_000, expected: { price: 400_000 } }, ["price"]],
      [{ clearFields: ["price"], expected: { price: 400_000 } }, ["price"]],
      // Everything in one save, or nothing: the address here would have been fine.
      [{ propertyAddress: "2 B St", price: 410_000, expected: { propertyAddress: "1 A St", price: 400_000 } }, ["price"]],
      [{ notes: "Gate 99", expected: { notes: "Gate 1" } }, ["notes"]],
      [{ notes: "Gate 99", expected: { notes: null } }, ["notes"]],
      [{ contactId: eve, type: "dual", expected: { contactId: eve, type: "seller" } }, ["contactId", "type"]],
      [{ closingDate: day("2026-12-22"), expected: { closingDate: null } }, ["closingDate"]],
    ] as const) {
      expect(await update(more)).toEqual({ ok: false, changed });
    }
    expect(await stored()).toEqual(before);

    // What they started from is what is there: saved. Another field changed meanwhile is no bar.
    expect(await update({ propertyAddress: "2 B St", expected: { propertyAddress: "1 A St" } })).toEqual({ ok: true });
    expect(await update({ price: 410_000, expected: { price: 405_000 } })).toEqual({ ok: true });
    expect(await update({ clearFields: ["closingDate"], expected: { closingDate: day("2026-12-20") } })).toEqual({ ok: true });
    // Empty is empty, missing, null or "".
    expect(await update({ closingDate: day("2026-12-22"), expected: { closingDate: null } })).toEqual({ ok: true });
    await update({ clearFields: ["notes"] });
    expect(await update({ notes: "Gate 99", expected: { notes: "" } })).toEqual({ ok: true });
    expect(await update({ type: "dual", contactId: eve, expected: { type: "buyer", contactId: s.dana } })).toEqual({ ok: true });
    expect(await stored()).toMatchObject({ propertyAddress: "2 B St", price: 410_000, closingDate: day("2026-12-22"), notes: "Gate 99", type: "dual", contactId: eve });
    // Without it, as ever.
    expect(await update({ price: 1 })).toEqual({ ok: true });

    // With `expected`, every field sent is compared: one it does not name is expected empty, so none goes over blind.
    expect(await update({ price: 2, notes: "Gate 1", expected: { price: 1 } })).toEqual({ ok: false, changed: ["notes"] });
    expect(await update({ price: 2, clearFields: ["closingDate"], expected: { price: 1 } })).toEqual({ ok: false, changed: ["closingDate"] });
    expect(await update({ propertyAddress: "3 C St", expected: {} })).toEqual({ ok: false, changed: ["propertyAddress"] });
    // And each field it names, sent or not: what the person saw of it is checked too.
    expect(await update({ price: 2, expected: { price: 1, propertyAddress: "Somewhere else" } })).toEqual({ ok: false, changed: ["propertyAddress"] });
    expect((await stored()).price).toBe(1);

    // Another workspace's deal, or someone who can only look: refused before anything is compared, as ever, so even
    // a wrong `expected` gets no answer that names a field.
    await expect(s.b.mutation(api.transactions.update, { id, price: 2, expected: { price: 999 } })).rejects.toThrow();
    await s.t.run((ctx) => ctx.db.insert("users", { organizationId: s.orgA, clerkUserId: "looker", role: "assistant", email: "l@example.test", name: "L", createdAt: 1 }));
    await expect(s.t.withIdentity(makeIdentity("org_a", "looker")).mutation(api.transactions.update, { id, price: 2, expected: { price: 999 } })).rejects.toThrow();
    expect((await stored()).price).toBe(1);
  });

  it("keeps a deal whose person was deleted, by name only, and still lets it be edited", async () => {
    const s = await setup();
    const id = await s.deal();
    await s.t.run((ctx) => ctx.db.patch(s.dana, { deletedAt: 1, primaryEmail: "dana@example.com" }));
    const gone = await detail(s, id);
    expect(gone).toMatchObject({ contactName: "Dana Buyer", contactGone: true });
    expect(gone.contactEmail).toBeUndefined();
    await s.a.mutation(api.transactions.update, { id, contactId: s.dana, price: 5 });
    expect((await detail(s, id)).price).toBe(5);
  });

  it("leaves one timeline line for a status pressed twice", async () => {
    const s = await setup();
    const id = await s.deal();
    await s.a.mutation(api.transactions.updateStatus, { id, status: "pending" });
    await s.a.mutation(api.transactions.updateStatus, { id, status: "pending" });
    expect((await detail(s, id)).timeline.map((e) => e.details)).toEqual(["Deal created", "Status changed from active to under contract"]);
  });
});

describe("a deal's checklist", () => {
  it("sets and clears a date, and works out what is late from the agent's own date", async () => {
    const s = await setup();
    const id = await s.deal();
    const itemId = (await detail(s, id)).checklist[3].id;
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId, dueDate: day("2026-12-10") + 9 * 3_600_000 });
    expect(await detail(s, id, "2026-12-10")).toMatchObject({ late: 0, nextDue: day("2026-12-10") });
    // Nothing was edited: only the day moved on.
    expect((await detail(s, id, "2026-12-11")).late).toBe(1);

    await s.a.mutation(api.transactions.updateStatus, { id, status: "canceled" });
    expect((await detail(s, id, "2026-12-11")).late).toBe(0);
    await s.a.mutation(api.transactions.updateStatus, { id, status: "active" });

    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId, clearDueDate: true });
    const cleared = await detail(s, id, "2026-12-11");
    expect(cleared.late).toBe(0);
    expect(cleared.checklist[3].dueDate).toBeUndefined();
    expect(cleared.checklist[3].title).toBe("Order home inspection");
  });

  it("puts a new item where it was asked for, keeps the order whole, and holds 200", async () => {
    const s = await setup();
    const id = await s.deal();
    const first = (await detail(s, id)).checklist[0];
    await s.a.mutation(api.transactions.addChecklistItem, { transactionId: id, title: "  Call Dana ", afterItemId: first.id });
    const { checklist } = await detail(s, id);
    expect(checklist[1].title).toBe("Call Dana");
    expect(checklist.map((i) => i.order)).toEqual(checklist.map((_, n) => n));
    await expect(s.a.mutation(api.transactions.addChecklistItem, { transactionId: id, title: " " })).rejects.toThrow("Enter what needs doing.");

    // One added on another screen meanwhile is not in the order sent: it goes last, and no two share a place.
    const [x, y, ...rest] = checklist.map((i) => i.id);
    await s.a.mutation(api.transactions.reorderChecklist, { transactionId: id, itemIds: [y, x, ...rest.slice(1)] });
    const moved = (await detail(s, id)).checklist;
    expect(moved.map((i) => i.id)).toEqual([y, x, ...rest.slice(1), rest[0]]);
    expect(moved.map((i) => i.order)).toEqual(moved.map((_, n) => n));

    await s.t.run(async (ctx) => {
      for (let n = moved.length; n < 200; n++) {
        await ctx.db.insert("transactionChecklistItems", { organizationId: s.orgA, transactionId: id, itemId: `i${n}`, title: "x", completed: false, order: n });
      }
    });
    await expect(s.a.mutation(api.transactions.addChecklistItem, { transactionId: id, title: "One more" })).rejects.toThrow("holds 200 items at most");
  });

  it("moves only the open dates, by whole days", async () => {
    const s = await setup();
    const id = await s.deal();
    const [one, two] = (await detail(s, id)).checklist;
    for (const item of [one, two]) {
      await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: item.id, dueDate: day("2026-12-15") });
    }
    await s.a.mutation(api.transactions.toggleChecklistItem, { transactionId: id, itemId: two.id });
    for (const shiftDays of [0, 1.5, NaN, 731]) {
      await expect(s.a.mutation(api.transactions.shiftDeadlines, { transactionId: id, shiftDays })).rejects.toThrow("Enter a whole number of days");
    }
    // Nothing was picked here, so it never says to pick a date; and nothing moves when one of them cannot.
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: one.id, dueDate: day("2100-12-30") });
    await expect(s.a.mutation(api.transactions.shiftDeadlines, { transactionId: id, shiftDays: 7 })).rejects.toThrow(
      "That would move a date outside the years 2000 to 2100. Use fewer days.",
    );
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: one.id, dueDate: day("2026-12-15") });
    await s.a.mutation(api.transactions.shiftDeadlines, { transactionId: id, shiftDays: -3 });
    const after = await detail(s, id);
    expect(after.checklist[0].dueDate).toBe(day("2026-12-12"));
    expect(after.checklist[1].dueDate).toBe(day("2026-12-15"));
    expect(after.checklist[2].dueDate).toBeUndefined();
    expect(after.timeline.at(-1)?.details).toBe("Open dates moved 3 days earlier");
  });
});

describe("a deal's documents", () => {
  it("keeps only a web address, on create and on change, and blanks an unsafe one kept from before", async () => {
    const s = await setup();
    const id = await s.deal();
    const add = (more: object) =>
      s.a.mutation(api.documents.create, { transactionId: id, name: "Contract", url: "https://example.com/c", category: "contract", ...more });
    await expect(add({ url: "javascript:alert(1)" })).rejects.toThrow("That is not a web address that can be opened. Copy the document's link and paste it here.");
    await expect(add({ externalSignUrl: "javascript:alert(1)" })).rejects.toThrow("That is not a web address");
    await expect(add({ name: "  " })).rejects.toThrow("Enter a name for the document.");
    const doc = await add({ url: "drive.example.com/c", externalSignUrl: "https://sign.example.com/c" });
    await expect(s.a.mutation(api.documents.update, { id: doc, externalSignUrl: "data:text/html,a.b" })).rejects.toThrow("That is not a web address");
    const [kept] = await s.a.query(api.documents.listByTransaction, { transactionId: id });
    expect([kept.url, kept.externalSignUrl]).toEqual(["https://drive.example.com/c", "https://sign.example.com/c"]);
    await s.a.mutation(api.documents.update, { id: doc, externalSignUrl: "" });
    expect((await s.a.query(api.documents.listByTransaction, { transactionId: id }))[0].externalSignUrl).toBeUndefined();

    await s.t.run((ctx) => ctx.db.patch(doc, { url: "javascript:alert(1)", externalSignUrl: "javascript:alert(2)" }));
    const [old] = await s.a.query(api.documents.listByTransaction, { transactionId: id });
    expect([old.url, old.externalSignUrl]).toEqual(["", undefined]);
  });

  it("refuses a video, which may be a property's reel, and never shows a row of another workspace", async () => {
    const s = await setup();
    const id = await s.deal();
    const film = await storeFile(s.t, "video/mp4");
    expect(await s.a.mutation(api.documents.addFile, { transactionId: id, storageId: film, name: "Film", category: "other" })).toEqual({
      ok: false,
      message: "A video cannot be kept as a deal document. Add a link to it instead.",
    });
    expect(await s.t.run((ctx) => ctx.db.system.get("_storage", film))).not.toBeNull();

    await s.t.run((ctx) =>
      ctx.db.insert("transactionDocuments", { organizationId: s.orgB, transactionId: id, name: "Theirs", url: "https://example.com", category: "other", uploadedAt: 1 }),
    );
    expect(await s.a.query(api.documents.listByTransaction, { transactionId: id })).toEqual([]);
    expect((await s.a.query(api.transactions.forContact, { contactId: s.dana, today: TODAY })).deals[0].documents).toEqual([]);
  });

  it("holds 200 documents on one deal", async () => {
    const s = await setup();
    const id = await s.deal();
    await s.t.run(async (ctx) => {
      for (let n = 0; n < 200; n++) {
        await ctx.db.insert("transactionDocuments", { organizationId: s.orgA, transactionId: id, name: `${n}`, url: "https://example.com", category: "other", uploadedAt: n });
      }
    });
    await expect(
      s.a.mutation(api.documents.create, { transactionId: id, name: "One more", url: "https://example.com", category: "other" }),
    ).rejects.toThrow("holds 200 documents at most");
  });
});

describe("deleting a deal", () => {
  const rows = (s: Setup, id: Id<"transactions">) =>
    s.t.run(async (ctx) => {
      const own = <T extends { transactionId?: unknown }>(all: T[]) => all.filter((row) => row.transactionId === id).length;
      return {
        deal: (await ctx.db.get(id)) !== null,
        items: own(await ctx.db.query("transactionChecklistItems").take(5000)),
        events: own(await ctx.db.query("transactionTimelineEvents").take(5000)),
        documents: own(await ctx.db.query("transactionDocuments").take(5000)),
      };
    });

  it("takes its checklist, timeline, documents and their files, and unlinks its tasks and property; another deal keeps all of its own", async () => {
    const s = await setup();
    const id = await s.deal("1 A St");
    const other = await s.deal("2 A St");
    const [file, otherFile] = [await storeFile(s.t), await storeFile(s.t)];
    for (const [transactionId, storageId] of [[id, file], [other, otherFile]] as const) {
      await s.a.mutation(api.documents.addFile, { transactionId, storageId, name: "Contract", category: "contract" });
    }
    const task = await s.a.mutation(api.tasksCrud.create, { title: "Call", linkedTransactionId: id });
    const otherTask = await s.a.mutation(api.tasksCrud.create, { title: "Call", linkedTransactionId: other });
    const house = await s.a.mutation(api.properties.create, { address: "1 A St" });
    await s.t.run((ctx) => ctx.db.patch(house, { transactionId: id }));
    const before = await rows(s, other);

    expect(await s.a.mutation(api.transactions.remove, { id })).toEqual({ done: true });

    expect(await rows(s, id)).toEqual({ deal: false, items: 0, events: 0, documents: 0 });
    expect(await rows(s, other)).toEqual(before);
    await s.t.run(async (ctx) => {
      expect(await ctx.db.system.get("_storage", file)).toBeNull();
      expect(await ctx.db.system.get("_storage", otherFile)).not.toBeNull();
      expect((await ctx.db.get(task))?.linkedTransactionId).toBeUndefined();
      expect((await ctx.db.get(task))?.title).toBe("Call");
      expect((await ctx.db.get(otherTask))?.linkedTransactionId).toBe(other);
      expect((await ctx.db.get(house))?.transactionId).toBeUndefined();
    });
  });

  it("finishes a large one in batches, and it is out of reach everywhere from the first press", async () => {
    const s = await setup();
    const id = await s.deal("1 A St", { closingDate: day("2026-12-20") });
    const files: Id<"_storage">[] = [];
    for (let n = 0; n < 60; n++) files.push(await storeFile(s.t));
    await s.t.run(async (ctx) => {
      for (const [n, storageId] of files.entries()) {
        await ctx.db.insert("transactionDocuments", { organizationId: s.orgA, transactionId: id, name: `${n}`, url: "https://example.com", storageId, category: "other", uploadedAt: n });
      }
      for (let n = 0; n < 450; n++) {
        await ctx.db.insert("transactionTimelineEvents", { organizationId: s.orgA, transactionId: id, action: "x", timestamp: n });
      }
      for (let n = 0; n < 250; n++) {
        await ctx.db.insert("tasks", { organizationId: s.orgA, title: `${n}`, linkedTransactionId: id, status: "pending", createdAt: n });
      }
    });
    const doc = (await s.a.query(api.documents.listByTransaction, { transactionId: id }))[0]._id;
    const itemId = (await detail(s, id)).checklist[0].id;

    expect(await s.a.mutation(api.transactions.remove, { id })).toEqual({ done: false });

    // Half done underneath, and gone on every screen.
    expect((await rows(s, id)).deal).toBe(true);
    expect(await s.a.query(api.transactions.get, { id })).toBeNull();
    expect((await page(s, { status: "active" })).page).toEqual([]);
    expect(await s.a.query(api.transactions.pickList, {})).toEqual({ deals: [], more: false });
    expect(await s.a.query(api.transactions.forContact, { contactId: s.dana, today: TODAY })).toEqual({ deals: [], more: false });
    expect(await s.a.query(api.documents.listByTransaction, { transactionId: id })).toEqual([]);
    expect((await s.a.query(api.dashboardStats.get, { todayStart: 0, todayEnd: 1 })).activeTransactionCount).toBe(0);
    expect((await s.a.query(api.tasksCrud.list, {})).filter((task) => task.transactionAddress)).toEqual([]);
    // And nothing can be added to it, changed on it, or pointed at it.
    const gone = "Deal not found. It may have been deleted.";
    await expect(s.a.mutation(api.transactions.remove, { id })).rejects.toThrow(gone);
    await expect(s.a.mutation(api.transactions.update, { id, price: 5 })).rejects.toThrow(gone);
    await expect(s.a.mutation(api.transactions.updateStatus, { id, status: "pending" })).rejects.toThrow(gone);
    await expect(s.a.mutation(api.transactions.toggleChecklistItem, { transactionId: id, itemId })).rejects.toThrow(gone);
    await expect(s.a.mutation(api.transactions.addChecklistItem, { transactionId: id, title: "x" })).rejects.toThrow(gone);
    await expect(s.a.mutation(api.documents.create, { transactionId: id, name: "x", url: "https://a.com", category: "other" })).rejects.toThrow(gone);
    await expect(s.a.mutation(api.documents.update, { id: doc, name: "x" })).rejects.toThrow("Document not found");
    await expect(s.a.mutation(api.tasksCrud.create, { title: "x", linkedTransactionId: id })).rejects.toThrow("The deal linked to this task was not found.");

    await settle(s.t);
    expect(await rows(s, id)).toEqual({ deal: false, items: 0, events: 0, documents: 0 });
    await s.t.run(async (ctx) => {
      expect((await ctx.db.query("tasks").take(1000)).filter((task) => task.linkedTransactionId)).toEqual([]);
      expect(await ctx.db.system.query("_storage").take(5)).toEqual([]);
    });
  });

  it("never batches away a deal that is not being deleted", async () => {
    const s = await setup();
    const id = await s.deal();
    await s.t.mutation(internal.transactions.removeInBatches, { id });
    await s.t.mutation(internal.transactions.resumeRemoval, { id });
    await settle(s.t);
    expect((await detail(s, id)).checklist.length).toBeGreaterThan(0);
  });

  it("starts again by itself when its batches stopped part way", async () => {
    const s = await setup();
    const id = await s.deal();
    // What a stopped delete leaves: marked, with things still on it and nothing running.
    await s.t.run((ctx) => ctx.db.patch(id, { deletingAt: Date.now() }));
    await s.t.mutation(internal.transactions.resumeRemoval, { id });
    await settle(s.t);
    expect(await rows(s, id)).toEqual({ deal: false, items: 0, events: 0, documents: 0 });
    expect(await s.t.run((ctx) => ctx.db.query("alerts").take(5))).toEqual([]);
  });

  it("gives up after a day of stopping, tells the workspace once, and plans nothing more", async () => {
    const s = await setup();
    const id = await s.deal();
    await s.t.run((ctx) => ctx.db.patch(id, { deletingAt: Date.now() - 24 * 60 * 60 * 1000 }));
    await s.t.mutation(internal.transactions.resumeRemoval, { id });
    expect(await s.t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(5))).toEqual([]);
    const alerts = await s.t.run((ctx) => ctx.db.query("alerts").take(5));
    expect(alerts).toMatchObject([
      { organizationId: s.orgA, type: "system", message: "The deal “1 A St” was deleted and is off your lists, but after a day of trying some of its records are still stored." },
    ]);
    expect(await s.a.query(api.transactions.get, { id })).toBeNull();
  });

  it("arranges that later check as a large delete begins", async () => {
    const s = await setup();
    const id = await s.deal();
    await s.t.run(async (ctx) => {
      for (let n = 0; n < 200; n++) {
        await ctx.db.insert("transactionTimelineEvents", { organizationId: s.orgA, transactionId: id, action: "x", timestamp: n });
      }
    });
    const pressed = Date.now();
    await s.a.mutation(api.transactions.remove, { id });
    const planned = await s.t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(5));
    const later = planned.filter((job) => job.name.includes("resumeRemoval"));
    expect(later).toHaveLength(1);
    expect(later[0].scheduledTime).toBeGreaterThanOrEqual(pressed + 60 * 60 * 1000);
    await settle(s.t);
    expect((await rows(s, id)).deal).toBe(false);
  });

  it("lets a task be changed while its deal is being deleted, and says there are more deals only when there are", async () => {
    const s = await setup();
    const id = await s.deal();
    const task = await s.a.mutation(api.tasksCrud.create, { title: "Call", linkedTransactionId: id });
    for (let n = 0; n < 25; n++) await s.deal(`More ${n}`);
    await s.t.run((ctx) => ctx.db.patch(id, { deletingAt: 1 }));
    await s.a.mutation(api.tasksCrud.update, { id: task, title: "Call Dana", linkedTransactionId: id });
    expect((await s.t.run((ctx) => ctx.db.get(task)))?.title).toBe("Call Dana");

    const found = await s.a.query(api.transactions.forContact, { contactId: s.dana, today: TODAY });
    expect([found.deals.length, found.more]).toEqual([25, false]);
    await s.t.run(async (ctx) => {
      for (let n = 0; n < 76; n++) {
        await ctx.db.insert("transactions", { organizationId: s.orgA, contactId: s.dana, propertyAddress: `${n}`, type: "buyer", status: "active", createdAt: 1, ...(n < 1 ? { deletingAt: 1 } : {}) });
      }
    });
    const pick = await s.a.query(api.transactions.pickList, {});
    expect([pick.deals.length, pick.more]).toEqual([100, false]);
  });
});

describe("the list of deals", () => {
  it("gives one status at a time, soonest closing first, with the undated ones asked for apart", async () => {
    const s = await setup();
    await s.deal("Later", { closingDate: day("2027-01-20") });
    await s.deal("No date");
    const soon = await s.deal("Soon", { closingDate: day("2026-12-12") });
    const closed = await s.deal("Closed early", { closingDate: day("2026-01-01") });
    const closedLate = await s.deal("Closed late", { closingDate: day("2026-11-01") });
    for (const id of [closed, closedLate]) {
      await s.a.mutation(api.transactions.updateStatus, { id, status: "pending" });
      await s.a.mutation(api.transactions.updateStatus, { id, status: "closed" });
    }
    const addresses = async (args: Parameters<typeof page>[1]) => (await page(s, args)).page.map((row) => row.propertyAddress);
    expect(await addresses({ status: "active", dated: true })).toEqual(["Soon", "Later"]);
    expect(await addresses({ status: "active", dated: false })).toEqual(["No date"]);
    expect(await addresses({ status: "closed" })).toEqual(["Closed late", "Closed early"]);
    expect(await addresses({ status: "canceled" })).toEqual([]);
    expect(await addresses({ status: "active", dated: true, search: " LAT " })).toEqual(["Later"]);
    expect(await addresses({ status: "active", dated: true, search: "dana" })).toEqual(["Soon", "Later"]);

    const itemId = (await detail(s, soon)).checklist[0].id;
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: soon, itemId, dueDate: day("2026-12-09") });
    const [row] = (await page(s, { status: "active", dated: true })).page;
    expect(row).toMatchObject({ contactName: "Dana Buyer", contactGone: false, done: 0, total: 21, late: 1, nextDue: day("2026-12-09") });
  });

  it("goes on from where a page ended, and refuses too large a page or a date that is not one", async () => {
    const s = await setup();
    for (let n = 1; n <= 5; n++) await s.deal(`${n} A St`, { closingDate: day("2026-12-10") + n * DAY });
    const first = await page(s, { status: "active", dated: true }, 2);
    expect(first.isDone).toBe(false);
    const second = await s.a.query(api.transactions.listPage, { today: TODAY, status: "active", dated: true, paginationOpts: { numItems: 50, cursor: first.continueCursor } });
    expect([...first.page, ...second.page].map((row) => row.propertyAddress)).toEqual([1, 2, 3, 4, 5].map((n) => `${n} A St`));
    for (const count of [51, 0, -1, 2.5]) await expect(page(s, { status: "active" }, count)).rejects.toThrow("Ask for 1 to 50 deals at a time");
    await expect(
      s.a.query(api.transactions.listPage, { today: "soon", status: "active", paginationOpts: { numItems: 5, cursor: null } }),
    ).rejects.toThrow("Pick a real date.");
  });

  it("gives one contact's deals with their documents, and says when there are more", async () => {
    const s = await setup();
    const id = await s.deal("1 A St");
    const eve = await createTestContact(s.t, s.orgA, { primaryName: "Eve" });
    await s.a.mutation(api.transactions.create, { contactId: eve, propertyAddress: "Eve's", type: "seller" });
    for (let n = 0; n < 21; n++) {
      await s.a.mutation(api.documents.create, { transactionId: id, name: `Doc ${n}`, url: "https://example.com", category: "other" });
    }
    const found = await s.a.query(api.transactions.forContact, { contactId: s.dana, today: TODAY });
    expect(found.deals.map((d) => d.propertyAddress)).toEqual(["1 A St"]);
    expect(found.deals[0].documents).toHaveLength(20);
    expect(found.deals[0].documents[0].name).toBe("Doc 20");
    expect(found.deals[0].moreDocuments).toBe(true);
    expect(found.more).toBe(false);

    for (let n = 0; n < 25; n++) await s.deal(`More ${n}`);
    const many = await s.a.query(api.transactions.forContact, { contactId: s.dana, today: TODAY });
    expect([many.deals.length, many.more]).toEqual([25, true]);
  });

  it("names the person a new deal is started for, and nobody for someone gone, of another workspace, or no id at all", async () => {
    const s = await setup();
    const eve = await createTestContact(s.t, s.orgA, { primaryName: "Eve" });
    expect(await s.a.query(api.transactions.clientFromAddress, { id: eve })).toEqual({ _id: eve, primaryName: "Eve" });
    expect(await s.b.query(api.transactions.clientFromAddress, { id: eve })).toBeNull();
    for (const id of ["not-an-id", "", s.orgA]) expect(await s.a.query(api.transactions.clientFromAddress, { id })).toBeNull();
    await expect(s.t.query(api.transactions.clientFromAddress, { id: eve })).rejects.toThrow("Not authenticated");
    await s.t.run((ctx) => ctx.db.patch(eve, { deletedAt: 1 }));
    expect(await s.a.query(api.transactions.clientFromAddress, { id: eve })).toBeNull();
  });

  it("offers a task only the open deals, by address, and says when there are more", async () => {
    const s = await setup();
    await s.deal("Zed St");
    await s.deal("Ann St");
    const canceled = await s.deal("Canceled St");
    await s.a.mutation(api.transactions.updateStatus, { id: canceled, status: "canceled" });
    const pick = await s.a.query(api.transactions.pickList, {});
    expect(pick.deals.map((d) => d.propertyAddress)).toEqual(["Ann St", "Zed St"]);
    expect(pick.more).toBe(false);
    await s.t.run(async (ctx) => {
      for (let n = 0; n < 99; n++) {
        await ctx.db.insert("transactions", { organizationId: s.orgA, contactId: s.dana, propertyAddress: `${n}`, type: "buyer", status: "active", createdAt: 1 });
      }
    });
    const many = await s.a.query(api.transactions.pickList, {});
    expect([many.deals.length, many.more]).toEqual([100, true]);
  });
});

describe("who can see and change a deal", () => {
  it("keeps every read and every change inside the workspace", async () => {
    const s = await setup();
    const id = await s.deal("1 A St", { closingDate: day("2026-12-20") });
    const doc = await s.a.mutation(api.documents.create, { transactionId: id, name: "Contract", url: "https://a.com", category: "contract" });
    const itemId = (await detail(s, id)).checklist[0].id;
    const { b } = s;

    expect(await b.query(api.transactions.get, { id })).toBeNull();
    expect((await b.query(api.transactions.listPage, { today: TODAY, status: "active", paginationOpts: { numItems: 5, cursor: null } })).page).toEqual([]);
    expect(await b.query(api.transactions.pickList, {})).toEqual({ deals: [], more: false });
    expect(await b.query(api.transactions.forContact, { contactId: s.dana, today: TODAY })).toEqual({ deals: [], more: false });
    expect(await b.query(api.documents.listByTransaction, { transactionId: id })).toEqual([]);

    const refused = "Deal not found";
    await expect(b.mutation(api.transactions.remove, { id })).rejects.toThrow(refused);
    await expect(b.mutation(api.transactions.update, { id, price: 1 })).rejects.toThrow(refused);
    await expect(b.mutation(api.transactions.toggleChecklistItem, { transactionId: id, itemId })).rejects.toThrow(refused);
    await expect(b.mutation(api.transactions.addChecklistItem, { transactionId: id, title: "x" })).rejects.toThrow(refused);
    await expect(b.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId, title: "x" })).rejects.toThrow(refused);
    await expect(b.mutation(api.transactions.removeChecklistItem, { transactionId: id, itemId })).rejects.toThrow(refused);
    await expect(b.mutation(api.transactions.reorderChecklist, { transactionId: id, itemIds: [itemId] })).rejects.toThrow(refused);
    await expect(b.mutation(api.transactions.shiftDeadlines, { transactionId: id, shiftDays: 1 })).rejects.toThrow(refused);
    await expect(b.mutation(api.documents.update, { id: doc, name: "x" })).rejects.toThrow("Document not found");
    await expect(b.mutation(api.tasksCrud.create, { title: "x", linkedTransactionId: id })).rejects.toThrow("was not found");
    const theirs = await createTestContact(s.t, s.orgB, { primaryName: "Theirs" });
    await expect(s.a.mutation(api.transactions.update, { id, contactId: theirs })).rejects.toThrow("Contact not found");

    await expect(s.t.query(api.transactions.pickList, {})).rejects.toThrow();
    expect((await detail(s, id)).checklist).toHaveLength(21);
  });

  it("lets someone who can only look see a deal and change nothing", async () => {
    const s = await setup();
    const id = await s.deal();
    await s.t.run((ctx) =>
      ctx.db.insert("users", { clerkUserId: "user_look", organizationId: s.orgA, name: "Lee", email: "lee@example.com", role: "assistant", createdAt: 1 }),
    );
    const look = s.t.withIdentity(makeIdentity("org_a", "user_look"));
    expect((await look.query(api.transactions.get, { id }))?.propertyAddress).toBe("1 A St");
    await expect(look.mutation(api.transactions.remove, { id })).rejects.toThrow();
    await expect(look.mutation(api.transactions.update, { id, price: 1 })).rejects.toThrow();
    await expect(look.mutation(api.transactions.updateStatus, { id, status: "pending" })).rejects.toThrow();
    await expect(look.mutation(api.documents.create, { transactionId: id, name: "x", url: "https://a.com", category: "other" })).rejects.toThrow();
    expect((await detail(s, id)).status).toBe("active");
  });
});

describe("every refusal carries its words as data, the only way they reach the screen of a live backend", () => {
  /** What the screen says. As a live backend passes it on: a ConvexError keeps its data, any other error loses its words. */
  const said = (work: Promise<unknown>) =>
    work.then(
      () => "not refused",
      (error: unknown) => {
        const live = error instanceof ConvexError ? Object.assign(new ConvexError(error.data), { message: "Server Error" }) : new Error("Server Error");
        return serverMessage(live, "fallback");
      },
    );

  it("the deal and its checklist", async () => {
    const s = await setup();
    const id = await s.deal("1 A St", { closingDate: day("2026-12-20") });
    const make = (more: object) => s.a.mutation(api.transactions.create, { contactId: s.dana, propertyAddress: "2 A St", type: "buyer" as const, ...more });
    const update = (more: object) => s.a.mutation(api.transactions.update, { id, ...more });
    const item = (await detail(s, id)).checklist[0].id;
    const change = (more: object) => s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: item, ...more });

    expect(await said(make({ propertyAddress: " " }))).toBe(DEAL_MESSAGES.addressMissing);
    expect(await said(make({ propertyAddress: "x".repeat(301) }))).toBe(DEAL_MESSAGES.addressLong);
    expect(await said(make({ price: -1 }))).toBe(DEAL_MESSAGES.price);
    expect(await said(make({ closingDate: 1 }))).toBe(DEAL_MESSAGES.date);
    expect(await said(update({ notes: "x".repeat(10_001) }))).toBe(DEAL_MESSAGES.notesLong);
    expect(await said(change({ title: " " }))).toBe(DEAL_MESSAGES.itemMissing);
    expect(await said(change({ title: "x".repeat(301) }))).toBe(DEAL_MESSAGES.itemLong);
    expect(await said(change({ itemId: "gone" }))).toBe("Checklist item not found. It may have been deleted.");
    expect(await said(s.a.mutation(api.transactions.updateStatus, { id, status: "closed" }))).toBe(DEAL_MESSAGES.closeFromPending);
    expect(await said(s.a.mutation(api.transactions.shiftDeadlines, { transactionId: id, shiftDays: 0.5 }))).toBe(DEAL_MESSAGES.shift);
    await change({ dueDate: day("2099-12-30") });
    expect(await said(s.a.mutation(api.transactions.shiftDeadlines, { transactionId: id, shiftDays: 700 }))).toBe(DEAL_MESSAGES.shiftTooFar);
    await s.t.run(async (ctx) => {
      for (let n = 0; n < CHECKLIST_MAX; n++) {
        await ctx.db.insert("transactionChecklistItems", { organizationId: s.orgA, transactionId: id, itemId: `x${n}`, title: "x", order: 100 + n, completed: false });
      }
    });
    expect(await said(s.a.mutation(api.transactions.addChecklistItem, { transactionId: id, title: "One more" }))).toBe(DEAL_MESSAGES.checklistFull);

    expect(await said(s.b.mutation(api.transactions.remove, { id }))).toBe(DEAL_MESSAGES.notFound);
    const theirs = await createTestContact(s.t, s.orgB, { primaryName: "Theirs" });
    expect(await said(make({ contactId: theirs }))).toBe("Contact not found");
    await s.t.run((ctx) => ctx.db.patch(s.dana, { deletedAt: 1 }));
    expect(await said(make({}))).toBe(DEAL_MESSAGES.contactGone);
  });

  it("its documents", async () => {
    const s = await setup();
    const id = await s.deal();
    const add = (more: object = {}) => s.a.mutation(api.documents.create, { transactionId: id, name: "Contract", url: "https://a.com", category: "contract" as const, ...more });
    expect(await said(add({ name: " " }))).toBe(DEAL_MESSAGES.documentNameMissing);
    expect(await said(add({ name: "x".repeat(201) }))).toBe(DEAL_MESSAGES.documentNameLong);
    expect(await said(add({ url: "javascript:alert(1)" }))).toBe(DEAL_MESSAGES.link);
    const doc = await add();
    expect(await said(s.b.mutation(api.documents.remove, { id: doc }))).toBe("Document not found. It may have been deleted.");
    await s.t.run(async (ctx) => {
      for (let n = 0; n < 200; n++) {
        await ctx.db.insert("transactionDocuments", { organizationId: s.orgA, transactionId: id, name: `${n}`, url: "https://a.com", category: "other", uploadedAt: n });
      }
    });
    expect(await said(add())).toBe(DEAL_MESSAGES.documentsFull);
    await s.a.mutation(api.transactions.remove, { id });
    expect(await said(add())).toBe(DEAL_MESSAGES.notFound);
  });
});

describe("what a new person met on a deal", () => {
  it("starts a deal already under contract when asked, and says so in its timeline; never closed from the start", async () => {
    const s = await setup();
    const id = await s.a.mutation(api.transactions.create, { contactId: s.dana, propertyAddress: "2 B St", type: "buyer", status: "pending" });
    const deal = await detail(s, id);
    expect(deal.status).toBe("pending");
    expect(deal.timeline.map((e) => e.details)).toEqual(["Deal created, already under contract"]);
    expect((await detail(s, await s.deal())).status).toBe("active");
    await expect(
      s.a.mutation(api.transactions.create, { contactId: s.dana, propertyAddress: "3 C St", type: "buyer", status: "closed" as "pending" }),
    ).rejects.toThrow();
  });

  it("marks the closing line of a new deal, and only that one; a line added later never is", async () => {
    const s = await setup();
    const id = await s.deal();
    await s.a.mutation(api.transactions.addChecklistItem, { transactionId: id, title: "Attend closing" });
    const rows = await s.t.run((ctx) => ctx.db.query("transactionChecklistItems").withIndex("by_transactionId", (q) => q.eq("transactionId", id)).collect());
    expect(rows.filter((row) => row.closing).map((row) => row.title)).toEqual(["Attend closing"]);
    expect(rows.every((row) => row.closing !== undefined)).toBe(true);
    const lines = (await detail(s, id)).checklist;
    expect(lines.filter((line) => line.closing)).toHaveLength(1);
    expect(lines.findIndex((line) => line.closing)).toBe(20);
    // Removed, there is no closing line, though another has its words.
    await s.a.mutation(api.transactions.removeChecklistItem, { transactionId: id, itemId: lines[20].id });
    expect((await detail(s, id)).checklist.some((line) => line.closing)).toBe(false);
  });

  it("on a deal made before lines were marked, the first line titled “Attend closing” is the closing line", async () => {
    const s = await setup();
    const id = await s.deal();
    await s.t.run(async (ctx) => {
      for (const row of await ctx.db.query("transactionChecklistItems").withIndex("by_transactionId", (q) => q.eq("transactionId", id)).collect()) {
        await ctx.db.replace(row._id, { ...row, closing: undefined });
      }
    });
    const lines = (await detail(s, id)).checklist;
    expect(lines.filter((line) => line.closing).map((line) => line.title)).toEqual(["Attend closing"]);
  });

  it("puts each change of a date in the timeline, in plain words, and nothing for the same day; a new name is its own line", async () => {
    const s = await setup();
    const id = await s.deal("1 A St", { closingDate: day("2027-01-18") });
    const lines = async () => (await detail(s, id)).timeline.map((e) => e.details).slice(1);
    await s.a.mutation(api.transactions.update, { id, closingDate: day("2027-03-01") });
    await s.a.mutation(api.transactions.update, { id, closingDate: day("2027-03-01"), price: 5 });
    await s.a.mutation(api.transactions.update, { id, clearFields: ["closingDate"] });
    await s.a.mutation(api.transactions.update, { id, closingDate: day("2027-04-02") });
    const item = (await detail(s, id)).checklist[2];
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: item.id, dueDate: day("2027-01-04") });
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: item.id, title: "Open escrow early" });
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: item.id, dueDate: day("2027-01-06") });
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: item.id, dueDate: day("2027-01-06") });
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: item.id, clearDueDate: true });
    expect(await lines()).toEqual([
      "Closing date changed from Jan 18, 2027 to Mar 1, 2027",
      "Closing date removed (it was Mar 1, 2027)",
      "Closing date set: Apr 2, 2027",
      "Date for “Open escrow” set: Jan 4, 2027",
      "Renamed “Open escrow” to “Open escrow early”",
      "Date for “Open escrow early” changed from Jan 4, 2027 to Jan 6, 2027",
      "Date for “Open escrow early” removed (it was Jan 6, 2027)",
    ]);
    // Refused because it was changed somewhere else: nothing changed, nothing said.
    await s.a.mutation(api.transactions.update, { id, closingDate: day("2027-05-01"), expected: { closingDate: day("2027-01-01") } });
    expect(await lines()).toHaveLength(7);
  });

  it("says when a closed deal was closed, from its timeline; a reopened one has no such day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
      const s = await setup();
      const id = await s.deal();
      expect((await detail(s, id)).closedAt).toBeUndefined();
      await s.a.mutation(api.transactions.updateStatus, { id, status: "pending" });
      vi.setSystemTime(new Date("2026-12-15T16:00:00Z"));
      await s.a.mutation(api.transactions.updateStatus, { id, status: "closed" });
      expect((await detail(s, id)).closedAt).toBe(Date.parse("2026-12-15T16:00:00Z"));
      await s.a.mutation(api.transactions.updateStatus, { id, status: "pending" });
      expect((await detail(s, id)).closedAt).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("the list calls late what the deal's page does: the closing line by the deal's closing date, never by an old date of its own", async () => {
    const s = await setup();
    // An older deal: its "Attend closing" had a date of its own, long gone by; its closing date is still ahead.
    const older = await s.t.run(async (ctx) => {
      const id = await ctx.db.insert("transactions", { organizationId: s.orgA, contactId: s.dana, propertyAddress: "9 Old Rd", type: "buyer", status: "active", closingDate: day("2026-12-20"), createdAt: 1 });
      await ctx.db.insert("transactionChecklistItems", { organizationId: s.orgA, transactionId: id, itemId: "x", title: "Attend closing", dueDate: day("2026-12-01"), completed: false, order: 0 });
      return id;
    });
    // A new deal whose closing date has gone by: its closing line is late, on the list as on the page.
    const passed = await s.deal("2 B St", { closingDate: day("2026-12-05") });
    const rows = (await page(s, { status: "active" })).page;
    expect(rows.find((row) => row._id === older)).toMatchObject({ late: 0, nextDue: day("2026-12-20") });
    expect(rows.find((row) => row._id === passed)).toMatchObject({ late: 1 });
  });

  it("leaves a closing line's own date out of the dates of every deal: the deal's closing date is there instead", async () => {
    const s = await setup();
    const id = await s.deal("1 A St", { closingDate: day("2026-12-20") });
    const lines = (await detail(s, id)).checklist;
    await s.t.run(async (ctx) => {
      const rows = await ctx.db.query("transactionChecklistItems").withIndex("by_transactionId", (q) => q.eq("transactionId", id)).collect();
      for (const row of rows) {
        if (row.closing) await ctx.db.patch(row._id, { dueDate: day("2026-12-16") });
        if (row.title === "Open escrow") await ctx.db.patch(row._id, { dueDate: day("2026-12-12") });
      }
      // An older deal, its lines not marked: its "Attend closing" is its closing line, and it has a closing date.
      const older = await ctx.db.insert("transactions", { organizationId: s.orgA, contactId: s.dana, propertyAddress: "9 Old Rd", type: "buyer", status: "active", closingDate: day("2026-12-20"), createdAt: 1 });
      await ctx.db.insert("transactionChecklistItems", { organizationId: s.orgA, transactionId: older, itemId: "x", title: "Attend closing", dueDate: day("2026-12-17"), completed: false, order: 0 });
    });
    expect(lines.some((line) => line.closing)).toBe(true);
    const dates = await s.a.query(api.transactions.openItemDates, { from: "2026-12-01", to: "2026-12-31", paginationOpts: { numItems: 50, cursor: null } });
    expect(dates.page.map((row) => `${row.day} ${row.title}`)).toEqual(["2026-12-12 Open escrow"]);
    expect((await s.a.query(api.transactions.openClosings, { from: "2026-12-01", to: "2026-12-31" })).closings.map((one) => one.day)).toEqual(["2026-12-20", "2026-12-20"]);
  });
});

describe("one rule for the closing line, on the page, the list, the Dates view and the timeline", () => {
  type Line = [itemId: string, title: string, due: string | undefined, order: number];
  /** A deal made before lines were marked: no line has `closing`. */
  const older = (s: Setup, lines: Line[], closingDate?: number) =>
    s.t.run(async (ctx) => {
      const id = await ctx.db.insert("transactions", { organizationId: s.orgA, contactId: s.dana, propertyAddress: "9 Old Rd", type: "buyer", status: "active", closingDate, createdAt: 1 });
      for (const [itemId, title, due, order] of lines) {
        await ctx.db.insert("transactionChecklistItems", { organizationId: s.orgA, transactionId: id, itemId, title, dueDate: due === undefined ? undefined : day(due), completed: false, order });
      }
      return id;
    });
  const dates = async (s: Setup) =>
    (await s.a.query(api.transactions.openItemDates, { from: "2026-12-01", to: "2026-12-31", paginationOpts: { numItems: 50, cursor: null } })).page.map(
      (row) => `${row.day} ${row.title}`,
    );
  const row = async (s: Setup, id: Id<"transactions">) => (await page(s, { status: "active" })).page.find((one) => one._id === id);

  it("an older deal keeps its closing line when an item is added to it", async () => {
    const s = await setup();
    const id = await older(s, [["x", "Attend closing", "2026-12-01", 0]], day("2026-12-20"));
    await s.a.mutation(api.transactions.addChecklistItem, { transactionId: id, title: "Radon test", dueDate: day("2026-12-15") });
    expect((await detail(s, id)).checklist.filter((line) => line.closing).map((line) => line.title)).toEqual(["Attend closing"]);
    expect(await dates(s)).toEqual(["2026-12-15 Radon test"]);
    expect(await row(s, id)).toMatchObject({ late: 0, nextDue: day("2026-12-15") });
  });

  it("with no closing date, the closing line's own date is the only date there is, and counts everywhere", async () => {
    const s = await setup();
    const id = await older(s, [["x", "Attend closing", "2026-12-05", 0]]);
    expect((await detail(s, id)).checklist).toMatchObject([{ title: "Attend closing", closing: true, dueDate: day("2026-12-05") }]);
    expect(await dates(s)).toEqual(["2026-12-05 Attend closing"]);
    expect(await row(s, id)).toMatchObject({ late: 1, nextDue: day("2026-12-05") });
  });

  it("of two lines titled “Attend closing” on an older deal, the first in the checklist's order is the closing line", async () => {
    const s = await setup();
    // Kept in another order than the checklist's.
    const id = await older(s, [["second", "Attend closing", "2026-12-14", 1], ["first", "Attend closing", "2026-12-12", 0]], day("2026-12-20"));
    expect((await detail(s, id)).checklist.map((line) => [line.id, line.closing])).toEqual([["first", true], ["second", false]]);
    expect(await dates(s)).toEqual(["2026-12-14 Attend closing"]);
  });

  it("letting the closing line's own date go says nothing in the timeline where it was not shown; with no closing date it is an ordinary date", async () => {
    const s = await setup();
    const id = await older(s, [["x", "Attend closing", "2026-12-16", 0]], day("2026-12-20"));
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: "x", clearDueDate: true });
    expect((await detail(s, id)).timeline).toEqual([]);
    const none = await older(s, [["y", "Attend closing", "2026-12-16", 0]]);
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: none, itemId: "y", clearDueDate: true });
    expect((await detail(s, none)).timeline.map((e) => e.details)).toEqual(["Date for “Attend closing” removed (it was Dec 16, 2026)"]);
  });

  it("an older deal's closing line renamed stays its closing line, and a line renamed to its words does not become one", async () => {
    const s = await setup();
    const id = await older(s, [["x", "Attend closing", "2026-12-01", 0], ["w", "Walkthrough", "2026-12-15", 1]], day("2026-12-20"));
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: "x", title: "Attend closing at 2pm" });
    // Given "Attend closing" now, the walkthrough is still an ordinary line: the closing line is the renamed one.
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: "w", title: "Attend closing" });
    expect((await detail(s, id)).checklist.map((line) => [line.title, line.closing])).toEqual([
      ["Attend closing at 2pm", true],
      ["Attend closing", false],
    ]);
    expect(await dates(s)).toEqual(["2026-12-15 Attend closing"]);
    expect(await row(s, id)).toMatchObject({ late: 0 });
  });

  it("moving the open dates leaves alone a closing line's own date that is not shown", async () => {
    const s = await setup();
    const id = await older(s, [["x", "Attend closing", "2026-12-16", 0], ["w", "Walkthrough", "2026-12-12", 1]], day("2026-12-20"));
    await s.a.mutation(api.transactions.shiftDeadlines, { transactionId: id, shiftDays: 2 });
    expect((await detail(s, id)).checklist.map((line) => [line.title, line.dueDate])).toEqual([
      ["Attend closing", day("2026-12-16")],
      ["Walkthrough", day("2026-12-14")],
    ]);
  });
});

describe("what the 20th walk met", () => {
  const datesWithFlags = async (s: Setup) =>
    (await s.a.query(api.transactions.openItemDates, { from: "2026-12-01", to: "2026-12-31", paginationOpts: { numItems: 50, cursor: null } })).page.map(
      (row) => `${row.day} ${row.title}${row.afterClosing ? " (after the closing date)" : ""}`,
    );
  const dated = (s: Setup, id: Id<"transactions">, dates: Record<string, string>) =>
    s.t.run(async (ctx) => {
      const rows = await ctx.db.query("transactionChecklistItems").withIndex("by_transactionId", (q) => q.eq("transactionId", id)).take(200);
      for (const row of rows) if (dates[row.title]) await ctx.db.patch(row._id, { dueDate: day(dates[row.title]) });
    });

  it("the Dates view says which open dates come after their deal's closing date", async () => {
    const s = await setup();
    const closing = await s.deal("1 A St", { closingDate: day("2026-12-15") });
    const none = await s.deal("2 B St");
    await dated(s, closing, { "Open escrow": "2026-12-12", "Order title search": "2026-12-20" });
    await dated(s, none, { "Open escrow": "2026-12-22" });
    expect(await datesWithFlags(s)).toEqual(["2026-12-12 Open escrow", "2026-12-20 Order title search (after the closing date)", "2026-12-22 Open escrow"]);
  });

  it("a checklist line renamed is told in the timeline; one given the same name is not", async () => {
    const s = await setup();
    const id = await s.deal();
    const [first] = (await detail(s, id)).checklist;
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: first.id, title: `${first.title} soon` });
    await s.a.mutation(api.transactions.updateChecklistItem, { transactionId: id, itemId: first.id, title: ` ${first.title} soon ` });
    const lines = (await detail(s, id)).timeline.map((event) => event.details);
    expect(lines.filter((line) => line?.startsWith("Renamed"))).toEqual([`Renamed “${first.title}” to “${first.title} soon”`]);
  });

  it("the Closed list knows the day each deal was closed, where it is known", async () => {
    const s = await setup();
    const id = await s.deal("1 A St", { closingDate: day("2027-01-21") });
    const open = await s.deal("2 B St");
    await s.a.mutation(api.transactions.updateStatus, { id, status: "pending" });
    const before = Date.now();
    await s.a.mutation(api.transactions.updateStatus, { id, status: "closed" });
    const [closed] = (await page(s, { status: "closed" })).page;
    expect(closed._id).toBe(id);
    expect(closed.closedAt).toBeGreaterThanOrEqual(before);
    expect((await detail(s, id)).closedAt).toBe(closed.closedAt);
    expect((await page(s, { status: "active" })).page.find((row) => row._id === open)?.closedAt).toBeUndefined();
    // Closed before moves were kept: not known, and nothing is made up.
    const old = await s.t.run((ctx) =>
      ctx.db.insert("transactions", { organizationId: s.orgA, contactId: s.dana, propertyAddress: "9 Old Rd", type: "buyer", status: "closed", closingDate: day("2026-01-02"), createdAt: 1 }),
    );
    expect((await page(s, { status: "closed" })).page.find((row) => row._id === old)?.closedAt).toBeUndefined();
  });
});

describe("an Inspection line in the starting checklist (the owner, 2026-12-14)", () => {
  const titles = (deal: { checklist: { title: string }[] }) => deal.checklist.map((item) => item.title);

  it("a new buyer deal has it between ordering the inspection and reviewing its report, in order, its closing line still last", async () => {
    const s = await setup();
    const deal = await detail(s, await s.deal());
    expect(titles(deal).slice(2, 6)).toEqual(["Open escrow", "Order home inspection", "Inspection", "Review inspection report"]);
    expect(deal.checklist).toHaveLength(21);
    expect(deal.checklist.map((item) => item.order)).toEqual([...Array(21).keys()]);
    expect(deal.checklist.filter((item) => item.closing).map((item) => item.title)).toEqual(["Attend closing"]);
    expect(deal.checklist.at(-1)).toMatchObject({ title: "Attend closing", closing: true });
  });

  it("a new dual deal has it once, in the same place; a seller deal keeps its buyer's inspection period", async () => {
    const s = await setup();
    const dual = await s.a.query(api.transactions.get, {
      id: await s.a.mutation(api.transactions.create, { contactId: s.dana, propertyAddress: "2 A St", type: "dual" }),
    });
    expect(titles(dual!).filter((title) => title === "Inspection")).toHaveLength(1);
    expect(titles(dual!).slice(3, 6)).toEqual(["Order home inspection", "Inspection", "Review inspection report"]);
    expect(dual!.checklist.map((item) => item.order)).toEqual([...Array(dual!.checklist.length).keys()]);
    const seller = await s.a.query(api.transactions.get, {
      id: await s.a.mutation(api.transactions.create, { contactId: s.dana, propertyAddress: "3 A St", type: "seller" }),
    });
    expect(titles(seller!)).not.toContain("Inspection");
    expect(titles(seller!)).toContain("Buyer inspection period");
    expect(seller!.checklist).toHaveLength(16);
  });

  it("a deal made before keeps its checklist as it was: nothing is added to it", async () => {
    const s = await setup();
    const id = await s.deal();
    const inspection = (await detail(s, id)).checklist.find((item) => item.title === "Inspection")!;
    // As a deal from before the line: its checklist without it.
    await s.a.mutation(api.transactions.removeChecklistItem, { transactionId: id, itemId: inspection.id });
    await s.a.mutation(api.transactions.update, { id, propertyAddress: "1 A Street" });
    await s.a.mutation(api.transactions.updateStatus, { id, status: "pending" });
    const after = await detail(s, id);
    expect(titles(after)).not.toContain("Inspection");
    expect(after.checklist).toHaveLength(20);
  });
});
