import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { PEOPLE_NAMED } from "../newsletters";
import { REPLIES_TO, createTestConvex, createTestOrg, makeIdentity, stubMarketingEnv, newsletterReaches } from "./helpers.test";

// The product's own web address is set up, so its unsubscribe links are real (lib/marketingReady).
vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));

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

/** The count alone: who it names comes with it, and is tested on its own below. */
function countOf(answer: { count: number; more: boolean; sharing?: number; people?: unknown }) {
  const { people, ...count } = answer;
  void people;
  return count;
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
    expect(countOf(await asB.query(api.newsletters.getRecipientCount, { recipientFilter: "manual", recipientContactIds: [ids.ann] }))).toEqual({ count: 0, more: false });
  });

  it("an older row holding another workspace's person schedules and sends only its own", async () => {
    const { t, a, ids, asA } = await seeded();
    const id = await storedNewsletter(t, a, [ids.ann, ids.bob, ids.deleted, ids.stopped, ids.noEmail, ids.ann]);
    expect(await asA.mutation(api.newsletters.schedule, { id, scheduledAt: Date.now() + 60_000 })).toEqual({ recipientCount: 1 });

    const recipients = (await newsletterReaches(t, {
      organizationId: a,
      recipientFilter: "manual",
      recipientContactIds: [ids.ann, ids.bob, ids.deleted, ids.stopped, ids.noEmail, ids.ann],
    })).recipients;
    expect(recipients.map((c: { primaryName: string }) => c.primaryName)).toEqual(["Ann Own"]);

    const only = (await newsletterReaches(t, { organizationId: a, recipientFilter: "manual", recipientContactIds: [ids.bob] })).recipients;
    expect(only).toEqual([]);
  });

  it("by tag and to everyone, stays in the workspace and leaves out deleted, stopped and email-less people", async () => {
    const { t, a, asA } = await seeded();
    for (const recipientFilter of ["tags", "all"] as const) {
      const names = (
        (await newsletterReaches(t, { organizationId: a, recipientFilter, recipientTags: ["Buyer"] })).recipients
      ).map((c: { primaryName: string }) => c.primaryName);
      expect(names).toEqual(["Ann Own"]);
      expect(countOf(await asA.query(api.newsletters.getRecipientCount, { recipientFilter, recipientTags: ["Buyer"] }))).toEqual({ count: 1, more: false });
    }
    const tagged = await asA.mutation(api.newsletters.create, { name: "Buyers", subject: "Buyers", body: "<p>Hi</p>" });
    await asA.mutation(api.newsletters.update, { id: tagged, recipientFilter: "tags", recipientTags: ["Buyer"] });
    expect(await asA.mutation(api.newsletters.schedule, { id: tagged, scheduledAt: Date.now() + 60_000 })).toEqual({ recipientCount: 1 });
  });
});

describe("newsletters: a missing choice of who gets it is nobody, never everyone", () => {
  // Each as a direct call, or a draft saved before this, could leave it.
  const MISSING = [
    [{}, "Choose who gets this newsletter first."],
    [{ recipientFilter: "tags" as const }, "Choose at least one tag first, or choose All contacts."],
    [{ recipientFilter: "tags" as const, recipientTags: [] }, "Choose at least one tag first, or choose All contacts."],
    [{ recipientFilter: "manual" as const }, "Choose at least one person first."],
    [{ recipientFilter: "manual" as const, recipientContactIds: [] }, "Choose at least one person first."],
    // Tags left over from another choice do not count as one.
    [{ recipientTags: ["Buyer"] }, "Choose who gets this newsletter first."],
  ] as const;

  it("counts nobody, refuses to send or schedule and says why, and a send already due reaches nobody", async () => {
    const { t, a, ids, asA } = await seeded();
    // "All contacts" still reaches the one person who can get it, so nobody below is not just an empty workspace.
    expect(countOf(await asA.query(api.newsletters.getRecipientCount, { recipientFilter: "all" }))).toEqual({ count: 1, more: false });
    for (const [saved, why] of MISSING) {
      const choice = { ...saved, recipientTags: "recipientTags" in saved ? [...saved.recipientTags] : undefined,
        recipientContactIds: "recipientContactIds" in saved ? [...saved.recipientContactIds] : undefined };
      const id = await t.run((ctx) =>
        ctx.db.insert("newsletters", { organizationId: a, name: "N", subject: "S", body: "<p>Hi</p>", status: "draft", createdAt: 1, ...choice }),
      );
      expect(await asA.query(api.newsletters.getSendCount, { id })).toEqual({ count: 0, more: false });
      await expect(asA.mutation(api.newsletters.schedule, { id })).rejects.toThrow(why);
      await expect(asA.mutation(api.newsletters.schedule, { id, scheduledAt: Date.now() + 60_000 })).rejects.toThrow(why);
      expect((await t.run((ctx) => ctx.db.get(id)))?.status).toBe("draft");
      expect((await newsletterReaches(t, { organizationId: a, ...choice })).recipients).toEqual([]);
      // One already sending when it was saved so: nothing is handed to the email service.
      await t.run((ctx) => ctx.db.patch(id, { status: "sending", sendStartedAt: Date.now(), replyTo: REPLIES_TO }));
      await t.action(internal.newsletterActions.sendNewsletter, { newsletterId: id });
      expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ status: "failed", failedReason: "no_recipients" });
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(ids.ann).toBeTruthy();
  });

  it("a new draft keeps who was chosen, through to the send, and its names are checked like an edit's", async () => {
    const { t, a, ids, asA } = await seeded();
    await t.run((ctx) =>
      ctx.db.insert("contacts", { organizationId: a, primaryName: "Sal Seller", primaryEmail: "sal@example.com", tags: ["Seller"], createdAt: 0 }),
    );
    const make = (choice: object) => asA.mutation(api.newsletters.create, { name: "N", subject: "S", body: "<p>Hi</p>", ...choice });
    const stored = async (id: Id<"newsletters">) => await t.run((ctx) => ctx.db.get(id));
    const tagged = await make({ recipientFilter: "tags", recipientTags: ["Seller"] });
    expect(await stored(tagged)).toMatchObject({ recipientFilter: "tags", recipientTags: ["Seller"] });
    expect(await asA.mutation(api.newsletters.schedule, { id: tagged, scheduledAt: Date.now() + 60_000 })).toEqual({ recipientCount: 1 });
    const everyone = await make({ recipientFilter: "all" });
    expect(await asA.mutation(api.newsletters.schedule, { id: everyone, scheduledAt: Date.now() + 60_000 })).toEqual({ recipientCount: 2 });
    expect((await stored(await make({ recipientFilter: "manual", recipientContactIds: [ids.ann, ids.ann] })))?.recipientContactIds).toEqual([ids.ann]);
    await expect(make({ recipientFilter: "manual", recipientContactIds: [ids.bob] })).rejects.toThrow("Some of those people are not in your contacts");
  });
});

describe("newsletters: the count names who gets it and who is left out, and why", () => {
  type Person = { name: string; email?: string; tags?: string[]; unsubscribed?: boolean; bounced?: boolean; spouseName?: string; deleted?: boolean };
  /** A workspace of its own, its people put in in the order they are listed (the order the count reads them in). */
  async function workspace(people: Person[]) {
    const t = createTestConvex();
    const c = await createTestOrg(t, { clerkOrgId: "org_c", subdomain: "c", ownerId: "user_c" });
    const other = await createTestOrg(t, { clerkOrgId: "org_d", subdomain: "d", ownerId: "user_d" });
    const ids: Record<string, Id<"contacts">> = {};
    for (const one of people) {
      ids[one.name] = await t.run((ctx) =>
        ctx.db.insert("contacts", {
          organizationId: c,
          primaryName: one.name,
          primaryEmail: one.email,
          tags: one.tags,
          unsubscribed: one.unsubscribed,
          spouseName: one.spouseName,
          ...(one.bounced && one.email ? { emailBounces: [{ address: one.email, type: "permanent" as const, at: 1 }] } : {}),
          ...(one.deleted ? { deletedAt: 1 } : {}),
          createdAt: 0,
        }),
      );
    }
    // Someone in another workspace, with everything that would get them a newsletter there.
    ids.outsider = await t.run((ctx) =>
      ctx.db.insert("contacts", { organizationId: other, primaryName: "Otto Outside", primaryEmail: "otto@example.com", tags: ["Buyer"], createdAt: 0 }),
    );
    return { t, c, ids, asC: t.withIdentity(makeIdentity("org_c", "user_c")) };
  }

  it("names each address it goes to, a shared one once with all its people, and each person left out with why", async () => {
    const { t, c, asC } = await workspace([
      { name: "Al Stop", email: "al@example.com", tags: ["Buyer"] },
      { name: "Ann Own", email: "ann@example.com", tags: ["Buyer"], spouseName: "Andy" },
      { name: "Bea Bounce", email: "bea@example.com", tags: ["Buyer"], bounced: true },
      { name: "Dee Gone", email: "dee@example.com", tags: ["Buyer"], deleted: true },
      { name: "Nell None", tags: ["Buyer"] },
      { name: "Sid Home", email: "home@example.com", tags: ["Buyer"] },
      { name: "Stan Asked", email: "stan@example.com", tags: ["Buyer"], unsubscribed: true },
      { name: "Sue Home", email: "Home@Example.com ", tags: ["Buyer"] },
      { name: "Val Seller", email: "val@example.com", tags: ["Seller"] },
    ]);
    await t.run((ctx) => ctx.db.insert("emailAddressStates", { organizationId: c, address: "al@example.com", stopped: true, source: "link", at: 1 }));
    const left = [
      { name: "Al Stop", why: "address_stopped" },
      { name: "Bea Bounce", why: "bounced" },
      { name: "Nell None", why: "no_email" },
      { name: "Stan Asked", why: "asked_to_stop" },
    ];
    expect(await asC.query(api.newsletters.getRecipientCount, { recipientFilter: "tags", recipientTags: ["Buyer"] })).toEqual({
      count: 2,
      sharing: 1,
      more: false,
      people: { gets: [["Ann Own"], ["Sid Home", "Sue Home"]], left, leftCount: 4, inChoice: 7, first: { name: "Ann Own", spouseName: "Andy" } },
    });
    // Everyone: the one with another tag too, and still nobody deleted or from another workspace.
    const everyone = await asC.query(api.newsletters.getRecipientCount, { recipientFilter: "all" });
    expect(everyone.people?.gets).toEqual([["Ann Own"], ["Sid Home", "Sue Home"], ["Val Seller"]]);
    expect(everyone.people?.inChoice).toBe(8);
    expect(JSON.stringify(everyone)).not.toMatch(/Dee Gone|Otto Outside/);
    // A tag nobody has: nobody in the choice, so nothing to name.
    expect(await asC.query(api.newsletters.getRecipientCount, { recipientFilter: "tags", recipientTags: ["Nobody"] })).toEqual({
      count: 0,
      more: false,
      people: { gets: [], left: [], leftCount: 0, inChoice: 0 },
    });
  });

  it("a shared address names at most five of its people, and counts the others", async () => {
    const { asC } = await workspace(["A1", "A2", "A3", "A4", "A5", "A6", "A7"].map((name) => ({ name, email: "home@example.com" })));
    const answer = await asC.query(api.newsletters.getRecipientCount, { recipientFilter: "all" });
    expect(answer).toMatchObject({ count: 1, sharing: 6 });
    expect(answer.people?.gets).toEqual([["A1", "A2", "A3", "A4", "A5"]]);
    expect(answer.people?.getsOthers).toEqual([2]);
  });

  it("names at most ten of each, and counts all of them", async () => {
    const two = (n: number) => String(n).padStart(2, "0");
    const { asC } = await workspace([
      ...Array.from({ length: 12 }, (_, n) => ({ name: `P${two(n)}`, email: `p${n}@example.com` })),
      ...Array.from({ length: 12 }, (_, n) => ({ name: `Q${two(n)}` })),
    ]);
    const answer = await asC.query(api.newsletters.getRecipientCount, { recipientFilter: "all" });
    expect(answer.count).toBe(12);
    expect(answer.people?.gets).toEqual(Array.from({ length: PEOPLE_NAMED }, (_, n) => [`P${two(n)}`]));
    expect(answer.people?.left).toEqual(Array.from({ length: PEOPLE_NAMED }, (_, n) => ({ name: `Q${two(n)}`, why: "no_email" })));
    expect(answer.people?.leftCount).toBe(12);
    expect(answer.people?.inChoice).toBe(24);
  });

  it("people chosen one by one: only this workspace's, not deleted, in name order; another workspace's are never named", async () => {
    const { ids, asC, t } = await workspace([
      { name: "Stan Asked", email: "stan@example.com", unsubscribed: true },
      { name: "Ann Own", email: "ann@example.com" },
      { name: "Dee Gone", email: "dee@example.com", deleted: true },
      { name: "Nell None" },
    ]);
    const answer = await asC.query(api.newsletters.getRecipientCount, {
      recipientFilter: "manual",
      recipientContactIds: [ids["Stan Asked"], ids["Ann Own"], ids["Dee Gone"], ids["Nell None"], ids.outsider, ids["Ann Own"]],
    });
    expect(answer).toEqual({
      count: 1,
      more: false,
      people: {
        gets: [["Ann Own"]],
        left: [{ name: "Nell None", why: "no_email" }, { name: "Stan Asked", why: "asked_to_stop" }],
        leftCount: 2,
        inChoice: 3,
        first: { name: "Ann Own" },
      },
    });
    // Asked from the other workspace, this one's people are nobody there.
    const fromOther = t.withIdentity(makeIdentity("org_d", "user_d"));
    expect((await fromOther.query(api.newsletters.getRecipientCount, { recipientFilter: "manual", recipientContactIds: [ids["Ann Own"]] })).people).toEqual({
      gets: [],
      left: [],
      leftCount: 0,
      inChoice: 0,
    });
  });

  it("the count asked before sending names nobody: it is only the number", async () => {
    const { t, c, asC } = await workspace([{ name: "Ann Own", email: "ann@example.com" }]);
    const id = await t.run((ctx) =>
      ctx.db.insert("newsletters", { organizationId: c, name: "N", subject: "S", body: "<p>Hi</p>", status: "draft", recipientFilter: "all", createdAt: 1 }),
    );
    expect(await asC.query(api.newsletters.getSendCount, { id })).toEqual({ count: 1, more: false });
  });
});
