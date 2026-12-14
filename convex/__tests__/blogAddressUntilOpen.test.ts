import { ConvexError } from "convex/values";
import { afterEach, describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { AGENT_WEBSITES, SLUG_FIXED, SLUG_TAKEN } from "../lib/blogWords";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * Walk 21, Set B (B5). A post's address is kept once people could have linked to it: once agent websites are open and
 * the post has been on one. Before websites open, nobody can have, so a post marked ready keeps its address only while
 * it is ready, and Back to draft lets it change again.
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
  const id = await admin.mutation(api.blog.create, { title: "Market update", content: "<p>Hello</p>", isPublished: false });
  const post = async () => (await admin.query(api.blog.get, { id }))!;
  const save = async (slug: string) => {
    const { title, content, savedAt } = await post();
    return await admin.mutation(api.blog.update, { id, title, content, slug, savedAt });
  };
  const ready = async () => admin.mutation(api.blog.publish, { id, savedAt: (await post()).savedAt });
  const draft = () => admin.mutation(api.blog.unpublish, { id });
  const row = async () => (await t.run((ctx) => ctx.db.get(id))) as Doc<"blogPosts">;
  const sharing = (slug: string) =>
    t.run((ctx) =>
      ctx.db.insert("blogPosts", { organizationId: org, title: "Old", slug, content: "<p>x</p>", isPublished: false, createdAt: 1 }),
    ) as Promise<Id<"blogPosts">>;
  return { admin, id, post, save, ready, draft, row, sharing };
}

async function told(work: Promise<unknown>): Promise<unknown> {
  const error = await work.then(() => null, (cause: unknown) => cause);
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<string>).data;
}

describe("while agent websites are not open", () => {
  it("a ready post keeps its address while it is ready; back to draft, it can be changed again, and goes ready again", async () => {
    const { post, save, ready, draft, row } = await setup();
    await ready();
    expect((await post()).slugFixed).toBe(true);
    expect(await told(save("spring-prices"))).toBe(SLUG_FIXED);

    await draft();
    expect((await post()).slugFixed).toBe(false);
    expect(await save("spring-prices")).toMatchObject({ slug: "spring-prices" });
    await ready();
    expect(await row()).toMatchObject({ slug: "spring-prices", isPublished: true });
  });

  it("going ready again, an address another post shares is refused, as a first time is", async () => {
    const { ready, draft, sharing } = await setup();
    await ready();
    await draft();
    await sharing("market-update");
    expect(await told(ready())).toBe(SLUG_TAKEN);
  });
});

describe("once agent websites are open", () => {
  it("a post that has been up keeps its address for good, even back as a draft", async () => {
    AGENT_WEBSITES.open = true;
    const { post, save, ready, draft } = await setup();
    await ready();
    await draft();
    expect((await post()).slugFixed).toBe(true);
    expect(await told(save("spring-prices"))).toBe(SLUG_FIXED);
  });

  it("a post marked ready before they opened keeps its address from the moment they open", async () => {
    const { post, ready, draft, save } = await setup();
    await ready();
    await draft();
    expect((await post()).slugFixed).toBe(false);
    AGENT_WEBSITES.open = true;
    expect((await post()).slugFixed).toBe(true);
    expect(await told(save("spring-prices"))).toBe(SLUG_FIXED);
  });

  it("one that has been up goes back up with the address it had, whatever shares it (as before)", async () => {
    AGENT_WEBSITES.open = true;
    const { ready, draft, sharing, row } = await setup();
    await ready();
    await draft();
    await sharing("market-update");
    await ready();
    expect(await row()).toMatchObject({ slug: "market-update", isPublished: true });
  });
});
