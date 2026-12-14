import { afterEach, describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { AGENT_WEBSITES } from "../lib/blogWords";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

/**
 * Posts marked ready can be read by the public only once agent websites are open. Until then the public readers answer
 * as for a workspace with no posts, so nothing tells a stranger that a post exists.
 */

afterEach(() => {
  AGENT_WEBSITES.open = false;
});

async function setup() {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "a" });
  const empty = await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "b", ownerId: "user_b" });
  const owner = t.withIdentity(makeIdentity("org_a"));
  await owner.mutation(api.blog.create, { title: "Market update", content: "<p>Hello</p>", isPublished: true });
  const read = (organizationId = org, slug = "market-update") => t.query(api.blog.getBySlug, { organizationId, slug });
  const listed = (organizationId = org) => t.query(api.blog.listPublished, { organizationId });
  return { org, empty, read, listed };
}

describe("the public blog while agent websites are not open", () => {
  it("is off in the product today", () => {
    expect(AGENT_WEBSITES.open).toBe(false);
  });

  it("a ready post cannot be read or listed, and the answer is the same as for a workspace with no posts", async () => {
    const { empty, read, listed } = await setup();
    expect(await read()).toBeNull();
    expect(await listed()).toEqual([]);
    expect(await read()).toEqual(await read(empty));
    expect(await listed()).toEqual(await listed(empty));
  });

  it("once they are open, the same post can be read and is listed", async () => {
    const { read, listed } = await setup();
    AGENT_WEBSITES.open = true;
    expect(await read()).toMatchObject({ title: "Market update" });
    expect((await listed()).map((post) => post.slug)).toEqual(["market-update"]);
  });
});
