import { afterEach, expect, it } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { AGENT_WEBSITES } from "../lib/blogWords";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * Set 3 second review (nit): marking a post ready ends the app's hold on its address, so the mark cannot make it follow
 * the title later, whatever becomes of the never-ready rule.
 */

afterEach(() => {
  AGENT_WEBSITES.open = false;
});

it.each([false, true])("marked ready (websites open: %s), an address the app made is no longer marked as the app's", async (open) => {
  AGENT_WEBSITES.open = open;
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" }).then((org) =>
    t.run((ctx) =>
      ctx.db.insert("users", { organizationId: org, clerkUserId: "user_admin", role: "admin", name: "A", email: "a@example.test", createdAt: 1 }),
    ),
  );
  const admin = t.withIdentity(makeIdentity("org_a", "user_admin"));
  const id = await admin.mutation(api.blog.create, { title: "Market update", content: "<p>Hello</p>", isPublished: false });
  const row = async (one: Id<"blogPosts">) => (await t.run((ctx) => ctx.db.get(one))) as Doc<"blogPosts">;
  expect((await row(id)).slugMade).toBe(true);
  const { savedAt } = (await admin.query(api.blog.get, { id }))!;
  await admin.mutation(api.blog.publish, { id, savedAt });
  expect(await row(id)).toMatchObject({ slug: "market-update", isPublished: true });
  expect((await row(id)).slugMade).toBeUndefined();
  expect((await admin.query(api.blog.get, { id }))!.slugMade).toBe(false);
  // Back to draft and given a new title: the address stays.
  await admin.mutation(api.blog.unpublish, { id });
  const now = (await admin.query(api.blog.get, { id }))!;
  await admin.mutation(api.blog.update, { id, title: "Spring market", content: now.content, slug: now.slug, savedAt: now.savedAt });
  expect((await row(id)).slug).toBe("market-update");
});
