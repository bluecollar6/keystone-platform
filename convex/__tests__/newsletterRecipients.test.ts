import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv } from "./helpers.test";

// A deployment ready to send marketing email: the unsubscribe link secret, the site URL and the email service
// are set. Nothing can reach the network: these tests only schedule.
beforeEach(() => {
  stubMarketingEnv();
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubGlobal("fetch", vi.fn(async () => {
    throw new Error("No network in tests");
  }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Extra = { tags?: string[]; unsubscribed?: boolean; deletedAt?: number; primaryEmail?: string | null };

/** Workspace A and workspace B, each with people who differ only in what should stop an email. */
async function seeded() {
  const t = createTestConvex();
  const a = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a", ownerId: "user_a" });
  const b = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const person = (organizationId: Id<"organizations">, name: string, extra: Extra = {}) =>
    t.run((ctx) =>
      ctx.db.insert("contacts", {
        organizationId,
        primaryName: name,
        primaryEmail: extra.primaryEmail === null ? undefined : (extra.primaryEmail ?? `${name.toLowerCase().replace(/\W/g, "")}@example.com`),
        tags: extra.tags,
        unsubscribed: extra.unsubscribed,
        deletedAt: extra.deletedAt,
        createdAt: 0,
      }),
    );
  const ids = {
    ann: await person(a, "Ann Own", { tags: ["Buyer"] }),
    deleted: await person(a, "Dee Deleted", { tags: ["Buyer"], deletedAt: 1 }),
    stopped: await person(a, "Stan Stopped", { tags: ["Buyer"], unsubscribed: true }),
    noEmail: await person(a, "Nell Noemail", { tags: ["Buyer"], primaryEmail: null }),
    bob: await person(b, "Bob Other", { tags: ["Buyer"] }),
  };
  return {
    t,
    a,
    ids,
    asA: t.withIdentity(makeIdentity("org_a", "user_a")),
    asB: t.withIdentity(makeIdentity("org_b", "user_b")),
  };
}

/** A newsletter row as an older version could have saved it, with no checks on its named people. */
async function storedNewsletter(t: Awaited<ReturnType<typeof seeded>>["t"], organizationId: Id<"organizations">, recipientContactIds: Id<"contacts">[]) {
  return await t.run((ctx) =>
    ctx.db.insert("newsletters", {
      organizationId,
      name: "Spring",
      subject: "Spring",
      body: "<p>Hello</p>",
      status: "draft",
      recipientFilter: "manual",
      recipientContactIds,
      createdAt: 0,
    }),
  );
}

describe("newsletters: people named one by one belong to the workspace", () => {
  it("refuses another workspace's person, a deleted person and someone who stopped emails, and keeps its own once", async () => {
    const { t, ids, asA } = await seeded();
    const id = await asA.mutation(api.newsletters.create, { name: "Spring", subject: "Spring" });
    const name = async (recipientContactIds: Id<"contacts">[]) =>
      await asA.mutation(api.newsletters.update, { id, recipientFilter: "manual", recipientContactIds });

    await expect(name([ids.ann, ids.bob])).rejects.toThrow("Some of those people are not in your contacts");
    await expect(name([ids.deleted])).rejects.toThrow("Some of those people are not in your contacts");
    await expect(name([ids.stopped])).rejects.toThrow("Stan Stopped asked not to get emails, so they cannot be added.");
    // Nothing was saved by the refused calls.
    expect((await t.run((ctx) => ctx.db.get(id)))?.recipientContactIds).toBeUndefined();

    await name([ids.ann, ids.ann, ids.noEmail]);
    expect((await t.run((ctx) => ctx.db.get(id)))?.recipientContactIds).toEqual([ids.ann, ids.noEmail]);
    // The screen's own update (name, subject and a tag, with no ids) is untouched.
    await asA.mutation(api.newsletters.update, { id, name: "Spring news", recipientFilter: "tags", recipientTags: ["Buyer"] });
    expect((await t.run((ctx) => ctx.db.get(id)))?.name).toBe("Spring news");
  });

  it("never counts another workspace's person, or a deleted, stopped or email-less one", async () => {
    const { ids, asA, asB } = await seeded();
    const count = (recipientContactIds: Id<"contacts">[]) =>
      asA.query(api.newsletters.getRecipientCount, { recipientFilter: "manual", recipientContactIds }).then((answer) => answer.count);
    expect(await count([ids.bob])).toBe(0);
    expect(await count([ids.ann, ids.ann, ids.bob, ids.deleted, ids.stopped, ids.noEmail])).toBe(1);
    expect(await asB.query(api.newsletters.getRecipientCount, { recipientFilter: "manual", recipientContactIds: [ids.ann] })).toEqual({ count: 0, more: false });
  });

  it("an older row holding another workspace's person schedules and sends only its own", async () => {
    const { t, a, ids, asA } = await seeded();
    const id = await storedNewsletter(t, a, [ids.ann, ids.bob, ids.deleted, ids.stopped, ids.noEmail, ids.ann]);
    expect(await asA.mutation(api.newsletters.schedule, { id, scheduledAt: Date.now() + 60_000 })).toEqual({ recipientCount: 1 });

    const recipients = await t.query(internal.newsletters.getRecipients, {
      organizationId: a,
      recipientFilter: "manual",
      recipientContactIds: [ids.ann, ids.bob, ids.deleted, ids.stopped, ids.noEmail, ids.ann],
    });
    expect(recipients.map((c: { primaryName: string }) => c.primaryName)).toEqual(["Ann Own"]);

    const only = await t.query(internal.newsletters.getRecipients, { organizationId: a, recipientFilter: "manual", recipientContactIds: [ids.bob] });
    expect(only).toEqual([]);
  });

  it("by tag and to everyone, stays in the workspace and leaves out deleted, stopped and email-less people", async () => {
    const { t, a, asA } = await seeded();
    for (const recipientFilter of ["tags", "all"] as const) {
      const names = (
        await t.query(internal.newsletters.getRecipients, { organizationId: a, recipientFilter, recipientTags: ["Buyer"] })
      ).map((c: { primaryName: string }) => c.primaryName);
      expect(names).toEqual(["Ann Own"]);
      expect(await asA.query(api.newsletters.getRecipientCount, { recipientFilter, recipientTags: ["Buyer"] })).toEqual({ count: 1, more: false });
    }
    const tagged = await asA.mutation(api.newsletters.create, { name: "Buyers", subject: "Buyers" });
    await asA.mutation(api.newsletters.update, { id: tagged, recipientFilter: "tags", recipientTags: ["Buyer"] });
    expect(await asA.mutation(api.newsletters.schedule, { id: tagged })).toEqual({ recipientCount: 1 });
  });
});
