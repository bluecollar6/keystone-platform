import { afterEach, describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { AGENT_WEBSITES } from "../lib/blogWords";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * Walk 22, Set 3. (a) A post never marked ready has an address that follows its title until someone types one, and an
 * emptied address box remakes it from the title, through the same "taken" check as any address. A post that is ready,
 * or has ever been, never has its address changed by either. (d) Whether another post already has a title.
 */

afterEach(() => {
  AGENT_WEBSITES.open = false;
});

async function setup() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  await t.run((ctx) =>
    ctx.db.insert("users", { organizationId: org, clerkUserId: "user_admin", role: "admin", name: "A", email: "a@example.test", createdAt: 1 }),
  );
  const admin = t.withIdentity(makeIdentity("org_a", "user_admin"));
  const start = (title: string, slug?: string) =>
    admin.mutation(api.blog.create, { title, content: "<p>Hello</p>", isPublished: false, ...(slug ? { slug } : {}) });
  const post = async (id: Id<"blogPosts">) => (await admin.query(api.blog.get, { id }))!;
  /** Save as the form does: the box as it is shown, unless `slug` says what is in it now. */
  const save = async (id: Id<"blogPosts">, title: string, slug?: string) => {
    const now = await post(id);
    return await admin.mutation(api.blog.update, { id, title, content: now.content, slug: slug ?? now.slug, savedAt: now.savedAt });
  };
  const ready = async (id: Id<"blogPosts">) => admin.mutation(api.blog.publish, { id, savedAt: (await post(id)).savedAt });
  const draft = (id: Id<"blogPosts">) => admin.mutation(api.blog.unpublish, { id });
  const row = async (id: Id<"blogPosts">) => (await t.run((ctx) => ctx.db.get(id))) as Doc<"blogPosts">;
  return { t, org, admin, start, post, save, ready, draft, row };
}

describe("a post never marked ready", () => {
  it("its address follows the title while nobody has typed one", async () => {
    const { start, save, row } = await setup();
    const id = await start("Market update");
    expect((await row(id)).slug).toBe("market-update");
    expect(await save(id, "Spring market")).toMatchObject({ slug: "spring-market" });
    expect((await row(id)).slug).toBe("spring-market");
    await save(id, "Spring market, part two");
    expect((await row(id)).slug).toBe("spring-market-part-two");
  });

  it("one numbered because its title was taken follows too", async () => {
    const { start, save, row } = await setup();
    await start("Market update");
    const second = await start("Market update");
    expect((await row(second)).slug).toBe("market-update-2");
    await save(second, "Summer prices");
    expect((await row(second)).slug).toBe("summer-prices");
  });

  it("one whose address was typed keeps it when the title changes", async () => {
    const { start, save, row } = await setup();
    const typedAtStart = await start("Market update", "my-own");
    await save(typedAtStart, "Spring market");
    expect((await row(typedAtStart)).slug).toBe("my-own");
    const typedLater = await start("Rates");
    await save(typedLater, "Rates", "rates-now");
    await save(typedLater, "Rates in June");
    expect((await row(typedLater)).slug).toBe("rates-now");
  });

  it("an emptied address box remakes it from the title", async () => {
    const { start, save, row } = await setup();
    const id = await start("Market update", "my-own");
    expect(await save(id, "Market update", "")).toMatchObject({ slug: "market-update" });
    expect((await row(id)).slug).toBe("market-update");
    await save(id, "Spring market", "   ");
    expect((await row(id)).slug).toBe("spring-market");
  });

  it("a title that would give its own address again keeps it, not a numbered one", async () => {
    const { start, save, row } = await setup();
    const id = await start("Spring market");
    await save(id, "Spring market!");
    expect((await row(id)).slug).toBe("spring-market");
    await save(id, "Spring market!", "");
    expect((await row(id)).slug).toBe("spring-market");
  });

  it("goes through the taken check: two given the same new title, one after the other, get different addresses", async () => {
    const { start, save, row } = await setup();
    const one = await start("Market update");
    const two = await start("Rates");
    const three = await start("Open houses", "my-own");
    await save(one, "Spring market");
    await save(two, "Spring market");
    await save(three, "Spring market", "");
    expect([(await row(one)).slug, (await row(two)).slug, (await row(three)).slug]).toEqual(["spring-market", "spring-market-2", "spring-market-3"]);
  });

  it("a save that keeps the title keeps the address", async () => {
    const { start, save, row } = await setup();
    const id = await start("Market update");
    await save(id, "Market update");
    expect((await row(id)).slug).toBe("market-update");
  });
});

describe("a post that is ready, or has ever been", () => {
  it("ready: a new title or an emptied box never changes its address", async () => {
    const { start, save, ready, row } = await setup();
    const id = await start("Market update");
    await ready(id);
    await save(id, "Spring market");
    expect((await row(id)).slug).toBe("market-update");
    await save(id, "Spring market", "");
    expect((await row(id)).slug).toBe("market-update");
  });

  it("back to draft after being ready (websites not open): a new title or an emptied box never changes its address", async () => {
    const { start, save, ready, draft, row } = await setup();
    const id = await start("Market update");
    await ready(id);
    await draft(id);
    await save(id, "Spring market");
    expect((await row(id)).slug).toBe("market-update");
    await save(id, "Spring market", "");
    expect((await row(id)).slug).toBe("market-update");
  });

  it("with websites open, one that has been on its website: the same", async () => {
    const { start, save, ready, draft, row } = await setup();
    const id = await start("Market update");
    AGENT_WEBSITES.open = true;
    await ready(id);
    await draft(id);
    await save(id, "Spring market");
    await save(id, "Spring market", "");
    expect((await row(id)).slug).toBe("market-update");
  });
});

describe("whether another post already has the title", () => {
  it("says so for another post's title as it is saved, never for the post's own, nor another workspace's", async () => {
    const { t, admin, start } = await setup();
    const id = await start("Market update");
    expect(await admin.query(api.blog.titleUsed, { title: "Market update" })).toBe(true);
    expect(await admin.query(api.blog.titleUsed, { title: "  Market   update " })).toBe(true);
    expect(await admin.query(api.blog.titleUsed, { title: "Market update", except: id })).toBe(false);
    expect(await admin.query(api.blog.titleUsed, { title: "Rates" })).toBe(false);
    expect(await admin.query(api.blog.titleUsed, { title: "" })).toBe(false);
    // Another workspace's post with the same title is not counted.
    const other = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
    await t.run((ctx) => ctx.db.insert("blogPosts", { organizationId: other, title: "Rates", slug: "rates", content: "<p>x</p>", isPublished: false, createdAt: 1 }));
    expect(await admin.query(api.blog.titleUsed, { title: "Rates" })).toBe(false);
  });

  it("counts a second post with the title even when the post asking has it too", async () => {
    const { admin, start } = await setup();
    const one = await start("Market update");
    await start("Market update");
    expect(await admin.query(api.blog.titleUsed, { title: "Market update", except: one })).toBe(true);
  });
});
