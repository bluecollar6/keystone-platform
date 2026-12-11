import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { serverMessage } from "../../src/lib/server-message";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { PLANNED_CHANGED, PLANNED_FULL, PLANNED_MAX, PLANNED_WORDS_MAX, dayLabel, placeNames, plannedProblems, plannedVersion } from "../lib/plannedPosts";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

const DAY = 86_400_000;
const day = (from = 0) => new Date(Date.now() + from * DAY).toISOString().slice(0, 10);

async function setup() {
  const t = createTestConvex();
  const orgA = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const orgB = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const as = (org: string, user?: string) => t.withIdentity(makeIdentity(org, user));
  const member = (clerkUserId: string, role: "agent" | "assistant") =>
    t.run((ctx) => ctx.db.insert("users", { organizationId: orgA, clerkUserId, role, name: clerkUserId, email: `${clerkUserId}@example.test`, createdAt: 1 }));
  await member("user_mate", "agent");
  await member("user_looks", "assistant");
  const property = async (organizationId: Id<"organizations">, more: Partial<Doc<"properties">> = {}) => {
    const id = await (organizationId === orgA ? as("org_a") : as("org_b", "user_b")).mutation(api.properties.create, { address: "12 Palm Ave" });
    await t.run((ctx) => ctx.db.patch(id, { stage: "live" as const, ...more }));
    return id;
  };
  const written = (propertyId: Id<"properties">, text: string) =>
    t.run((ctx) =>
      ctx.db.insert("propertySocialPosts", { organizationId: orgA, propertyId, occasion: "open_house", platform: "facebook", text, generatedAt: 1, updatedAt: 1 }),
    );
  const me = as("org_a");
  const row = (id: Id<"socialPosts">) => t.run((ctx) => ctx.db.get(id));
  const list = (who = me) => who.query(api.social.planned, {});
  return { t, orgA, orgB, property, written, me, mate: as("org_a", "user_mate"), looks: as("org_a", "user_looks"), other: as("org_b", "user_b"), row, list };
}
const POST = { words: "  Open house on Saturday.  ", places: ["facebook" as const], day: day(2) };
/** POST as it is saved, and so as a form opened on it. */
const basedOn = plannedVersion({ ...POST, words: POST.words.trim() });
/** A row as older versions left it. */
const old = (organizationId: Id<"organizations">, more: Partial<Doc<"socialPosts">>) =>
  ({ organizationId, content: "Old", platforms: ["facebook" as const], status: "draft" as const, createdAt: 1, ...more });

describe("the rules the screen and the server share", () => {
  const ok = { words: "Hi", places: ["facebook"] as const, day: "2026-12-12" };
  it("asks for words, a place and a real day", () => {
    expect(plannedProblems(ok)).toEqual({});
    expect(plannedProblems({ words: "  ", places: [], day: "" })).toEqual({ words: "Write the words first.", places: "Tick at least one place.", day: "Choose the day." });
    expect(plannedProblems({ ...ok, day: "2026-02-30" })).toEqual({ day: "Choose a real date." });
  });
  it("says when it is too long, for us or for a place it goes to", () => {
    expect(plannedProblems({ ...ok, words: "x".repeat(PLANNED_WORDS_MAX) })).toEqual({});
    expect(plannedProblems({ ...ok, words: "x".repeat(PLANNED_WORDS_MAX + 1) }).words).toBe("At most 5,000 characters. This has 5,001.");
    expect(plannedProblems({ ...ok, places: ["facebook", "instagram"], words: "x".repeat(2201) }).words).toBe("Instagram takes at most 2,200 characters. This has 2,201.");
    expect(plannedProblems({ ...ok, places: ["linkedin"], words: "x".repeat(3001) }).words).toBe("LinkedIn takes at most 3,000 characters. This has 3,001.");
  });
  it("words the places and the days", () => {
    expect([placeNames(["linkedin"]), placeNames(["linkedin", "facebook"]), placeNames(["instagram", "linkedin", "facebook"])]).toEqual([
      "LinkedIn", "Facebook and LinkedIn", "Facebook, Instagram and LinkedIn",
    ]);
    expect([dayLabel("2026-12-12", "2026-12-10"), dayLabel("2027-01-02", "2026-12-10")]).toEqual(["Sat, Dec 12", "Sat, Jan 2, 2027"]);
  });
});

describe("planning a post", () => {
  it("keeps the words, the places and the day, in one's own words or for a property", async () => {
    const { me, property, orgA, list } = await setup();
    const home = await property(orgA);
    const own = await me.mutation(api.social.plan, POST);
    const about = await me.mutation(api.social.plan, { ...POST, propertyId: home, places: ["linkedin", "linkedin"] });
    const { toPost, posted, full } = await list();
    expect([posted, full]).toEqual([[], false]);
    expect(toPost.find((one) => one._id === own)).toEqual({
      _id: own, words: "Open house on Saturday.", places: ["facebook"], day: POST.day, at: null, property: null, sourceChanged: false, posted: null,
    });
    expect(toPost.find((one) => one._id === about)).toMatchObject({ places: ["linkedin"], property: { _id: home, address: "12 Palm Ave", toolOpen: true } });
  });

  it("copied from a property's post, says when that post changes, and leaves that post alone", async () => {
    const { t, me, property, written, orgA, list } = await setup();
    const home = await property(orgA);
    const source = await written(home, "Come and see it.");
    const from = { occasion: "open_house" as const, platform: "facebook" as const, text: "Come and see it." };
    await me.mutation(api.social.plan, { ...POST, words: "Come and see it. Bring a friend.", propertyId: home, from });
    const changed = async () => (await list()).toPost[0].sourceChanged;
    // Her own change to the planned words is not a change of the property's post.
    expect(await changed()).toBe(false);
    expect((await t.run((ctx) => ctx.db.get(source)))?.text).toBe("Come and see it.");
    await t.run((ctx) => ctx.db.patch(source, { text: "Come on Sunday." }));
    expect(await changed()).toBe(true);
    await t.run((ctx) => ctx.db.delete(source));
    expect(await changed()).toBe(false);
  });

  it("from a post written before each occasion kept its own", async () => {
    const { me, property, orgA, list, t } = await setup();
    const posts = { occasion: "just_listed" as const, facebook: "Just listed.", instagram: "New!", short: "New", generatedAt: 1 };
    const home = await property(orgA, { socialPosts: posts });
    await me.mutation(api.social.plan, { ...POST, propertyId: home, from: { occasion: "just_listed", platform: "instagram", text: "New!" } });
    expect((await list()).toPost[0].sourceChanged).toBe(false);
    await t.run((ctx) => ctx.db.patch(home, { socialPosts: { ...posts, instagram: "Newer!" } }));
    expect((await list()).toPost[0].sourceChanged).toBe(true);
  });

  it("rewritten between choosing and saving: said, as the words here are the ones from before", async () => {
    const { me, property, written, orgA, list } = await setup();
    const home = await property(orgA);
    await written(home, "The newer words.");
    const from = { occasion: "open_house" as const, platform: "facebook" as const, text: "The words she chose." };
    await me.mutation(api.social.plan, { ...POST, words: from.text, propertyId: home, from });
    expect((await list()).toPost[0].sourceChanged).toBe(true);
    await expect(me.mutation(api.social.plan, { ...POST, propertyId: home, from: { ...from, text: "x".repeat(10_001) } })).rejects.toThrow("too long to copy");
  });

  it("a property that is another workspace's is never named, whatever the row says", async () => {
    const { t, property, orgA, orgB, list } = await setup();
    const theirs = await property(orgB);
    await t.run((ctx) => ctx.db.insert("socialPosts", old(orgA, { status: "scheduled", plannedFor: day(), propertyId: theirs })));
    expect((await list()).toPost[0].property).toBeNull();
  });

  it("refuses what the screen would, and more than the most there can be", async () => {
    const { t, me, orgA, list } = await setup();
    await expect(me.mutation(api.social.plan, { ...POST, words: " " })).rejects.toThrow("Write the words first.");
    await expect(me.mutation(api.social.plan, { ...POST, places: [] })).rejects.toThrow("Tick at least one place.");
    await expect(me.mutation(api.social.plan, { ...POST, day: "tomorrow" })).rejects.toThrow("Choose a real date.");
    await t.run(async (ctx) => {
      for (let i = 0; i < PLANNED_MAX; i++) await ctx.db.insert("socialPosts", old(orgA, { status: i % 2 ? "draft" : "scheduled", plannedFor: day() }));
    });
    expect((await list()).full).toBe(true);
    await expect(me.mutation(api.social.plan, POST)).rejects.toThrow(PLANNED_FULL);
  });

  it("the property of another workspace is refused; one deleted since leaves the post and its words", async () => {
    const { t, me, property, orgA, orgB, list } = await setup();
    await expect(me.mutation(api.social.plan, { ...POST, propertyId: await property(orgB) })).rejects.toThrow("Property not found");
    const home = await property(orgA);
    await me.mutation(api.social.plan, { ...POST, propertyId: home });
    await t.run((ctx) => ctx.db.delete(home));
    expect((await list()).toPost[0]).toMatchObject({ words: "Open house on Saturday.", property: null });
  });
});

describe("changing, deleting and posting", () => {
  it("changes the words, the places and the day; deletes it", async () => {
    const { me, row, list } = await setup();
    const id = await me.mutation(api.social.plan, POST);
    await me.mutation(api.social.change, { id, basedOn, words: "On Sunday.", places: ["instagram", "linkedin"], day: day(3) });
    expect((await list()).toPost).toMatchObject([{ words: "On Sunday.", places: ["instagram", "linkedin"], day: day(3) }]);
    const now = plannedVersion({ words: "On Sunday.", places: ["linkedin", "instagram"], day: day(3) });
    await expect(me.mutation(api.social.change, { id, ...POST, basedOn: now, words: "" })).rejects.toThrow("Write the words first.");
    await me.mutation(api.social.remove, { id });
    expect(await row(id)).toBeNull();
  });

  it("two people changing one at once: the second is refused and told, and the first's words stay", async () => {
    const { t, me, mate, orgA, row } = await setup();
    const id = await me.mutation(api.social.plan, POST);
    await mate.mutation(api.social.change, { id, ...POST, basedOn, words: "From the teammate" });
    await expect(me.mutation(api.social.change, { id, ...POST, basedOn, words: "Mine" })).rejects.toThrow(PLANNED_CHANGED);
    expect((await row(id))?.content).toBe("From the teammate");
    // One from before days were kept can be changed too: it is opened with no day saved.
    const before = await t.run((ctx) => ctx.db.insert("socialPosts", old(orgA, { status: "failed", scheduledAt: 1000 })));
    await me.mutation(api.social.change, { id: before, ...POST, basedOn: plannedVersion({ words: "Old", places: ["facebook"], day: "" }) });
    expect(await row(before)).toMatchObject({ status: "scheduled", plannedFor: POST.day });
  });

  it("I posted it: kept with the day they say and who; Undo puts it back on its day", async () => {
    const { me, mate, row, list } = await setup();
    const id = await me.mutation(api.social.plan, POST);
    await me.mutation(api.social.markPosted, { id, day: day() });
    // Said again, by anyone: the first stays.
    await mate.mutation(api.social.markPosted, { id, day: day(-1) });
    expect((await list()).toPost).toEqual([]);
    expect((await list()).posted).toMatchObject([{ _id: id, posted: { day: day(), byYou: true } }]);
    expect((await list(mate)).posted[0].posted?.byYou).toBe(false);
    for (const work of [() => me.mutation(api.social.change, { id, basedOn, ...POST }), () => me.mutation(api.social.remove, { id })]) {
      await expect(work()).rejects.toThrow("This post is marked as posted. Press Undo on it first.");
    }
    await mate.mutation(api.social.undoPosted, { id });
    await me.mutation(api.social.undoPosted, { id });
    expect((await list()).toPost).toMatchObject([{ _id: id, day: POST.day, posted: null }]);
    const after = await row(id);
    expect([after?.postedOn, after?.postedAt, after?.markedBy]).toEqual([undefined, undefined, undefined]);
  });

  it("not for a day still to come, but for the agent's today where that is already tomorrow here", async () => {
    const { me, row } = await setup();
    const id = await me.mutation(api.social.plan, POST);
    for (const wrong of [day(2), "someday"]) await expect(me.mutation(api.social.markPosted, { id, day: wrong })).rejects.toThrow("That day has not come yet.");
    await expect(me.mutation(api.social.markPosted, { id, day: day(-2) })).rejects.toThrow("That day is before this post was planned.");
    await me.mutation(api.social.markPosted, { id, day: day(1) });
    // Where the agent is it may still be yesterday.
    const second = await me.mutation(api.social.plan, POST);
    await me.mutation(api.social.markPosted, { id: second, day: day(-1) });
    expect((await row(second))?.postedOn).toBe(day(-1));
  });

  it("every refusal carries its words as data, the only way they reach the screen of a live backend", async () => {
    const { t, me, orgA } = await setup();
    // As a live backend passes them on: a ConvexError keeps its data, any other error loses its words.
    const live = (error: unknown) => (error instanceof ConvexError ? Object.assign(new ConvexError(error.data), { message: "Server Error" }) : new Error("Server Error"));
    const said = (work: Promise<unknown>) => work.then(() => "not refused", (error: unknown) => serverMessage(live(error), "fallback"));
    const id = await me.mutation(api.social.plan, POST);
    const long = { occasion: "open_house" as const, platform: "facebook" as const, text: "x".repeat(10_001) };
    expect(await said(me.mutation(api.social.plan, { ...POST, words: " " }))).toBe("Write the words first.");
    expect(await said(me.mutation(api.social.plan, { ...POST, words: "x".repeat(PLANNED_WORDS_MAX + 1) }))).toMatch(/^At most 5,000 characters\./);
    expect(await said(me.mutation(api.social.plan, { ...POST, from: long }))).toBe("That post is too long to copy.");
    expect(await said(me.mutation(api.social.change, { id, ...POST, basedOn: "older" }))).toBe(PLANNED_CHANGED);
    expect(await said(me.mutation(api.social.markPosted, { id, day: day(3) }))).toBe("That day has not come yet.");
    expect(await said(me.mutation(api.social.markPosted, { id, day: day(-3) }))).toBe("That day is before this post was planned.");
    await me.mutation(api.social.markPosted, { id, day: day() });
    expect(await said(me.mutation(api.social.remove, { id }))).toBe("This post is marked as posted. Press Undo on it first.");
    await t.run(async (ctx) => {
      for (let i = 0; i < PLANNED_MAX; i++) await ctx.db.insert("socialPosts", old(orgA, { status: "scheduled", plannedFor: day() }));
    });
    expect(await said(me.mutation(api.social.plan, POST))).toBe(PLANNED_FULL);
    expect(await said(me.mutation(api.social.undoPosted, { id }))).toBe(PLANNED_FULL);
  });

  it("Undo is refused when there is no room for it, so nothing drops off the screen", async () => {
    const { t, me, orgA, row } = await setup();
    const id = await me.mutation(api.social.plan, POST);
    await me.mutation(api.social.markPosted, { id, day: day() });
    const last = await t.run(async (ctx) => {
      let one: Id<"socialPosts"> | undefined;
      for (let i = 0; i < PLANNED_MAX; i++) one = await ctx.db.insert("socialPosts", old(orgA, { status: "scheduled", plannedFor: day() }));
      return one!;
    });
    await expect(me.mutation(api.social.undoPosted, { id })).rejects.toThrow(PLANNED_FULL);
    expect((await row(id))?.status).toBe("published");
    await me.mutation(api.social.remove, { id: last });
    await me.mutation(api.social.undoPosted, { id });
    expect((await row(id))?.status).toBe("scheduled");
  });

  it("says whether one is still there, also when it is posted; to another workspace none is", async () => {
    const { me, other } = await setup();
    const id = await me.mutation(api.social.plan, POST);
    await me.mutation(api.social.markPosted, { id, day: day() });
    expect([await me.query(api.social.exists, { id }), await other.query(api.social.exists, { id })]).toEqual([true, false]);
    await me.mutation(api.social.undoPosted, { id });
    await me.mutation(api.social.remove, { id });
    expect(await me.query(api.social.exists, { id })).toBe(false);
  });

  it("nothing marks one by itself: a late post is simply late", async () => {
    const { t, orgA, list } = await setup();
    await t.run((ctx) => ctx.db.insert("socialPosts", old(orgA, { status: "scheduled", plannedFor: day(-3) })));
    expect((await list()).toPost).toMatchObject([{ day: day(-3), posted: null }]);
  });
});

describe("who may", () => {
  it("someone who may only look sees them and changes nothing; another workspace sees none and reaches none", async () => {
    const { me, looks, other, row, list } = await setup();
    const id = await me.mutation(api.social.plan, POST);
    expect((await list(looks)).toPost).toHaveLength(1);
    expect(await list(other)).toEqual({ toPost: [], posted: [], morePosted: false, full: false });
    const before = await row(id);
    for (const who of [looks, other]) {
      await expect(who.mutation(api.social.change, { id, basedOn, ...POST, words: "Mine" })).rejects.toThrow();
      await expect(who.mutation(api.social.remove, { id })).rejects.toThrow();
      await expect(who.mutation(api.social.markPosted, { id, day: day() })).rejects.toThrow();
      await expect(who.mutation(api.social.undoPosted, { id })).rejects.toThrow();
    }
    await expect(looks.mutation(api.social.plan, POST)).rejects.toThrow();
    expect(await row(id)).toEqual(before);
  });
});

describe("rows from before", () => {
  it("sample ones that say published are only marked as posted, with no numbers; nothing of theirs is deleted by Undo", async () => {
    const { t, me, orgA, row, list } = await setup();
    const engagement = { likes: 47, comments: 8 };
    const id = await t.run((ctx) => ctx.db.insert("socialPosts", old(orgA, { status: "published", publishedAt: 5, engagement })));
    const [shown] = (await list()).posted;
    expect(shown.posted).toEqual({ day: null, at: 5, byYou: false });
    expect(JSON.stringify(shown)).not.toContain("47");
    await me.mutation(api.social.undoPosted, { id });
    expect(await row(id)).toMatchObject({ status: "draft", publishedAt: 5, engagement });
  });

  it("one an older version left half way, or a draft with no day, is to be posted like any other: changed, given a day, deleted", async () => {
    const { t, me, orgA, row, list } = await setup();
    const add = (status: "publishing" | "draft") => t.run((ctx) => ctx.db.insert("socialPosts", old(orgA, { status })));
    for (const status of ["publishing", "draft"] as const) {
      const id = await add(status);
      expect((await list()).toPost).toMatchObject([{ _id: id, day: null, posted: null }]);
      await me.mutation(api.social.change, { id, ...POST, basedOn: plannedVersion({ words: "Old", places: ["facebook"], day: "" }) });
      expect(await row(id)).toMatchObject({ status: "scheduled", plannedFor: POST.day });
      await me.mutation(api.social.markPosted, { id, day: day() });
      await me.mutation(api.social.undoPosted, { id });
      await me.mutation(api.social.remove, { id });
      expect(await row(id)).toBeNull();
      await me.mutation(api.social.remove, { id: await add(status) });
    }
  });

  it("a failed or timed one is still to be posted, at its time; the newest marked come first, and only so many", async () => {
    const { t, me, orgA, list } = await setup();
    await t.run((ctx) => ctx.db.insert("socialPosts", old(orgA, { status: "failed", scheduledAt: 1000, errorMessage: "No" })));
    expect((await list()).toPost).toMatchObject([{ day: null, at: 1000 }]);
    await t.run(async (ctx) => {
      for (let i = 0; i < 51; i++) await ctx.db.insert("socialPosts", old(orgA, { status: "published", content: `P${i}` }));
    });
    const id = await me.mutation(api.social.plan, POST);
    await me.mutation(api.social.markPosted, { id, day: day() });
    const { posted, morePosted } = await list();
    expect([posted.length, posted[0]._id, morePosted]).toEqual([50, id, true]);
  });

  it("the count leaves out what people marked, and changes nothing", async () => {
    const { t, me, orgA } = await setup();
    const mock = { facebook: { success: true, postId: "mock_facebook_1" } };
    await t.run(async (ctx) => {
      await ctx.db.insert("socialPosts", old(orgA, { status: "published", platformResults: mock }));
      await ctx.db.insert("socialPosts", old(orgA, { status: "published" }));
    });
    const id = await me.mutation(api.social.plan, POST);
    await me.mutation(api.social.markPosted, { id, day: day() });
    expect(await t.query(internal.social.countPublished, {})).toEqual({ published: 2, madeUp: 1, more: false });
  });
});
