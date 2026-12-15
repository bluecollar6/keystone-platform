import { ConvexError } from "convex/values";
import { afterEach, describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { AGENT_WEBSITES, POST_CHANGED, TITLE_MAX } from "../lib/blogWords";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * Set 3 review: whether the app made a post's address is kept on the post (slugMade), not guessed from how it looks.
 * Only an address the app made follows the title, and only while the post was never ready. Who may ask titleUsed, and
 * a form left open while the post was made ready elsewhere.
 */

afterEach(() => {
  AGENT_WEBSITES.open = false;
});

async function setup() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { organizationId: org, clerkUserId: "user_admin", role: "admin", name: "A", email: "a@example.test", createdAt: 1 });
    await ctx.db.insert("users", { organizationId: org, clerkUserId: "user_agent", role: "agent", name: "B", email: "b@example.test", createdAt: 1 });
    await ctx.db.insert("users", { organizationId: org, clerkUserId: "user_look", role: "assistant", name: "C", email: "c@example.test", createdAt: 1 });
  });
  const admin = t.withIdentity(makeIdentity("org_a", "user_admin"));
  const start = (title: string, slug?: string) =>
    admin.mutation(api.blog.create, { title, content: "<p>Hello</p>", isPublished: false, ...(slug ? { slug } : {}) });
  const post = async (id: Id<"blogPosts">) => (await admin.query(api.blog.get, { id }))!;
  const save = async (id: Id<"blogPosts">, title: string, slug?: string) => {
    const now = await post(id);
    return await admin.mutation(api.blog.update, { id, title, content: now.content, slug: slug ?? now.slug, savedAt: now.savedAt });
  };
  const row = async (id: Id<"blogPosts">) => (await t.run((ctx) => ctx.db.get(id))) as Doc<"blogPosts">;
  const put = (fields: { title: string; slug: string }) =>
    t.run((ctx) => ctx.db.insert("blogPosts", { organizationId: org, content: "<p>x</p>", isPublished: false, createdAt: 1, ...fields }));
  return { t, admin, start, post, save, row, put };
}

describe("an address is the app's only when the app made it", () => {
  it("typed to look like a numbered one, it is kept when the title is fixed", async () => {
    const { start, save, row } = await setup();
    const id = await start("Market update", "market-update-12");
    await save(id, "Market update!");
    expect((await row(id)).slug).toBe("market-update-12");
    expect((await row(id)).slugMade).toBeUndefined();
  });

  it("typed to look like the title with an ending, it is kept", async () => {
    const { start, save, row } = await setup();
    const id = await start("Top", "top-10");
    await save(id, "Top!");
    expect((await row(id)).slug).toBe("top-10");
  });

  it("made by the app, it follows, whatever it looks like", async () => {
    const { start, save, row } = await setup();
    const id = await start("Top 10");
    expect(await row(id)).toMatchObject({ slug: "top-10", slugMade: true });
    await save(id, "Top 12");
    expect(await row(id)).toMatchObject({ slug: "top-12", slugMade: true });
  });

  it("typed over a made one: the mark goes, and it stays put after", async () => {
    const { start, save, row } = await setup();
    const id = await start("Market update");
    await save(id, "Market update", "march");
    expect((await row(id)).slugMade).toBeUndefined();
    await save(id, "Spring market");
    expect((await row(id)).slug).toBe("march");
  });

  it("an emptied box makes it the app's again, so it follows from then on", async () => {
    const { start, save, row } = await setup();
    const id = await start("Market update", "march");
    await save(id, "Market update", "");
    expect(await row(id)).toMatchObject({ slug: "market-update", slugMade: true });
    await save(id, "Spring market");
    expect((await row(id)).slug).toBe("spring-market");
  });

  it("a post from before the mark does not follow; emptying its box still remakes it", async () => {
    const { save, row, put } = await setup();
    const id = await put({ title: "Market update", slug: "market-update" });
    await save(id, "Spring market");
    expect((await row(id)).slug).toBe("market-update");
    await save(id, "Spring market", "");
    expect(await row(id)).toMatchObject({ slug: "spring-market", slugMade: true });
  });

  it("the form is told whether the address is the app's", async () => {
    const { start, post } = await setup();
    expect((await post(await start("Market update"))).slugMade).toBe(true);
    expect((await post(await start("Rates", "rates-now"))).slugMade).toBe(false);
  });
});

describe("a form left open while the post was made ready elsewhere", () => {
  it("its save is refused and the address is unchanged", async () => {
    const { admin, start, post, row } = await setup();
    const id = await start("Market update");
    const before = await post(id);
    await admin.mutation(api.blog.publish, { id, savedAt: before.savedAt });
    for (const slug of [before.slug, "", "typed-new"]) {
      const error = await admin
        .mutation(api.blog.update, { id, title: "Other title", content: before.content, slug, savedAt: before.savedAt })
        .then(() => null, (cause: unknown) => cause);
      expect(error).toBeInstanceOf(ConvexError);
      expect((error as ConvexError<string>).data).toBe(POST_CHANGED);
    }
    expect((await row(id)).slug).toBe("market-update");
  });
});

describe("who may ask whether a title is used", () => {
  it("someone who cannot write posts, a look-only member, or nobody signed in is refused", async () => {
    const { t, start } = await setup();
    await start("Market update");
    for (const who of ["user_agent", "user_look"]) {
      await expect(t.withIdentity(makeIdentity("org_a", who)).query(api.blog.titleUsed, { title: "Market update" })).rejects.toThrow();
    }
    await expect(t.query(api.blog.titleUsed, { title: "Market update" })).rejects.toThrow();
  });

  it("a title longer than a title can be is never used", async () => {
    const { admin, put } = await setup();
    const long = "a".repeat(TITLE_MAX + 1);
    await put({ title: long, slug: "long" });
    expect(await admin.query(api.blog.titleUsed, { title: long })).toBe(false);
  });
});
