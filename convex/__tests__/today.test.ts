import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import { OPEN_HOUSE_VISITS_MAX } from "../lib/openHouseVisits";
import {
  OPEN_HOUSES_SHOWN,
  OPEN_HOUSE_FOLLOW_UP_DAYS,
  SHOWINGS_SHOWN,
  TICKED_SHOWINGS_READ,
  TODAY_FOLLOW_UPS,
  daysBefore,
  firstOpenHouseDay,
} from "../lib/todayFollowUps";

// A13: Today's "To get back to": showings ticked to get back to the agent, and open houses of the last two weeks.
// Read by this workspace's own indexes, bounded; nothing is sent.

afterEach(() => {
  vi.useRealTimers();
});

const TODAY = "2026-12-20";

async function setup() {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T15:00:00Z") });
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const house = (organizationId: Id<"organizations">, address: string, extra: Record<string, unknown> = {}) =>
    t.run((ctx) =>
      ctx.db.insert("properties", { organizationId, address, stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, createdAt: 1, ...extra } as never),
    ) as Promise<Id<"properties">>;
  const [heron, egret, theirs] = [await house(orgA, "48 Heron Lane"), await house(orgA, "7 Egret Court"), await house(orgB, "9 Bay St")];
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1 });
  });
  const showing = (organizationId: Id<"organizations">, propertyId: Id<"properties">, date: string, extra: Record<string, unknown> = {}) =>
    t.run((ctx) =>
      ctx.db.insert("propertyShowings", {
        organizationId, propertyId, date, time: "14:00", priceCameUp: false, conditionCameUp: false, followUp: true,
        createdAt: 1, updatedAt: 100, updatedBy: "x", ...extra,
      }),
    );
  const visits = async (organizationId: Id<"organizations">, propertyId: Id<"properties">, visitedOn: string, people: number, createdAt = 1) => {
    await t.run(async (ctx) => {
      for (let i = 0; i < people; i++) {
        const contactId = await ctx.db.insert("contacts", { organizationId, primaryName: `Visitor ${i}`, createdAt: 1 });
        await ctx.db.insert("openHouseVisits", { organizationId, propertyId, contactId, visitedOn, sheetName: `Visitor ${i}`, enteredBy: "x", createdAt });
      }
    });
  };
  const owner = t.withIdentity(makeIdentity("org_a"));
  const helper = t.withIdentity(makeIdentity("org_a", "user_helper"));
  const stranger = t.withIdentity(makeIdentity("org_b", "user_b"));
  const rows = async (who = owner) => (await who.query(api.today.followUps, { today: TODAY })).rows;
  return { t, orgA, orgB, heron, egret, theirs, showing, visits, owner, helper, stranger, rows };
}

describe("A13: Today's To get back to", () => {
  it("lists ticked showings oldest first, then the open houses of the last two weeks with how many came", async () => {
    const { orgA, heron, egret, showing, visits, rows } = await setup();
    await showing(orgA, heron, "2026-12-18", { showingAgent: "Sam Lee", brokerage: "Gulf Realty" });
    await showing(orgA, egret, "2026-12-10");
    await showing(orgA, heron, "2026-12-19", { followUp: false });
    await visits(orgA, heron, "2026-12-12", 6);
    await visits(orgA, egret, "2026-12-19", 1);
    const listed = await rows();
    expect(listed.map((row) => (row.kind === "showing" ? `showing ${row.address} ${row.when}` : `open house ${row.address} ${row.visitedOn} ${row.people}`))).toEqual([
      "showing 7 Egret Court December 10, 2026, 2:00 PM",
      "showing 48 Heron Lane December 18, 2026, 2:00 PM",
      "open house 48 Heron Lane 2026-12-12 6",
      "open house 7 Egret Court 2026-12-19 1",
    ]);
    expect(listed[1]).toMatchObject({ showingAgent: "Sam Lee", brokerage: "Gulf Realty" });
  });

  it(`open houses are listed for ${OPEN_HOUSE_FOLLOW_UP_DAYS} days, today included, and the screen says so`, async () => {
    const { orgA, heron, visits, rows } = await setup();
    expect(firstOpenHouseDay(TODAY)).toBe("2026-12-07");
    await visits(orgA, heron, "2026-12-07", 2);
    await visits(orgA, heron, "2026-12-06", 3);
    expect((await rows()).map((row) => (row.kind === "openHouse" ? row.visitedOn : row.kind))).toEqual(["2026-12-07"]);
    expect(TODAY_FOLLOW_UPS.intro).toContain("open houses from the last two weeks");
    expect(daysBefore("2026-03-01", 1)).toBe("2026-02-28");
  });

  it("never shows another workspace's showings or open houses, and they never see ours", async () => {
    const { orgA, orgB, heron, theirs, showing, visits, rows, stranger } = await setup();
    await showing(orgB, theirs, "2026-12-18");
    await visits(orgB, theirs, "2026-12-18", 4);
    expect(await rows()).toEqual([]);
    await showing(orgA, heron, "2026-12-18");
    expect((await rows(stranger)).map((row) => row.address)).toEqual(["9 Bay St", "9 Bay St"]);
  });

  it("an archived or removed house is left out", async () => {
    const { t, orgA, heron, egret, showing, visits, rows, owner } = await setup();
    await showing(orgA, heron, "2026-12-18");
    await visits(orgA, egret, "2026-12-18", 2);
    await t.run((ctx) => ctx.db.patch(heron, { archivedAt: 5 }));
    expect((await rows()).map((row) => row.address)).toEqual(["7 Egret Court"]);
    expect(await t.run((ctx) => ctx.db.query("openHouseFollowUps").collect())).toEqual([]);
    await owner.mutation(api.today.openHouseFollowedUp, { propertyId: egret, visitedOn: "2026-12-18" });
    expect(await owner.mutation(api.propertyRemove.remove, { id: egret })).toEqual({ ok: true });
    expect(await rows()).toEqual([]);
    // Its Done marks go with it.
    expect(await t.run((ctx) => ctx.db.query("openHouseFollowUps").collect())).toEqual([]);
  });

  it("Done on a showing clears the showing's own tick (the same fact), and Undo puts it back", async () => {
    const { t, orgA, heron, showing, rows, owner } = await setup();
    const id = await showing(orgA, heron, "2026-12-18");
    const [row] = await rows();
    if (row.kind !== "showing") throw new Error("a showing");
    const done = await owner.mutation(api.propertyShowings.setFollowUp, { id, followUp: false, basedOn: row.updatedAt });
    if (!done.ok) throw new Error("done");
    expect((await t.run((ctx) => ctx.db.get(id)))?.followUp).toBe(false);
    expect(await rows()).toEqual([]);
    await owner.mutation(api.propertyShowings.setFollowUp, { id, followUp: true, basedOn: done.updatedAt });
    expect(await rows()).toHaveLength(1);
    // A copy saved elsewhere since is never written over, and one that is gone is not an error either.
    expect(await owner.mutation(api.propertyShowings.setFollowUp, { id, followUp: false, basedOn: row.updatedAt })).toEqual({ ok: false });
    expect(await rows()).toHaveLength(1);
    await t.run((ctx) => ctx.db.delete(id));
    expect(await owner.mutation(api.propertyShowings.setFollowUp, { id, followUp: false, basedOn: row.updatedAt })).toEqual({ ok: false });
  });

  it("Done on an open house takes it off Today, one mark however often pressed; Undo lists it again", async () => {
    const { orgA, heron, visits, rows, owner, t } = await setup();
    const day = { propertyId: heron, visitedOn: "2026-12-12" };
    await visits(orgA, heron, "2026-12-12", 3);
    const first = await owner.mutation(api.today.openHouseFollowedUp, day);
    if (!first.ok) throw new Error("marked");
    expect(first.before).toBeNull();
    const second = await owner.mutation(api.today.openHouseFollowedUp, day);
    if (!second.ok) throw new Error("marked");
    expect(second.before).toBe(first.doneAt);
    expect(await rows()).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("openHouseFollowUps").collect())).toHaveLength(1);
    // The first press's Undo is too late: it was marked again since, and that mark stays.
    expect(await owner.mutation(api.today.openHouseFollowUpUndo, { ...day, doneAt: first.doneAt, before: first.before })).toEqual({ ok: false });
    expect(await rows()).toEqual([]);
    expect(await owner.mutation(api.today.openHouseFollowUpUndo, { ...day, doneAt: second.doneAt, before: null })).toEqual({ ok: true });
    expect((await rows()).map((row) => row.kind)).toEqual(["openHouse"]);
  });

  it("a visitor typed in after Done brings the open house back and says so; Done again takes it off, and its Undo only goes back one", async () => {
    const { t, orgA, heron, visits, rows, owner } = await setup();
    const day = { propertyId: heron, visitedOn: "2026-12-12" };
    await visits(orgA, heron, "2026-12-12", 3);
    expect((await rows())[0]).not.toHaveProperty("addedSinceDone");
    await owner.mutation(api.today.openHouseFollowedUp, day);
    expect(await rows()).toEqual([]);

    vi.setSystemTime(new Date("2026-12-20T16:00:00Z"));
    await visits(orgA, heron, "2026-12-12", 1, Date.now());
    expect((await rows())[0]).toMatchObject({ kind: "openHouse", people: 4, addedSinceDone: 1 });
    await visits(orgA, heron, "2026-12-12", 1, Date.now());
    expect((await rows())[0]).toMatchObject({ people: 5, addedSinceDone: 2 });

    vi.setSystemTime(new Date("2026-12-20T17:00:00Z"));
    const again = await owner.mutation(api.today.openHouseFollowedUp, day);
    if (!again.ok) throw new Error("marked");
    expect(await rows()).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("openHouseFollowUps").collect())).toHaveLength(1);
    await owner.mutation(api.today.openHouseFollowUpUndo, { ...day, doneAt: again.doneAt, before: again.before });
    expect((await rows())[0]).toMatchObject({ people: 5, addedSinceDone: 2 });
    expect(TODAY_FOLLOW_UPS.addedSinceDone(1)).toBe("Back on this list: 1 more person was added since this was marked done.");
    expect(TODAY_FOLLOW_UPS.addedSinceDone(2)).toBe("Back on this list: 2 more people were added since this was marked done.");
  });

  it("a day nobody came cannot be marked done", async () => {
    const { t, orgA, heron, visits, owner } = await setup();
    await visits(orgA, heron, "2026-12-12", 1);
    for (const visitedOn of ["2026-12-13", "not a day"]) {
      expect(await owner.mutation(api.today.openHouseFollowedUp, { propertyId: heron, visitedOn })).toEqual({ ok: false });
    }
    expect(await t.run((ctx) => ctx.db.query("openHouseFollowUps").collect())).toEqual([]);
  });

  it("a viewer sees the list but cannot mark anything done; nobody can mark another workspace's", async () => {
    const { orgA, heron, showing, visits, rows, owner, helper, stranger } = await setup();
    const id = await showing(orgA, heron, "2026-12-18");
    await visits(orgA, heron, "2026-12-12", 1);
    expect(await rows(helper)).toHaveLength(2);
    await expect(helper.mutation(api.propertyShowings.setFollowUp, { id, followUp: false, basedOn: 100 })).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.today.openHouseFollowedUp, { propertyId: heron, visitedOn: "2026-12-12" })).rejects.toThrow("but not change it");
    expect(await stranger.mutation(api.propertyShowings.setFollowUp, { id, followUp: false, basedOn: 100 })).toEqual({ ok: false });
    await expect(stranger.mutation(api.today.openHouseFollowedUp, { propertyId: heron, visitedOn: "2026-12-12" })).rejects.toThrow(/Property not found/);
    expect(await rows(helper)).toHaveLength(2);
    // A viewer cannot undo, and another workspace's Undo cannot touch our mark, even knowing it.
    const mark = await owner.mutation(api.today.openHouseFollowedUp, { propertyId: heron, visitedOn: "2026-12-12" });
    if (!mark.ok) throw new Error("marked");
    const back = { propertyId: heron, visitedOn: "2026-12-12", doneAt: mark.doneAt, before: null };
    await expect(helper.mutation(api.today.openHouseFollowUpUndo, back)).rejects.toThrow("but not change it");
    await stranger.mutation(api.today.openHouseFollowUpUndo, back);
    expect((await rows(helper)).map((row) => row.kind)).toEqual(["showing"]);
  });

  it("old ticks on an archived house never hide a live showing", async () => {
    const { t, orgA, heron, egret, showing, owner } = await setup();
    for (let day = 1; day <= 21; day++) await showing(orgA, heron, `2026-11-${String(day).padStart(2, "0")}`);
    await t.run((ctx) => ctx.db.patch(heron, { archivedAt: 5 }));
    const archivedOnly = await owner.query(api.today.followUps, { today: TODAY });
    expect(archivedOnly).toEqual({ rows: [], moreShowings: { count: 0, maybe: false }, moreOpenHouses: { count: 0, maybe: false } });
    await showing(orgA, egret, "2026-12-18");
    const found = await owner.query(api.today.followUps, { today: TODAY });
    expect(found.rows.map((row) => row.address)).toEqual(["7 Egret Court"]);
    expect(found.moreShowings).toEqual({ count: 0, maybe: false });
  });

  it("twenty old showings never hide an open house; each kind has its own limit and its own count", async () => {
    const { orgA, heron, showing, visits, owner } = await setup();
    for (let day = 1; day <= 20; day++) await showing(orgA, heron, `2026-11-${String(day).padStart(2, "0")}`);
    await visits(orgA, heron, "2026-12-12", 1);
    const found = await owner.query(api.today.followUps, { today: TODAY });
    expect(found.rows.map((row) => row.kind)).toEqual([...Array(SHOWINGS_SHOWN).fill("showing"), "openHouse"]);
    expect(found.moreShowings).toEqual({ count: 20 - SHOWINGS_SHOWN, maybe: false });
    expect(found.moreOpenHouses).toEqual({ count: 0, maybe: false });
    // The oldest open houses are the ones listed: they leave the two weeks first.
    for (let day = 8; day <= 19; day++) if (day !== 12) await visits(orgA, heron, `2026-12-${String(day).padStart(2, "0")}`, 1);
    const more = await owner.query(api.today.followUps, { today: TODAY });
    const days = more.rows.flatMap((row) => (row.kind === "openHouse" ? [row.visitedOn] : []));
    expect(days).toHaveLength(OPEN_HOUSES_SHOWN);
    expect([days[0], days.at(-1)]).toEqual(["2026-12-08", "2026-12-17"]);
    expect(more.moreOpenHouses).toEqual({ count: 2, maybe: false });
  });

  it("says there may be more only when the read stopped at its limit", async () => {
    const { t, orgA, heron, egret, owner } = await setup();
    const tick = async (count: number) => {
      await t.run(async (ctx) => {
        for (let i = 0; i < count; i++) {
          await ctx.db.insert("propertyShowings", {
            organizationId: orgA, propertyId: heron, date: "2026-11-01", time: "14:00", priceCameUp: false, conditionCameUp: false, followUp: true,
            createdAt: 1, updatedAt: 100, updatedBy: "x",
          });
        }
      });
    };
    await t.run((ctx) => ctx.db.patch(heron, { archivedAt: 5 }));
    await tick(TICKED_SHOWINGS_READ);
    expect((await owner.query(api.today.followUps, { today: TODAY })).moreShowings).toEqual({ count: 0, maybe: false });
    await t.run((ctx) =>
      ctx.db.insert("propertyShowings", {
        organizationId: orgA, propertyId: egret, date: "2026-12-01", time: "14:00", priceCameUp: false, conditionCameUp: false, followUp: true,
        createdAt: 1, updatedAt: 100, updatedBy: "x",
      }),
    );
    expect((await owner.query(api.today.followUps, { today: TODAY })).moreShowings).toEqual({ count: 0, maybe: true });
  });

  it("a day the visits read stopped in is listed without a count; full days keep theirs", async () => {
    const { orgA, heron, egret, visits, owner } = await setup();
    await visits(orgA, heron, "2026-12-10", 20);
    await visits(orgA, egret, "2026-12-10", 20);
    await visits(orgA, egret, "2026-12-18", OPEN_HOUSE_VISITS_MAX - 25);
    const found = await owner.query(api.today.followUps, { today: TODAY });
    expect(found.rows.map((row) => (row.kind === "openHouse" ? [row.address, row.visitedOn, row.people] : []))).toEqual([
      ["48 Heron Lane", "2026-12-10", null],
      ["7 Egret Court", "2026-12-10", null],
      ["7 Egret Court", "2026-12-18", OPEN_HOUSE_VISITS_MAX - 25],
    ]);
    expect(found.moreOpenHouses).toEqual({ count: 0, maybe: true });
  });

  it("the words past the rows: what, how many and where", () => {
    expect(TODAY_FOLLOW_UPS.moreShowings({ count: 0, maybe: false })).toBeNull();
    expect(TODAY_FOLLOW_UPS.moreShowings({ count: 1, maybe: false })).toBe(
      "And 1 more showing to get back to, under Showings on its property. It is listed here as the showings above are marked done.",
    );
    expect(TODAY_FOLLOW_UPS.moreShowings({ count: 4, maybe: true })).toBe(
      "And at least 4 more showings to get back to, under Showings on their properties. They are listed here as the showings above are marked done.",
    );
    expect(TODAY_FOLLOW_UPS.moreShowings({ count: 0, maybe: true })).toBe("There may be more showings to get back to: look under Showings on each property.");
    expect(TODAY_FOLLOW_UPS.moreOpenHouses({ count: 1, maybe: false })).toBe(
      "And 1 more open house to follow up on, under Open house on its property. It is listed here as the open houses above are marked done.",
    );
    expect(TODAY_FOLLOW_UPS.moreOpenHouses({ count: 0, maybe: false })).toBeNull();
  });

  it("the words: one person, several people, an agent with or without a name", () => {
    expect(TODAY_FOLLOW_UPS.openHouseBefore(1)).toBe("Follow up with the 1 person who came to the open house at ");
    expect(TODAY_FOLLOW_UPS.openHouseBefore(null)).toBe("Follow up with the people who came to the open house at ");
    expect(TODAY_FOLLOW_UPS.openHouseBefore(6)).toBe("Follow up with the 6 people who came to the open house at ");
    expect(TODAY_FOLLOW_UPS.showingBefore("Sam Lee", "Gulf Realty")).toBe("Get back to Sam Lee (Gulf Realty) about ");
    expect(TODAY_FOLLOW_UPS.showingBefore()).toBe("Get back to the showing agent about ");
  });
});
