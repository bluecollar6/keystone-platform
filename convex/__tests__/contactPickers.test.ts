import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
import { contactNameFields } from "../lib/contactPaging";

const pad = (n: number) => String(n).padStart(4, "0");

/** Workspace A with `count` contacts named "P 0000"… in name order, and workspace B with one tagged contact. */
async function seeded(count: number, extra: (i: number) => Record<string, unknown> = () => ({})) {
  const t = createTestConvex();
  const a = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", ownerId: "user_a" });
  const b = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    for (let i = 0; i < count; i++) {
      const name = `P ${pad(i)}`;
      await ctx.db.insert("contacts", { organizationId: a, primaryName: name, ...contactNameFields(name), createdAt: i, ...extra(i) });
    }
    await ctx.db.insert("contacts", { organizationId: b, primaryName: "Other Org", ...contactNameFields("Other Org"), tags: ["B"], createdAt: 0 });
  });
  return {
    t,
    a,
    asA: t.withIdentity(makeIdentity("org_a", "user_a")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

describe("contacts.pickList: the first 500 by name for the pickers", () => {
  it("says there are more at 600, not at 10, and keeps to the caller's workspace", async () => {
    const big = await seeded(600);
    const many = await big.asA.query(api.contacts.pickList, {});
    expect(many.more).toBe(true);
    expect(many.contacts).toHaveLength(500);
    expect(many.contacts[0]).toEqual({ _id: expect.any(String), primaryName: "P 0000" });
    expect(many.contacts.at(-1)?.primaryName).toBe("P 0499");

    const other = await big.asB.query(api.contacts.pickList, {});
    expect(other).toEqual({ contacts: [{ _id: expect.any(String), primaryName: "Other Org" }], more: false });
    await expect(big.t.query(api.contacts.pickList, {})).rejects.toThrow("Not authenticated");

    const small = await seeded(10);
    const few = await small.asA.query(api.contacts.pickList, {});
    expect(few.more).toBe(false);
    expect(few.contacts).toHaveLength(10);
  });

  it("leaves deleted contacts out and counts exactly 500 as no more", async () => {
    const { asA } = await seeded(501, (i) => (i === 3 ? { deletedAt: 1 } : {}));
    const list = await asA.query(api.contacts.pickList, {});
    expect(list.more).toBe(false);
    expect(list.contacts).toHaveLength(500);
    expect(list.contacts.some((c) => c.primaryName === "P 0003")).toBe(false);
  });
});

describe("contacts.setupProgress: Today's contact steps", () => {
  it("counts a tagged contact that is 550th by name, but not a deleted one, and sees only its own workspace", async () => {
    const tagged = await seeded(600, (i) => (i === 549 ? { tags: ["Buyer"] } : {}));
    expect(await tagged.asA.query(api.contacts.setupProgress, {})).toEqual({ hasContacts: true, hasTagged: true });

    const deleted = await seeded(600, (i) => (i === 549 ? { tags: ["Buyer"], deletedAt: 1 } : {}));
    expect(await deleted.asA.query(api.contacts.setupProgress, {})).toEqual({ hasContacts: true, hasTagged: false });

    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_empty", subdomain: "empty", ownerId: "user_e" });
    const b = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    await t.run((ctx) => ctx.db.insert("contacts", { organizationId: b, primaryName: "Other", ...contactNameFields("Other"), tags: ["B"], createdAt: 0 }));
    expect(await t.withIdentity(makeIdentity("org_empty", "user_e")).query(api.contacts.setupProgress, {})).toEqual({
      hasContacts: false,
      hasTagged: false,
    });
  });

  it("says nobody when the only contact was deleted", async () => {
    const { asA } = await seeded(1, () => ({ deletedAt: 1, tags: ["Buyer"] }));
    expect(await asA.query(api.contacts.setupProgress, {})).toEqual({ hasContacts: false, hasTagged: false });
  });
});

describe("contacts.getImportInsights: bounded and isolated", () => {
  it("counts its own workspace's contacts, leaves deleted ones out, and is complete under 4,000", async () => {
    const { asA, asB } = await seeded(5, (i) => (i === 0 ? { deletedAt: 1 } : i === 1 ? { behavioralScore: 40, lastContactedAt: Date.now() } : {}));
    expect(await asA.query(api.contacts.getImportInsights, {})).toEqual({
      birthdaysThisWeek: 0,
      notContactedIn90Days: 3,
      topScoredContact: { name: "P 0001", score: 40 },
      complete: true,
    });
    expect(await asB.query(api.contacts.getImportInsights, {})).toMatchObject({ notContactedIn90Days: 1, topScoredContact: null, complete: true });
  });

  it("stops at 4,000 and says it is not complete", async () => {
    const { asA } = await seeded(4001);
    const insights = await asA.query(api.contacts.getImportInsights, {});
    expect(insights.complete).toBe(false);
    expect(insights.notContactedIn90Days).toBe(4000);
  });
});
