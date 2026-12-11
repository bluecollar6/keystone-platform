import { afterEach, describe, it, expect, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { REPLIES_TO, createTestConvex, createTestOrg, makeIdentity, signInOnline, stubMarketingEnv } from "./helpers.test";
import { TAG_CHANGE_BUSY, TAG_CHANGE_FIRST_ROWS, TAG_CHANGE_MAX_RESUMES, TAG_CHANGE_STUCK_MS, stoppedTagChangeMessage } from "../tags";

vi.mock("../lib/platformDomain", async (original) => ({ ...(await original<object>()), PLATFORM_DOMAIN: "platform.test" }));

/** These tests seed hundreds or thousands of rows: on a loaded machine they can take longer than the 5 s default. */
const HEAVY_TEST_MS = 60_000;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function workspace(people: number, tagged: (i: number) => string[] | undefined, deleted: (i: number) => boolean = (i) => i % 97 === 5) {
  vi.useFakeTimers();
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  await t.run(async (ctx) => {
    for (let i = 0; i < people; i++) {
      await ctx.db.insert("contacts", { organizationId: org, primaryName: `P ${i}`, tags: tagged(i), createdAt: i, ...(deleted(i) ? { deletedAt: 1 } : {}) });
    }
  });
  const elsewhere = await t.run((ctx) => ctx.db.insert("contacts", { organizationId: other, primaryName: "Theirs", tags: ["Lead"], createdAt: 1 }));
  const asA = t.withIdentity(makeIdentity("org_a"));
  const tagsOf = async () => (await t.run((ctx) => ctx.db.query("contacts").collect())).filter((c) => c.organizationId === org).map((c) => c.tags ?? []);
  // The contacts in the order the change goes through them (oldest first).
  const ids = await t.run(async (ctx) => (await ctx.db.query("contacts").withIndex("by_organizationId", (q) => q.eq("organizationId", org)).collect()).map((c) => c._id));
  const settle = () => t.finishAllScheduledFunctions(vi.runAllTimers);
  return { t, org, asA, tagsOf, settle, elsewhere, ids };
}

const changes = (t: ReturnType<typeof createTestConvex>) => t.run((ctx) => ctx.db.query("tagChanges").collect());

describe("tag rename and removal", () => {
  it("with up to 500 living contacts, and some deleted ones, finishes in the call itself, as before", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, asA, tagsOf } = await workspace(501, (i) => (i % 2 ? ["Lead", "Buyer"] : ["Buyer"]), (i) => i < 6);
    expect(await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" })).toEqual({ updated: 250, done: true });
    expect(await changes(t)).toHaveLength(0);
    expect((await tagsOf()).some((tags) => tags.includes("Lead"))).toBe(false);
    expect(await asA.query(api.tags.changeInProgress, {})).toBeNull();
  });

  it("past 1,000, carries on in the background, says so while it runs, and reaches every contact, deleted ones too", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, asA, tagsOf, settle, elsewhere } = await workspace(1300, (i) => (i % 3 ? ["Lead"] : ["Lead", "Prospect"]));
    const first = await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" });
    expect(first).toMatchObject({ updated: TAG_CHANGE_FIRST_ROWS, done: false });
    expect(await asA.query(api.tags.changeInProgress, {})).toEqual({ kind: "rename", from: "Lead", to: "Prospect" });

    // A second change waits for this one.
    await expect(asA.mutation(api.tags.remove, { tagName: "Buyer" })).rejects.toThrow(TAG_CHANGE_BUSY);

    await settle();
    expect(await asA.query(api.tags.changeInProgress, {})).toBeNull();
    const all = await tagsOf();
    expect(all).toHaveLength(1300);
    // Renamed everywhere, with no duplicate where both were there.
    expect(all.every((tags) => tags.length === 1 && tags[0] === "Prospect")).toBe(true);
    expect((await t.run((ctx) => ctx.db.get(elsewhere)))?.tags).toEqual(["Lead"]);
    expect(await changes(t)).toHaveLength(0);
  });

  it("E-f1b: while it runs a newsletter waiting or being sent goes to both names; at the end only the new one, a draft made meanwhile too", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, org, asA, settle } = await workspace(1300, () => ["Lead"]);
    const newsletter = (status: "scheduled" | "sending" = "scheduled") =>
      t.run((ctx) =>
        ctx.db.insert("newsletters", { organizationId: org, name: "N", subject: "S", body: "", recipientFilter: "tags", recipientTags: ["Lead"], status, createdAt: 1 }),
      );
    const aimed = async (id: Awaited<ReturnType<typeof newsletter>>) => (await t.run((ctx) => ctx.db.get(id)))?.recipientTags;
    const before = await newsletter();
    const sending = await newsletter("sending");
    expect(await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" })).toMatchObject({ done: false });
    expect(await aimed(before)).toEqual(["Lead", "Prospect"]);
    expect(await aimed(sending)).toEqual(["Lead", "Prospect"]);
    const meanwhile = await newsletter();
    await settle();
    expect(await aimed(before)).toEqual(["Prospect"]);
    expect(await aimed(sending)).toEqual(["Prospect"]);
    expect(await aimed(meanwhile)).toEqual(["Prospect"]);
  });

  it("E-f1b: many contacts and many newsletters: every one ends at the new name, and the change lasts until then", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, org, asA, settle } = await workspace(1300, () => ["Lead"]);
    await t.run(async (ctx) => {
      for (let i = 0; i < 250; i++) {
        await ctx.db.insert("newsletters", { organizationId: org, name: "N", subject: "S", body: "", recipientFilter: "tags", recipientTags: ["Lead"], status: "draft", createdAt: i });
      }
    });
    await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" });
    await settle();
    const aimed = await t.run(async (ctx) => (await ctx.db.query("newsletters").collect()).map((each) => each.recipientTags));
    expect(aimed.every((tags) => tags?.length === 1 && tags[0] === "Prospect")).toBe(true);
    expect(await changes(t)).toHaveLength(0);
  });

  it("a draft scheduled while a long list of newsletters is gone through is looked for again at the end", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, org, asA, settle } = await workspace(0, () => undefined);
    const ids = await t.run(async (ctx) => {
      const made = [];
      for (let i = 0; i < 250; i++) {
        made.push(await ctx.db.insert("newsletters", { organizationId: org, name: "N", subject: "S", body: "", recipientFilter: "tags", recipientTags: ["Lead"], status: "draft", createdAt: i }));
      }
      return made;
    });
    expect(await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" })).toMatchObject({ done: false });
    // Past the first call's 100: the scheduled ones were gone through before it was one.
    await t.run((ctx) => ctx.db.patch(ids[240], { status: "scheduled", scheduledAt: Date.now() + 1e9 }));
    await settle();
    const aimed = await t.run(async (ctx) => (await ctx.db.query("newsletters").collect()).map((each) => each.recipientTags));
    expect(aimed.every((tags) => tags?.length === 1 && tags[0] === "Prospect")).toBe(true);
  });

  describe("a newsletter going out while a tag change is still running", () => {
    /** One person who can get email, first or last of 1,300 tagged Lead, and a newsletter to Lead. */
    const going = async (at: number) => {
      stubMarketingEnv();
      vi.stubEnv("RESEND_API_KEY", "re_test_key");
      const all = await workspace(1300, () => ["Lead"], () => false);
      await all.t.run((ctx) => ctx.db.patch(all.ids[at], { primaryEmail: "ann@example.com" }));
      const newsletter = (status: "scheduled" | "sending") =>
        all.t.run((ctx) => ctx.db.insert("newsletters", {
          organizationId: all.org, name: "N", subject: "S", body: "<p>Hi</p>", recipientFilter: "tags", recipientTags: ["Lead"], status, replyTo: REPLIES_TO,
          scheduledAt: 1, sendStartedAt: Date.now() + 1e6, createdAt: 1,
        }));
      const reached = async (newsletterId: Awaited<ReturnType<typeof newsletter>>) => {
        const addresses: string[] = [];
        for (;;) {
          const page = await all.t.mutation(internal.newsletters.claimPage, { newsletterId });
          if (page.is === "over") return addresses;
          addresses.push(...page.people.map((one) => one.address));
        }
      };
      const row = (id: Awaited<ReturnType<typeof newsletter>>) => all.t.run((ctx) => ctx.db.get(id));
      return { ...all, newsletter, reached, row };
    };

    it("a removed tag reaches nobody from that moment, though the last contacts still carry it", { timeout: HEAVY_TEST_MS }, async () => {
      const { t, asA, newsletter, reached, row, ids } = await going(1299);
      const waiting = await newsletter("scheduled");
      const under = await newsletter("sending");
      expect(await asA.mutation(api.tags.remove, { tagName: "Lead" })).toMatchObject({ done: false });
      expect((await t.run((ctx) => ctx.db.get(ids[1299])))?.tags).toEqual(["Lead"]);
      expect((await row(waiting))?.recipientTags).toEqual([]);
      expect(await reached(under)).toEqual([]);
      expect(await row(under)).toMatchObject({ status: "failed", failedReason: "no_recipients" });
    });

    it("a removal given up part way: one being sent, and one stopped and carried on later, still reach nobody", { timeout: HEAVY_TEST_MS }, async () => {
      const { t, asA, newsletter, reached, row, ids, settle } = await going(1299);
      const under = await newsletter("sending");
      const stopped = await newsletter("sending");
      await t.run((ctx) =>
        ctx.db.patch(stopped, { status: "sent", stoppedEarly: true, stopReason: "stopped", recipientCount: 5, stats: { sent: 1, opens: 0, clicks: 0, bounces: 0 } }),
      );
      const { changeId } = await asA.mutation(api.tags.remove, { tagName: "Lead" });
      await t.run(async (ctx) => {
        for (const job of await ctx.db.system.query("_scheduled_functions").collect()) if (job.state.kind === "pending") await ctx.scheduler.cancel(job._id);
        await ctx.db.patch(changeId!, { resumes: TAG_CHANGE_MAX_RESUMES });
      });
      vi.setSystemTime(Date.now() + TAG_CHANGE_STUCK_MS + 1000);
      await t.mutation(internal.tags.resumeStalledTagChanges, {});
      await settle();
      expect(await changes(t)).toHaveLength(0);
      expect((await t.run((ctx) => ctx.db.get(ids[1299])))?.tags).toEqual(["Lead"]);
      expect(await reached(under)).toEqual([]);
      await t.run((ctx) => ctx.db.patch(stopped, { status: "sending", stoppedEarly: undefined, stopReason: undefined })); // as Carry on does
      expect(await reached(stopped)).toEqual([]);
      expect(await row(stopped)).toMatchObject({ status: "sent", removedTags: ["Lead"], fewerLeft: true });
    });

    /** A change whose background steps never run, given up; 130 newsletters wait ahead of one being sent. */
    const givenUp = async (work: (asA: Awaited<ReturnType<typeof going>>["asA"]) => Promise<{ changeId?: Id<"tagChanges"> }>) => {
      const all = await going(1299);
      const waiting = await all.t.run(async (ctx) => {
        const ids = [];
        for (let i = 0; i < 130; i++) {
          ids.push(await ctx.db.insert("newsletters", {
            organizationId: all.org, name: "N", subject: "S", body: "", recipientFilter: "tags", recipientTags: ["Lead"], status: "scheduled", scheduledAt: Date.now() + 1e9, createdAt: i,
          }));
        }
        return ids;
      });
      const under = await all.newsletter("sending");
      const { changeId } = await work(all.asA);
      await all.t.run(async (ctx) => {
        for (const job of await ctx.db.system.query("_scheduled_functions").collect()) if (job.state.kind === "pending") await ctx.scheduler.cancel(job._id);
        await ctx.db.patch(changeId!, { resumes: TAG_CHANGE_MAX_RESUMES });
      });
      vi.setSystemTime(Date.now() + TAG_CHANGE_STUCK_MS + 1000);
      await all.t.mutation(internal.tags.resumeStalledTagChanges, {});
      expect(await changes(all.t)).toMatchObject([{ givingUp: true }]);
      const aimed = () => all.t.run(async (ctx) => Promise.all(waiting.map(async (id) => (await ctx.db.get(id))?.recipientTags)));
      return { ...all, under, aimed };
    };

    it("a removal given up after its first step alone: the one being sent is safe at once, and then every one that waits", { timeout: HEAVY_TEST_MS }, async () => {
      const { row, under, reached, aimed, settle } = await givenUp((asA) => asA.mutation(api.tags.remove, { tagName: "Lead" }));
      expect(await row(under)).toMatchObject({ recipientTags: [], removedTags: ["Lead"] });
      expect(await reached(under)).toEqual([]);
      expect((await aimed()).filter((tags) => tags?.length)).not.toHaveLength(0);
      await settle();
      expect((await aimed()).filter((tags) => tags?.length)).toEqual([]);
    });

    it("until the last newsletter has been gone over it still counts as running: one going out is safe, and nobody can take the name again", { timeout: HEAVY_TEST_MS }, async () => {
      const { t, org, asA, newsletter, reached, settle } = await givenUp((as) => as.mutation(api.tags.remove, { tagName: "Lead" }));
      // Aimed at the tag and on its way out, where the first call did not reach: the last contact still carries it.
      expect(await reached(await newsletter("sending"))).toEqual([]);
      const draft = await t.run((ctx) =>
        ctx.db.insert("newsletters", { organizationId: org, name: "N", subject: "S", body: "", recipientFilter: "tags", recipientTags: ["Prospect"], status: "draft", createdAt: 1 }),
      );
      const rename = () => asA.mutation(api.tags.rename, { oldName: "Prospect", newName: "Lead" });
      await expect(rename()).rejects.toThrow(TAG_CHANGE_BUSY);
      // Its own notices only: the newsletter that reached nobody has one too.
      const notices = () => t.run(async (ctx) => (await ctx.db.query("alerts").collect()).filter((one) => one.tagChangeId));
      expect(await notices()).toEqual([]);
      await settle();
      expect(await notices()).toMatchObject([{ message: stoppedTagChangeMessage({ kind: "remove", from: "Lead" }) }]);
      // Over: the name can be used again, and nothing behind it takes it away.
      await rename();
      await settle();
      expect((await t.run((ctx) => ctx.db.get(draft)))?.recipientTags).toEqual(["Lead"]);
    });

    it("should going over them fail too, it is over the next time, so the tags are never held for ever", { timeout: HEAVY_TEST_MS }, async () => {
      const { t, asA } = await givenUp((as) => as.mutation(api.tags.remove, { tagName: "Lead" }));
      await t.run(async (ctx) => {
        for (const job of await ctx.db.system.query("_scheduled_functions").collect()) if (job.state.kind === "pending") await ctx.scheduler.cancel(job._id);
      });
      vi.setSystemTime(Date.now() + TAG_CHANGE_STUCK_MS + 1000);
      await t.mutation(internal.tags.resumeStalledTagChanges, {});
      expect(await changes(t)).toEqual([]);
      expect(await t.run((ctx) => ctx.db.query("alerts").collect())).toHaveLength(1);
      expect(await asA.query(api.tags.changeInProgress, {})).toBeNull();
    });

    it("a rename given up: each goes to both names, as some contacts have the one and some the other", { timeout: HEAVY_TEST_MS }, async () => {
      const { aimed, settle } = await givenUp((asA) => asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" }));
      await settle();
      expect((await aimed()).every((tags) => tags?.join() === "Lead,Prospect")).toBe(true);
    });

    it("a renamed one reaches someone the rename has passed, also before it is the newsletter's turn", { timeout: HEAVY_TEST_MS }, async () => {
      const { asA, newsletter, reached } = await going(0);
      await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" });
      expect(await reached(await newsletter("sending"))).toEqual(["ann@example.com"]);
    });
  });

  it("a removal that moves people to another tag, past 1,000", { timeout: HEAVY_TEST_MS }, async () => {
    const { asA, tagsOf, settle } = await workspace(1600, (i) => (i % 2 ? ["Old", "Buyer"] : ["Buyer"]));
    expect(await asA.mutation(api.tags.remove, { tagName: "Old", reassignTo: "Past Client" })).toMatchObject({ done: false });
    expect(await asA.query(api.tags.changeInProgress, {})).toEqual({ kind: "remove", from: "Old", to: "Past Client" });
    await settle();
    const all = await tagsOf();
    expect(all.filter((tags) => tags.includes("Old"))).toHaveLength(0);
    expect(all.filter((tags) => tags.includes("Past Client"))).toHaveLength(800);
    expect(all.every((tags) => tags.includes("Buyer"))).toBe(true);
  });

  it("a change that stalls is resumed from where it stopped, and each page runs once", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, asA, tagsOf, settle } = await workspace(1300, () => ["Lead"]);
    await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" });
    // The next page never runs.
    await t.run(async (ctx) => {
      for (const job of await ctx.db.system.query("_scheduled_functions").collect()) {
        if (job.state.kind === "pending") await ctx.scheduler.cancel(job._id);
      }
    });
    const [stalled] = await changes(t);
    await t.mutation(internal.tags.resumeStalledTagChanges, {});
    expect((await changes(t))[0].updatedAt).toBe(stalled.updatedAt);

    vi.setSystemTime(Date.now() + TAG_CHANGE_STUCK_MS + 1000);
    await t.mutation(internal.tags.resumeStalledTagChanges, {});
    // Resumed a second time while the first resume is still waiting: still one run per page.
    vi.setSystemTime(Date.now() + TAG_CHANGE_STUCK_MS + 1000);
    await t.mutation(internal.tags.resumeStalledTagChanges, {});
    await settle();
    expect((await tagsOf()).every((tags) => tags.length === 1 && tags[0] === "Prospect")).toBe(true);
    expect(await changes(t)).toHaveLength(0);
  });

  it("never shows or changes another workspace's change", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, asA } = await workspace(1100, () => ["Lead"]);
    await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" });
    const asB = t.withIdentity(makeIdentity("org_b", "user_b"));
    expect(await asB.query(api.tags.changeInProgress, {})).toBeNull();
    // Workspace B can change its own tags meanwhile.
    expect(await asB.mutation(api.tags.rename, { oldName: "Lead", newName: "Hot" })).toEqual({ updated: 1, done: true });
  });

  it("a change that keeps failing is given up after 3 resumes at the same page, with one alert, and can be run again", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, org, asA, tagsOf, settle } = await workspace(1300, () => ["Lead"]);
    const { changeId } = await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" });
    const why = (who = asA, id = changeId!) => who.query(api.tags.changeStopped, { changeId: id });
    expect(await why()).toBeNull();
    // Every page from here fails: a cursor no page can be read from.
    const [running] = await changes(t);
    await t.run(async (ctx) => {
      for (const job of await ctx.db.system.query("_scheduled_functions").collect()) {
        if (job.state.kind === "pending") await ctx.scheduler.cancel(job._id);
      }
      await ctx.db.patch(running._id, { cursor: "not a cursor" });
    });
    await expect(t.mutation(internal.tags.continueTagChange, { changeId: running._id, cursor: "not a cursor" })).rejects.toThrow();

    const alerts = () => t.run((ctx) => ctx.db.query("alerts").withIndex("by_organizationId", (q) => q.eq("organizationId", org)).collect());
    const tick = async () => {
      vi.setSystemTime(Date.now() + TAG_CHANGE_STUCK_MS + 1000);
      await t.mutation(internal.tags.resumeStalledTagChanges, {});
      // The resumed page fails again (convex-test logs the failed job), so the row stays where it was.
      await settle();
      expect((await changes(t))[0].cursor).toBe("not a cursor");
    };
    for (let i = 1; i <= TAG_CHANGE_MAX_RESUMES; i++) {
      await tick();
      expect((await changes(t))[0].resumes).toBe(i);
      expect(await alerts()).toHaveLength(0);
    }
    vi.setSystemTime(Date.now() + TAG_CHANGE_STUCK_MS + 1000);
    await t.mutation(internal.tags.resumeStalledTagChanges, {});
    // A page of its contacts that comes late does nothing any more.
    await t.mutation(internal.tags.continueTagChange, { changeId: running._id, cursor: "not a cursor" });
    await settle();
    expect(await changes(t)).toHaveLength(0);
    expect(await asA.query(api.tags.changeInProgress, {})).toBeNull();
    const given = await alerts();
    expect(given).toHaveLength(1);
    expect(given[0]).toMatchObject({ type: "system", message: "Renaming Lead to Prospect stopped part way. Run it again: contacts already changed are left as they are." });
    // What the Tags page shows in place of "Renamed to Prospect"; not of a later change, nor to another workspace.
    expect(await why()).toBe(given[0].message);
    expect(await why(t.withIdentity(makeIdentity("org_b", "user_b")))).toBeNull();
    await t.mutation(internal.tags.resumeStalledTagChanges, {});
    expect(await alerts()).toHaveLength(1);

    // Running it again finishes it; the one given up does not speak for it.
    const again = await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" });
    expect(await why(asA, again.changeId)).toBeNull();
    await settle();
    expect((await tagsOf()).every((tags) => tags.length === 1 && tags[0] === "Prospect")).toBe(true);
  });

  it("the alert wording for a removal", () => {
    expect(stoppedTagChangeMessage({ kind: "remove", from: "Hot" })).toBe("Removing Hot stopped part way. Run it again: contacts already changed are left as they are.");
    expect(stoppedTagChangeMessage({ kind: "remove", from: "Hot", to: "Warm" })).toBe(
      "Removing Hot and moving its contacts to Warm stopped part way. Run it again: contacts already changed are left as they are.",
    );
  });
});

describe("tags written while a change is still going through the contacts come out already changed", () => {
  it("rename: a contact the run has passed is given the old tag by hand, and a new contact is added with it", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, asA, ids, settle } = await workspace(1300, () => ["Lead"]);
    await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" });
    // Contact #10 is behind the run: given Lead again by hand.
    await asA.mutation(api.contacts.updateTags, { id: ids[10], tags: ["Lead", "Buyer"] });
    expect((await t.run((ctx) => ctx.db.get(ids[10])))?.tags).toEqual(["Prospect", "Buyer"]);
    await asA.mutation(api.contacts.update, { id: ids[11], tags: ["Lead"] });
    expect((await t.run((ctx) => ctx.db.get(ids[11])))?.tags).toEqual(["Prospect"]);
    const added = await asA.mutation(api.contacts.create, { primaryName: "Newcomer", tags: ["Lead"] });
    expect((await t.run((ctx) => ctx.db.get(added)))?.tags).toEqual(["Prospect"]);
    await settle();
    const list = await asA.query(api.tags.list, {});
    // "Lead" was one of the suggested tags: the rename renamed it there too (E-f1), so it is not listed at all.
    expect(list.tags.find((tag) => tag.name === "Lead")).toBeUndefined();
    expect(list.tags.find((tag) => tag.name === "Prospect")?.count).toBeGreaterThan(0);
  });

  it("remove: a tag given after the call returned is not kept on some contacts and stripped from others", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, asA, ids, settle } = await workspace(1300, () => ["Hot"]);
    await asA.mutation(api.tags.remove, { tagName: "Hot", reassignTo: "Warm" });
    // Ahead of the run and behind it: both come out as the change makes them, at once.
    await asA.mutation(api.contacts.updateTags, { id: ids[1200], tags: ["Hot", "Buyer"] });
    await asA.mutation(api.contacts.updateTags, { id: ids[5], tags: ["Hot"] });
    expect((await t.run((ctx) => ctx.db.get(ids[1200])))?.tags).toEqual(["Buyer", "Warm"]);
    expect((await t.run((ctx) => ctx.db.get(ids[5])))?.tags).toEqual(["Warm"]);
    await settle();
    expect((await t.run((ctx) => ctx.db.get(ids[1200])))?.tags).toEqual(["Buyer", "Warm"]);
    // Once it has finished, the tag can be given again and stays.
    await asA.mutation(api.contacts.updateTags, { id: ids[5], tags: ["Hot"] });
    expect((await t.run((ctx) => ctx.db.get(ids[5])))?.tags).toEqual(["Hot"]);
  });

  it("an import during a rename: new and merged contacts get the new name", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, asA, settle } = await workspace(1300, () => ["Lead"]);
    const existing = await asA.mutation(api.contacts.create, { primaryName: "Known Person", primaryEmail: "known@example.com" });
    await asA.mutation(api.tags.rename, { oldName: "Lead", newName: "Prospect" });
    await asA.mutation(api.contactImport.importBatch, {
      duplicateAction: "merge",
      contacts: [
        { primaryName: "Known Person", primaryEmail: "known@example.com", tags: ["Lead"] },
        { primaryName: "Fresh Person", primaryEmail: "fresh@example.com", tags: ["Lead", "Seller"] },
      ],
    });
    expect((await t.run((ctx) => ctx.db.get(existing)))?.tags).toEqual(["Prospect"]);
    const fresh = await t.run((ctx) => ctx.db.query("contacts").collect());
    expect(fresh.find((c) => c.primaryEmail === "fresh@example.com")?.tags).toEqual(["Prospect", "Seller"]);
    await settle();
  });

  it("an open-house sign-in during a rename of its tag: a new visitor gets the new name, and someone known is not tagged", { timeout: HEAVY_TEST_MS }, async () => {
    const { t, org, asA, settle } = await workspace(1300, (i) => (i % 2 ? ["Open House"] : undefined));
    const returning = await asA.mutation(api.contacts.create, { primaryName: "Back Again", primaryEmail: "back@example.com" });
    await asA.mutation(api.tags.rename, { oldName: "Open House", newName: "Open House Guests" });
    await signInOnline(t, org, { name: "Back Again", email: "back@example.com", phone: "239-555-0101" });
    await signInOnline(t, org, { name: "First Visit", email: "first@example.com", phone: "239-555-0102" });
    expect((await t.run((ctx) => ctx.db.get(returning)))?.tags).toBeUndefined();
    const all = await t.run((ctx) => ctx.db.query("contacts").collect());
    expect(all.find((c) => c.primaryEmail === "first@example.com")?.tags).toEqual(["Open House Guests"]);
    await settle();
    expect((await t.run((ctx) => ctx.db.query("contacts").collect())).some((c) => c.tags?.includes("Open House"))).toBe(false);
  });

  it("with no change running, tags are stored exactly as given", async () => {
    const { t, asA, ids } = await workspace(3, () => ["Lead"]);
    await asA.mutation(api.contacts.updateTags, { id: ids[0], tags: ["Lead", "Lead2"] });
    expect((await t.run((ctx) => ctx.db.get(ids[0])))?.tags).toEqual(["Lead", "Lead2"]);
  });
});
