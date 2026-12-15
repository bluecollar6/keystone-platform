import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { ALL_SHOWINGS_READ, ALL_SHOWINGS_SHOWN } from "../lib/showings";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const house = (organizationId: Id<"organizations">, address: string, extra: object = {}) =>
    t.run((ctx) =>
      ctx.db.insert("properties", {
        organizationId, address, stage: "live", stageChangedAt: 1, photoCount: 0, photosReadCount: 0, createdAt: 1, ...extra,
      } as never),
    ) as Promise<Id<"properties">>;
  const log = (organizationId: Id<"organizations">, propertyId: Id<"properties">, rows: Array<[date: string, time: string, extra?: object]>) =>
    t.run(async (ctx) => {
      for (const [date, time, extra] of rows) {
        await ctx.db.insert("propertyShowings", {
          organizationId, propertyId, date, time, priceCameUp: false, conditionCameUp: false, followUp: false, createdAt: 1, updatedAt: 1, updatedBy: "user_secret", ...extra,
        } as never);
      }
    });
  await t.run((ctx) =>
    ctx.db.insert("users", { organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1 }),
  );
  return {
    t, orgA, orgB, house, log,
    owner: t.withIdentity(makeIdentity("org_a")),
    helper: t.withIdentity(makeIdentity("org_a", "user_helper")),
  };
}
/** Minutes from noon on one day, as "HH:MM". */
const minute = (at: number) => `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;

describe("the showings on every property", () => {
  it("newest first whichever house and whether ticked or not, with only what was logged; a viewer reads them too", async () => {
    const { orgA, house, log, owner, helper } = await setup();
    const [palm, bay] = [await house(orgA, "12 Palm Way"), await house(orgA, "9 Bay St")];
    await log(orgA, palm, [
      ["2026-12-02", "10:30", { followUp: true, showingAgent: "Sam Lee", brokerage: "Gulf Realty", feedback: "Loved it.", interest: "interested", offSellerUpdate: true }],
      ["2026-12-05", "09:00"],
    ]);
    await log(orgA, bay, [["2026-12-02", "14:00"], ["2026-12-06", "09:00", { followUp: true }]]);
    const all = await owner.query(api.propertyShowings.acrossProperties, { toGetBackTo: false });
    expect(all.older).toBe(false);
    expect(all.showings.map((one) => [one.address, one.date, one.time])).toEqual([
      ["9 Bay St", "2026-12-06", "09:00"],
      ["12 Palm Way", "2026-12-05", "09:00"],
      ["9 Bay St", "2026-12-02", "14:00"],
      ["12 Palm Way", "2026-12-02", "10:30"],
    ]);
    expect(all.showings[3]).toEqual({
      _id: expect.anything(), propertyId: palm, address: "12 Palm Way", date: "2026-12-02", time: "10:30", priceCameUp: false, conditionCameUp: false,
      followUp: true, showingAgent: "Sam Lee", brokerage: "Gulf Realty", feedback: "Loved it.", interest: "interested", updatedAt: 1,
    });
    const ticked = await helper.query(api.propertyShowings.acrossProperties, { toGetBackTo: true });
    expect(ticked.showings.map((one) => one.date)).toEqual(["2026-12-06", "2026-12-02"]);
  });

  it("never another workspace's, nor those on an archived or deleted house; refused when not signed in", async () => {
    const { t, orgA, orgB, house, log, owner } = await setup();
    const gone = await house(orgA, "Gone");
    const theirs = await house(orgB, "Theirs");
    await log(orgB, theirs, [["2026-12-05", "09:00"]]);
    // A damaged row: ours, on their house.
    await log(orgA, theirs, [["2026-12-04", "09:00", { followUp: true }]]);
    await log(orgA, await house(orgA, "Archived", { archivedAt: 5 }), [["2026-12-05", "09:00"]]);
    await log(orgA, gone, [["2026-12-05", "09:00"]]);
    await t.run((ctx) => ctx.db.delete(gone));
    expect(await owner.query(api.propertyShowings.acrossProperties, { toGetBackTo: false })).toEqual({ showings: [], older: false });
    await expect(t.query(api.propertyShowings.acrossProperties, { toGetBackTo: false })).rejects.toThrow();
  });

  it("stops at the most it lists and says there are older ones; exactly that many is all of them", async () => {
    const { orgA, house, log, owner } = await setup();
    const palm = await house(orgA, "12 Palm Way");
    await log(orgA, palm, Array.from({ length: ALL_SHOWINGS_SHOWN }, (_, at) => ["2026-12-02", minute(at)]));
    const read = () => owner.query(api.propertyShowings.acrossProperties, { toGetBackTo: false });
    expect(await read()).toMatchObject({ showings: { length: ALL_SHOWINGS_SHOWN }, older: false });
    await log(orgA, palm, [["2026-12-01", "09:00"]]);
    const more = await read();
    expect(more).toMatchObject({ showings: { length: ALL_SHOWINGS_SHOWN }, older: true });
    expect(more.showings.some((one) => one.date === "2026-12-01")).toBe(false);
  });

  it("past what it reads of one half, it stops rather than skip showings it has not seen", async () => {
    const { orgA, house, log, owner } = await setup();
    const palm = await house(orgA, "12 Palm Way");
    const archived = await house(orgA, "Archived", { archivedAt: 5 });
    // The unticked half is used up by an archived house; an unticked showing on the live one is past it, unread.
    await log(orgA, archived, Array.from({ length: ALL_SHOWINGS_READ + 1 }, (_, at) => ["2026-12-05", minute(at)]));
    await log(orgA, palm, [["2026-12-04", "09:00"], ["2026-12-06", "09:00", { followUp: true }], ["2026-12-03", "09:00", { followUp: true }]]);
    const all = await owner.query(api.propertyShowings.acrossProperties, { toGetBackTo: false });
    // The 3 December one is not listed as if it came next: the one of the 4th would be missing before it.
    expect(all.showings.map((one) => one.date)).toEqual(["2026-12-06"]);
    expect(all.older).toBe(true);
    expect((await owner.query(api.propertyShowings.acrossProperties, { toGetBackTo: true })).showings.map((one) => one.date)).toEqual(["2026-12-06", "2026-12-03"]);
  });
});
