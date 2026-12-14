import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { MARK_ALL_MAX, UNREAD_SHOWN } from "../alerts";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

afterEach(() => void vi.unstubAllEnvs());

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      organizationId: orgA, clerkUserId: "user_helper", role: "assistant", name: "Helper", email: "h@example.test", createdAt: 1,
    });
  });
  const add = (rows: Array<{ message: string; isRead: boolean }>) =>
    t.run(async (ctx) => {
      const ids: Id<"alerts">[] = [];
      for (const [at, row] of rows.entries()) {
        ids.push(await ctx.db.insert("alerts", { organizationId: orgA, type: "system", ...row, createdAt: at }));
      }
      return ids;
    });
  return {
    t,
    orgA,
    add,
    owner: t.withIdentity(makeIdentity("org_a")),
    helper: t.withIdentity(makeIdentity("org_a", "user_helper")),
    stranger: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}
const many = (n: number, isRead: boolean, from = 0) => Array.from({ length: n }, (_, at) => ({ message: `m${from + at}`, isRead }));

describe("H3: notifications", () => {
  it("unread only: never cut short by read ones in between; newest first", async () => {
    const { add, owner } = await setup();
    // Two unread, then sixty read ones newer than them.
    await add([...many(2, false), ...many(60, true, 2)]);
    const unread = await owner.query(api.alerts.list, { unreadOnly: true, limit: 10 });
    expect(unread.map((row) => row.message)).toEqual(["m1", "m0"]);
    expect((await owner.query(api.alerts.list, { limit: 3 })).map((row) => row.message)).toEqual(["m61", "m60", "m59"]);
    // The limit is bounded.
    expect(await owner.query(api.alerts.list, { limit: 10_000 })).toHaveLength(62);
  });

  it(`the unread count stops at ${UNREAD_SHOWN} and says there are more`, async () => {
    const { add, owner } = await setup();
    expect(await owner.query(api.alerts.unreadCount, {})).toEqual({ count: 0, more: false });
    await add([...many(3, false), ...many(5, true)]);
    expect(await owner.query(api.alerts.unreadCount, {})).toEqual({ count: 3, more: false });
    await add(many(UNREAD_SHOWN - 3, false));
    expect(await owner.query(api.alerts.unreadCount, {})).toEqual({ count: UNREAD_SHOWN, more: false });
    await add(many(1, false));
    expect(await owner.query(api.alerts.unreadCount, {})).toEqual({ count: UNREAD_SHOWN, more: true });
  });

  it(`mark all as read marks up to ${MARK_ALL_MAX} a press and says when some are left`, async () => {
    const { add, owner } = await setup();
    await add(many(MARK_ALL_MAX + 2, false));
    expect(await owner.mutation(api.alerts.markAllAsRead, {})).toEqual({ marked: MARK_ALL_MAX, more: true });
    expect(await owner.query(api.alerts.unreadCount, {})).toEqual({ count: 2, more: false });
    expect(await owner.mutation(api.alerts.markAllAsRead, {})).toEqual({ marked: 2, more: false });
  });

  it("shared by the workspace: someone who may not edit reads them but cannot clear them; another workspace sees and clears nothing", async () => {
    const { t, add, owner, helper, stranger } = await setup();
    const [id] = await add(many(1, false));
    expect(await helper.query(api.alerts.list, {})).toHaveLength(1);
    expect(await helper.query(api.alerts.unreadCount, {})).toEqual({ count: 1, more: false });
    await expect(helper.mutation(api.alerts.markAsRead, { id })).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.alerts.markAllAsRead, {})).rejects.toThrow("but not change it");
    await expect(helper.mutation(api.alerts.dismiss, { id })).rejects.toThrow("but not change it");
    expect(await stranger.query(api.alerts.list, {})).toEqual([]);
    expect(await stranger.query(api.alerts.unreadCount, {})).toEqual({ count: 0, more: false });
    // Marking or removing another workspace's does nothing and answers as for one that is gone: it does not say the id exists.
    const before = await t.run((ctx) => ctx.db.get(id));
    expect(await stranger.mutation(api.alerts.markAsRead, { id })).toBeFalsy();
    expect(await t.run((ctx) => ctx.db.get(id))).toEqual(before);
    expect(await stranger.mutation(api.alerts.dismiss, { id })).toBeFalsy();
    expect(await t.run((ctx) => ctx.db.get(id))).toEqual(before);
    await owner.mutation(api.alerts.markAsRead, { id });
    await owner.mutation(api.alerts.dismiss, { id });
    expect(await t.run((ctx) => ctx.db.get(id))).toBeNull();
  });

  it("the bell's count never throws before there is a workspace (sign-up): none", async () => {
    const { t } = await setup();
    const { orgId: _none, ...noWorkspace } = makeIdentity("org_a");
    expect(await t.withIdentity(noWorkspace).query(api.alerts.unreadCount, {})).toEqual({ count: 0, more: false });
    // A workspace chosen in sign-in that has no row here yet.
    expect(await t.withIdentity(makeIdentity("org_new")).query(api.alerts.unreadCount, {})).toEqual({ count: 0, more: false });
    expect(await t.query(api.alerts.unreadCount, {})).toEqual({ count: 0, more: false });
  });

  it("once billing is set up, an ended trial is marked past due, with no untrue 'Subscribe to continue' notification", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "test");
    const { t, orgA } = await setup();
    await t.run((ctx) => ctx.db.patch(orgA, { status: "trialing", trialEndsAt: Date.now() - 1000 }));
    await t.mutation(internal.trialManager.expireTrials, {});
    expect((await t.run((ctx) => ctx.db.get(orgA)))?.status).toBe("past_due");
    expect(await t.run((ctx) => ctx.db.query("alerts").collect())).toEqual([]);
  });
});
