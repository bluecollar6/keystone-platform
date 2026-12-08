import { describe, it, expect, vi } from "vitest";
import type { FunctionReturnType } from "convex/server";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import { contactNameKey } from "../lib/contactPaging";

type T = ReturnType<typeof createTestConvex>;
type Sort = "name" | "createdAt" | "lastContactedAt" | "behavioralScore";
type Filter = { search?: string; tag?: string; source?: "referral"; unsubscribedOnly?: boolean };

const pad = (i: number) => String(i).padStart(3, "0");
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The 600 imported names, spread A–Z in order, with a lowercase web lead and an accented name. */
function nameFor(i: number) {
  if (i === 590) return "zelda young";
  if (i === 595) return "Émile Zola";
  return `${LETTERS[Math.floor((i * 26) / 600)]}ow ${pad(i)}`;
}
const emailFor = (i: number) => `person${pad(i + 1)}@example.com`;

/** A 600-contact workspace (A), brought in through the real import, plus a 10-contact workspace (B). */
async function seeded() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const asA = t.withIdentity(makeIdentity("org_a"));
  const asB = t.withIdentity(makeIdentity("org_b", "user_b"));

  for (let batch = 0; batch < 6; batch++) {
    const contacts = Array.from({ length: 100 }, (_, j) => {
      const i = batch * 100 + j;
      return {
        primaryName: nameFor(i),
        primaryEmail: emailFor(i),
        ...(i === 300 ? { primaryPhone: "239-555-0300" } : {}),
        ...(i % 50 === 0 ? { source: "referral" } : {}),
        ...(i === 550 || i === 560 ? { tags: ["Boat Owner"] } : {}),
        ...(i === 10 ? { tags: ["Gone Tag"] } : {}),
      };
    });
    const result = await asA.mutation(api.contactImport.importBatch, { contacts, duplicateAction: "skip" });
    expect(result.created).toBe(100);
  }
  const idOf = async (i: number) =>
    (await t.run((ctx) =>
      ctx.db.query("contacts").withIndex("by_organizationId_email", (q) => q.eq("organizationId", orgA).eq("primaryEmail", emailFor(i))).unique(),
    ))!._id;

  for (const i of [10, 20, 30]) await asA.mutation(api.contacts.remove, { id: await idOf(i) });
  await asA.mutation(api.contacts.toggleUnsubscribe, { id: await idOf(570) });
  const contacted: [number, number][] = [[100, 1000], [200, 3000], [300, 2000]];
  for (const [i, at] of contacted) {
    const id = await idOf(i);
    await t.run((ctx) => ctx.db.patch(id, { lastContactedAt: at }));
  }
  const aaron = await asA.mutation(api.contacts.create, { primaryName: "Aaron Newman" });
  for (let i = 0; i < 10; i++) {
    await asB.mutation(api.contacts.create, { primaryName: `B Person ${i}`, tags: ["Boat Owner"], source: "referral" });
  }
  return { t, orgA, orgB, asA, asB, idOf, aaron };
}

type Caller = Awaited<ReturnType<typeof seeded>>["asA"];

/** Every page, joined, for one order and filter. */
async function everything(as: Caller, sort: Sort, descending = false, filter: Filter = {}, numItems = 200) {
  const rows: FunctionReturnType<typeof api.contacts.listPage>["page"] = [];
  let cursor: string | null = null;
  for (let guard = 0; guard < 50; guard++) {
    const page: FunctionReturnType<typeof api.contacts.listPage> = await as.query(api.contacts.listPage, { paginationOpts: { numItems, cursor }, sort, descending, ...filter });
    rows.push(...page.page);
    if (page.isDone) return rows;
    cursor = page.continueCursor;
  }
  throw new Error("Never finished");
}

describe("contacts.listPage: the whole list, page by page, on the server", () => {
  it("gives everyone once in name order, deleted contacts left out, capitals and accents ignored", async () => {
    const { asA } = await seeded();
    const rows = await everything(asA, "name");
    expect(rows).toHaveLength(598);
    expect(new Set(rows.map((r) => r._id)).size).toBe(598);
    const keys = rows.map((r) => contactNameKey(r.primaryName));
    expect(keys).toEqual([...keys].sort());
    for (const gone of [nameFor(10), nameFor(20), nameFor(30)]) expect(rows.some((r) => r.primaryName === gone)).toBe(false);
    // "zelda young" sorts among the Z's, not after them; "Émile Zola" among the E's.
    const zelda = keys.indexOf("zelda young");
    expect([keys[zelda - 1][0], keys[zelda + 1][0]]).toEqual(["y", "z"]);
    const emile = keys.indexOf("emile zola");
    expect([keys[emile - 1][0], keys[emile + 1][0]]).toEqual(["d", "e"]);
    // Only what the list draws comes back.
    expect(Object.keys(rows[0]).sort()).toEqual(expect.arrayContaining(["_creationTime", "_id", "primaryName"]));
    expect(rows.find((r) => r.primaryName === "zelda young")).not.toHaveProperty("organizationId");
  });

  it("sorts by date added and by last contact across everyone", async () => {
    const { asA, idOf } = await seeded();
    const newest = await everything(asA, "createdAt", true);
    expect(newest[0].primaryName).toBe("Aaron Newman");
    expect(newest).toHaveLength(598);

    const ascending = await everything(asA, "lastContactedAt");
    expect(ascending.slice(0, 595).some((r) => [100, 200, 300].map(nameFor).includes(r.primaryName))).toBe(false);
    const descending = await everything(asA, "lastContactedAt", true);
    expect(descending.slice(0, 3).map((r) => r._id)).toEqual([await idOf(200), await idOf(300), await idOf(100)]);
  });

  it("filters and searches across every page, not just the first 500", async () => {
    const { asA } = await seeded();
    const boat = await everything(asA, "name", false, { tag: "Boat Owner" });
    expect(boat.map((r) => r.primaryName)).toEqual([nameFor(550), nameFor(560)]);
    const stopped = await everything(asA, "name", false, { unsubscribedOnly: true });
    expect(stopped.map((r) => r.primaryName)).toEqual([nameFor(570)]);
    expect(await everything(asA, "name", false, { source: "referral" })).toHaveLength(12);

    const find = async (search: string) => (await everything(asA, "name", false, { search })).map((r) => r.primaryName);
    expect(await find("zelda")).toEqual(["zelda young"]);
    expect(await find("ZOLA")).toEqual(["Émile Zola"]);
    expect(await find("person591@")).toEqual(["zelda young"]);
    expect(await find("555-0300")).toEqual([nameFor(300)]);
    expect(await find("  zelda  ")).toEqual(["zelda young"]);
  });

  it("refuses more than 500 at a time, a search that is too long, and anyone not signed in", async () => {
    const { t, asA } = await seeded();
    const args = { sort: "name" as const, descending: false };
    await expect(asA.query(api.contacts.listPage, { ...args, paginationOpts: { numItems: 501, cursor: null } })).rejects.toThrow(
      "Ask for fewer contacts at a time",
    );
    await expect(
      asA.query(api.contacts.listPage, { ...args, search: "x".repeat(201), paginationOpts: { numItems: 10, cursor: null } }),
    ).rejects.toThrow("too long");
    await expect(t.query(api.contacts.listPage, { ...args, paginationOpts: { numItems: 10, cursor: null } })).rejects.toThrow();
  });

  it("never shows one workspace another's contacts, in any order or filter, even with its cursor", async () => {
    const { asA, asB } = await seeded();
    const aIds = new Set((await everything(asA, "name")).map((r) => r._id));
    for (const sort of ["name", "createdAt", "lastContactedAt", "behavioralScore"] as const) {
      for (const filter of [{}, { tag: "Boat Owner" }, { source: "referral" as const }, { search: "ow" }]) {
        const rows = await everything(asB, sort, false, filter);
        expect(rows.every((r) => !aIds.has(r._id))).toBe(true);
      }
    }
    expect(await everything(asB, "name")).toHaveLength(10);
    const first = await asA.query(api.contacts.listPage, { paginationOpts: { numItems: 100, cursor: null }, sort: "name", descending: false });
    try {
      const borrowed = await asB.query(api.contacts.listPage, {
        paginationOpts: { numItems: 100, cursor: first.continueCursor }, sort: "name", descending: false,
      });
      expect(borrowed.page.every((r) => !aIds.has(r._id))).toBe(true);
    } catch {
      // A cursor from another query may also be refused outright; either way nothing of A's is shown.
    }
  });
});

describe("contacts.list and tags.list read only a bounded part of the workspace", () => {
  it("contacts.list gives the first 500 by name, never deleted ones, and at most 500", async () => {
    const { asA } = await seeded();
    const list = await asA.query(api.contacts.list, {});
    expect(list).toHaveLength(500);
    const keys = list.map((c) => c.nameKey);
    expect(keys).toEqual(list.map((c) => contactNameKey(c.primaryName)).sort());
    expect(list.some((c) => c.deletedAt)).toBe(false);
    expect(await asA.query(api.contacts.list, { limit: 1000 })).toHaveLength(500);
    expect((await asA.query(api.contacts.list, { search: "zelda" })).map((c) => c.primaryName)).toEqual(["zelda young"]);
    expect(await asA.query(api.contacts.list, { limit: 3 })).toHaveLength(3);
  });

  it("tags.list leaves out deleted contacts and other workspaces, and says when it has seen everyone", async () => {
    const { t, asA, asB } = await seeded();
    const { tags, complete } = await asA.query(api.tags.list, {});
    expect(complete).toBe(true);
    expect(tags.find((tag) => tag.name === "Boat Owner")?.count).toBe(2);
    expect(tags.some((tag) => tag.name === "Gone Tag")).toBe(false);
    expect(tags.find((tag) => tag.name === "SOI")?.count).toBe(0);
    expect((await asB.query(api.tags.list, {})).tags.find((tag) => tag.name === "Boat Owner")?.count).toBe(10);

    const big = await createTestOrg(t, { clerkOrgId: "org_big", subdomain: "big", ownerId: "user_big" });
    await t.run(async (ctx) => {
      for (let i = 0; i < 4001; i++) {
        await ctx.db.insert("contacts", { organizationId: big, primaryName: `P ${i}`, nameKey: `p ${i}`, tags: ["Lead"], createdAt: i });
      }
    });
    const huge = await t.withIdentity(makeIdentity("org_big", "user_big")).query(api.tags.list, {});
    expect(huge.complete).toBe(false);
    expect(huge.tags.find((tag) => tag.name === "Lead")?.count).toBe(4000);
  });
});

describe("nameKey is kept wherever a name is written, and backfilled for older contacts", () => {
  it("is set by create, a rename, the import (new and overwritten), open house sign-in and portal sign-up", async () => {
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
    const asA = t.withIdentity(makeIdentity("org_a"));
    const keyOf = async (id: Id<"contacts">) => (await t.run((ctx) => ctx.db.get(id)))?.nameKey;
    const byEmail = async (email: string) =>
      (await t.run((ctx) =>
        ctx.db.query("contacts").withIndex("by_organizationId_email", (q) => q.eq("organizationId", org).eq("primaryEmail", email)).unique(),
      ))!;

    const id = await asA.mutation(api.contacts.create, { primaryName: "  Ángela Ruiz " });
    expect(await keyOf(id)).toBe("angela ruiz");
    await asA.mutation(api.contacts.update, { id, primaryName: "Zoë Brand" });
    expect(await keyOf(id)).toBe("zoe brand");
    await asA.mutation(api.contacts.update, { id, notes: "No name change" });
    expect(await keyOf(id)).toBe("zoe brand");

    await asA.mutation(api.contactImport.importBatch, { duplicateAction: "skip", contacts: [{ primaryName: "Imported Íris", primaryEmail: "iris@example.com" }] });
    expect((await byEmail("iris@example.com")).nameKey).toBe("imported iris");
    await asA.mutation(api.contactImport.importBatch, { duplicateAction: "overwrite", contacts: [{ primaryName: "Renamed Iris", primaryEmail: "iris@example.com" }] });
    expect((await byEmail("iris@example.com")).nameKey).toBe("renamed iris");

    await t.mutation(internal.openHouse.storeRegistration, { organizationId: org, name: "Ópen House", email: "visitor@example.com", phone: "239-555-0100" });
    expect((await byEmail("visitor@example.com")).nameKey).toBe("open house");
    await t.mutation(internal.portalData.storeContactForm, { organizationId: org, name: "Web Lead", email: "lead@example.com" });
    expect((await byEmail("lead@example.com")).nameKey).toBe("web lead");
  });

  it("backfillNameKeys fills every contact without one and carries on by itself until done", async () => {
    vi.useFakeTimers();
    const t = createTestConvex();
    const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
    await t.run(async (ctx) => {
      for (let i = 0; i < 450; i++) {
        await ctx.db.insert("contacts", { organizationId: org, primaryName: `Élan ${pad(i)}`, createdAt: i });
      }
      await ctx.db.insert("contacts", { organizationId: org, primaryName: "Stale", nameKey: "wrong", createdAt: 1 });
    });
    const first = await t.mutation(internal.contacts.backfillNameKeys, { cursor: null });
    expect(first).toEqual({ updated: 200, isDone: false });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    vi.useRealTimers();
    const all = await t.run((ctx) => ctx.db.query("contacts").collect());
    expect(all.every((c) => c.nameKey === contactNameKey(c.primaryName))).toBe(true);
    expect(all.find((c) => c.primaryName === "Stale")?.nameKey).toBe("stale");
  });
});
