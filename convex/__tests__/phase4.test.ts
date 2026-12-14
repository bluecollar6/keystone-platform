import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import { AGENT_WEBSITES } from "../lib/blogWords";
import {
  createTestConvex,
  createTestOrg,
  makeIdentity,
} from "./helpers.test";

// ─── subdomains.getBySubdomain ─────────────────────────────────────────────

describe("subdomains:getBySubdomain", () => {
  it("returns org data for a known subdomain", async () => {
    const t = createTestConvex();
    await createTestOrg(t, {
      clerkOrgId: "org_sub",
      name: "Sub Realty",
      subdomain: "sub-realty",
    });
    const result = await t.query(api.subdomains.getBySubdomain, {
      subdomain: "sub-realty",
    });
    expect(result).not.toBeNull();
    expect(result!.name).toBe("Sub Realty");
  });

  it("gives a signed-out stranger only the id and name, by subdomain or custom domain", async () => {
    const t = createTestConvex();
    const id = await createTestOrg(t, { clerkOrgId: "org_private", name: "Private Realty", subdomain: "private" });
    await t.run((ctx) =>
      ctx.db.patch(id, {
        tier: "brokerage", status: "past_due", trialEndsAt: 1, stripeCustomerId: "cus_1", physicalAddress: "12 Home Lane",
        customDomain: "private.example", customDomainVerified: true, domainVerificationSource: "cloudflare",
        cloudflareHostnameId: "host_1", resendDomainId: "res_1",
      }),
    );
    const only = { _id: id, name: "Private Realty" };
    expect(await t.query(api.subdomains.getBySubdomain, { subdomain: "private" })).toEqual(only);
    expect(await t.query(api.subdomains.getByCustomDomain, { domain: "private.example" })).toEqual(only);
  });

  it("returns null for an unknown subdomain", async () => {
    const t = createTestConvex();
    const result = await t.query(api.subdomains.getBySubdomain, {
      subdomain: "does-not-exist",
    });
    expect(result).toBeNull();
  });

  it("returns null for a canceled org", async () => {
    const t = createTestConvex();
    await createTestOrg(t, {
      clerkOrgId: "org_canceled",
      subdomain: "canceled-org",
      status: "canceled",
    });
    const result = await t.query(api.subdomains.getBySubdomain, {
      subdomain: "canceled-org",
    });
    expect(result).toBeNull();
  });
});

// ─── portalData.getWebsiteSettings ─────────────────────────────────────────

describe("portalData:getWebsiteSettings", () => {
  it("gives a signed-out stranger only what the home and about pages print", async () => {
    const t = createTestConvex();
    const id = await createTestOrg(t, { clerkOrgId: "org_site", name: "Site Realty", subdomain: "site-realty" });
    await t.run((ctx) =>
      ctx.db.patch(id, {
        agentBio: "My bio", testimonials: [{ name: "Dana", text: "Honest." }], physicalAddress: "12 Home Lane", customDomain: "site.example", stripeCustomerId: "cus_1",
      }),
    );
    const shown = await t.query(api.portalData.getWebsiteSettings, { organizationId: id });
    expect(shown).toMatchObject({ name: "Site Realty" });
    // Every field is listed here on purpose: a new one must be a decision to show it to strangers.
    expect(Object.keys(shown!).sort()).toEqual([
      "agentBrokerage", "agentLicense", "agentPhoto", "heroHeadline", "heroImageUrl", "heroSubheadline",
      "name", "primaryColor", "socialLinks",
    ]);
  });
});

// ─── organizations.saveSubdomain ───────────────────────────────────────────

describe("organizations:saveSubdomain", () => {
  it("updates the org subdomain with valid format", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_s", subdomain: "old-name" });
    const asOrg = t.withIdentity(makeIdentity("org_s"));

    await asOrg.mutation(api.organizations.saveSubdomain, {
      subdomain: "new-name",
    });

    const result = await t.query(api.subdomains.getBySubdomain, {
      subdomain: "new-name",
    });
    expect(result).not.toBeNull();
    expect(await t.query(api.subdomains.getBySubdomain, { subdomain: "old-name" })).toBeNull();
  });

  it("refuses the names the platform keeps for itself", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_r", subdomain: "plain-name" });
    const asOrg = t.withIdentity(makeIdentity("org_r"));
    for (const subdomain of ["app", "admin", "www", "portal"]) {
      await expect(asOrg.mutation(api.organizations.saveSubdomain, { subdomain })).rejects.toThrow("reserved");
    }
  });

  it("rejects invalid subdomain format", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_s2", subdomain: "valid-org" });
    const asOrg = t.withIdentity(makeIdentity("org_s2"));

    await expect(
      asOrg.mutation(api.organizations.saveSubdomain, { subdomain: "a" })
    ).rejects.toThrow("Subdomain must be 2–32 characters.");
  });

  it("prevents taking another org's subdomain", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "alpha-org" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "beta-org" });
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    await expect(
      asOrgB.mutation(api.organizations.saveSubdomain, { subdomain: "alpha-org" })
    ).rejects.toThrow("That subdomain is already taken.");
  });

  it("allows an org to re-set its own subdomain", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_self", subdomain: "my-domain" });
    const asOrg = t.withIdentity(makeIdentity("org_self"));

    // Should not throw — same org re-claiming its own subdomain
    await asOrg.mutation(api.organizations.saveSubdomain, {
      subdomain: "my-domain",
    });
  });
});

// ─── domains.setCustomDomain / verifyCustomDomain ──────────────────────────

describe("domains:setCustomDomain and verifyCustomDomain", () => {
  it("sets a custom domain on the org", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_d", subdomain: "domain-org" });
    const asOrg = t.withIdentity(makeIdentity("org_d"));

    await asOrg.mutation(api.domains.setCustomDomain, {
      domain: "example.com",
    });

    const settings = await asOrg.query(api.domains.getDomainSettings, {});
    expect(settings.customDomain).toBe("example.com");
    expect(settings.customDomainVerified).toBe(false);
  });

  it("rejects invalid domain format", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_d2", subdomain: "domain-org2" });
    const asOrg = t.withIdentity(makeIdentity("org_d2"));

    await expect(
      asOrg.mutation(api.domains.setCustomDomain, { domain: "not a domain" })
    ).rejects.toThrow("does not look like a web address");
  });

  it("prevents taking another org's domain", async () => {
    const t = createTestConvex();
    const orgAId = await createTestOrg(t, {
      clerkOrgId: "org_da",
      subdomain: "domain-a",
    });
    await createTestOrg(t, { clerkOrgId: "org_db", subdomain: "domain-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_da"));
    const asOrgB = t.withIdentity(makeIdentity("org_db"));

    await asOrgA.mutation(api.domains.setCustomDomain, {
      domain: "taken.com",
    });

    await expect(
      asOrgB.mutation(api.domains.setCustomDomain, { domain: "taken.com" })
    ).rejects.toThrow("Another workspace already uses that web address.");
  });

  it("does not let a client self-verify domain ownership", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_dv", subdomain: "verify-org" });
    const asOrg = t.withIdentity(makeIdentity("org_dv"));

    await asOrg.mutation(api.domains.setCustomDomain, {
      domain: "verified.com",
    });
    await expect(asOrg.mutation(api.domains.verifyCustomDomain, { verified: true })).rejects.toThrow("Only a check of the address itself");

    const settings = await asOrg.query(api.domains.getDomainSettings, {});
    expect(settings.customDomainVerified).toBe(false);
  });

  it("throws if verifying with no custom domain set", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_dv2", subdomain: "no-domain" });
    const asOrg = t.withIdentity(makeIdentity("org_dv2"));

    await expect(
      asOrg.mutation(api.domains.verifyCustomDomain, { verified: true })
    ).rejects.toThrow("There is no web address here yet.");
  });
});

// ─── blog CRUD ─────────────────────────────────────────────────────────────

const FIRST_POSTS = { paginationOpts: { numItems: 20, cursor: null } };

describe("blog:create and list", () => {
  it("creates a blog post and lists it", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_blog", subdomain: "blog-org" });
    const asOrg = t.withIdentity(makeIdentity("org_blog"));

    const postId = await asOrg.mutation(api.blog.create, {
      title: "Market Update Q1",
      slug: "market-update-q1",
      content: "<p>Market is strong!</p>",
      isPublished: true,
    });
    expect(postId).toBeDefined();

    const { page: posts } = await asOrg.query(api.blog.list, FIRST_POSTS);
    expect(posts).toHaveLength(1);
    expect(posts[0].title).toBe("Market Update Q1");
    expect(posts[0].isPublished).toBe(true);
    expect(posts[0].publishedAt).toBeDefined();
  });

  it("creates a draft blog post without publishedAt", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_blog2", subdomain: "blog-org2" });
    const asOrg = t.withIdentity(makeIdentity("org_blog2"));

    await asOrg.mutation(api.blog.create, {
      title: "Draft Post",
      slug: "draft-post",
      content: "<p>Coming soon</p>",
      isPublished: false,
    });

    const { page: posts } = await asOrg.query(api.blog.list, FIRST_POSTS);
    expect(posts).toHaveLength(1);
    expect(posts[0].isPublished).toBe(false);
    expect(posts[0].publishedAt).toBeUndefined();
  });

  it("is part of the website: an admin can write a post, someone who can only edit or look cannot", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_blog3", subdomain: "blog-org3" });
    await t.run(async (ctx) => {
      for (const role of ["admin", "agent", "assistant"] as const) {
        await ctx.db.insert("users", { organizationId: orgId, clerkUserId: `user_${role}`, role, name: role, email: `${role}@example.test`, createdAt: 1 });
      }
    });
    const post = { title: "A", slug: "a", content: "x", isPublished: true };
    for (const role of ["agent", "assistant"]) {
      await expect(t.withIdentity(makeIdentity("org_blog3", `user_${role}`)).mutation(api.blog.create, post)).rejects.toThrow();
    }
    const admin = t.withIdentity(makeIdentity("org_blog3", "user_admin"));
    expect((await admin.query(api.blog.list, FIRST_POSTS)).page).toEqual([]);
    await admin.mutation(api.blog.create, post);
    expect((await admin.query(api.blog.list, FIRST_POSTS)).page).toHaveLength(1);
  });
});

/** The public blog readers as they are once agent websites are open (while not, they show nothing: blogClosedUntilWebsite.test.ts). */
function withWebsitesOpen() {
  beforeEach(() => {
    AGENT_WEBSITES.open = true;
  });
  afterEach(() => {
    AGENT_WEBSITES.open = false;
  });
}

describe("blog:getBySlug", () => {
  withWebsitesOpen();

  it("returns the correct published post by slug", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, {
      clerkOrgId: "org_bslug",
      subdomain: "slug-org",
    });
    const asOrg = t.withIdentity(makeIdentity("org_bslug"));

    await asOrg.mutation(api.blog.create, {
      title: "Post One",
      slug: "post-one",
      content: "Content one",
      isPublished: true,
    });
    await asOrg.mutation(api.blog.create, {
      title: "Post Two",
      slug: "post-two",
      content: "Content two",
      isPublished: false,
    });

    const found = await t.query(api.blog.getBySlug, {
      organizationId: orgId,
      slug: "post-one",
    });
    expect(found).not.toBeNull();
    expect(found!.title).toBe("Post One");

    // Draft post should not be returned by getBySlug
    const notFound = await t.query(api.blog.getBySlug, {
      organizationId: orgId,
      slug: "post-two",
    });
    expect(notFound).toBeNull();
  });
});

describe("the public blog, as a stranger reads it", () => {
  withWebsitesOpen();

  async function blogWith(n: number) {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_pub", subdomain: "pub-org" });
    await t.run(async (ctx) => {
      for (let i = 0; i < n; i++) {
        await ctx.db.insert("blogPosts", {
          organizationId: orgId, title: `Post ${i}`, slug: `post-${i}`, content: `<p>Words ${i}</p>${"<b>x</b>".repeat(400)}`,
          featuredImageUrl: "https://x.example/1.jpg", isPublished: i % 2 === 0, publishedAt: i, createdAt: i, updatedAt: i,
        });
      }
    });
    return { t, orgId };
  }

  it("lists only published posts, with only the fields the list prints", async () => {
    const { t, orgId } = await blogWith(3);
    const posts = await t.query(api.blog.listPublished, { organizationId: orgId });
    expect(posts.map((post) => post.title)).toEqual(["Post 2", "Post 0"]);
    expect(Object.keys(posts[0]).sort()).toEqual(["_id", "excerpt", "featuredImageUrl", "publishedAt", "slug", "title"]);
    expect(posts[0].excerpt.startsWith("Words 2xxx")).toBe(true);
    expect(posts[0].excerpt).toHaveLength(200);
    expect(posts[0].excerpt).not.toContain("<");
  });

  it("a post's page gets only what it prints", async () => {
    const { t, orgId } = await blogWith(1);
    const post = await t.query(api.blog.getBySlug, { organizationId: orgId, slug: "post-0" });
    expect(Object.keys(post!).sort()).toEqual(["content", "featuredImageUrl", "publishedAt", "title"]);
  });

  it("finds the published one when a draft has the same address", async () => {
    const { t, orgId } = await blogWith(0);
    await t.run(async (ctx) => {
      for (const [title, isPublished] of [["Draft", false], ["Out", true]] as const) {
        await ctx.db.insert("blogPosts", { organizationId: orgId, title, slug: "same", content: "x", isPublished, createdAt: 1 });
      }
    });
    expect((await t.query(api.blog.getBySlug, { organizationId: orgId, slug: "same" }))?.title).toBe("Out");
  });

  it("lists the newest 50 published posts and no more; the 55 drafts between them take no one's place", async () => {
    const { t, orgId } = await blogWith(110);
    const posts = await t.query(api.blog.listPublished, { organizationId: orgId });
    expect(posts).toHaveLength(50);
    expect(posts.at(-1)?.title).toBe("Post 10");
  });

  it("shows nothing once the workspace is canceled", async () => {
    const { t, orgId } = await blogWith(1);
    await t.run((ctx) => ctx.db.patch(orgId, { status: "canceled" }));
    expect(await t.query(api.blog.listPublished, { organizationId: orgId })).toEqual([]);
    expect(await t.query(api.blog.getBySlug, { organizationId: orgId, slug: "post-0" })).toBeNull();
  });
});

// ─── websiteSettings.updateBranding ────────────────────────────────────────

describe("websiteSettings:updateBranding", () => {
  it("updates branding fields on the org", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_ws", subdomain: "ws-org" });
    const asOrg = t.withIdentity(makeIdentity("org_ws"));

    await asOrg.mutation(api.websiteSettings.updateBranding, {
      primaryColor: "#ff5500",
      agentBio: "Top agent in Naples",
      agentLicense: "FL-12345",
    });

    const settings = await asOrg.query(api.websiteSettings.get, {});
    expect(settings.primaryColor).toBe("#ff5500");
    expect(settings.agentBio).toBe("Top agent in Naples");
    expect(settings.agentLicense).toBe("FL-12345");
  });

  it("does not overwrite unspecified fields", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_ws2", subdomain: "ws-org2" });
    const asOrg = t.withIdentity(makeIdentity("org_ws2"));

    await asOrg.mutation(api.websiteSettings.updateBranding, {
      primaryColor: "#111111",
      agentBio: "My bio",
    });
    await asOrg.mutation(api.websiteSettings.updateBranding, {
      agentBrokerage: "Sunshine Realty",
    });

    const settings = await asOrg.query(api.websiteSettings.get, {});
    expect(settings.primaryColor).toBe("#111111");
    expect(settings.agentBio).toBe("My bio");
    expect(settings.agentBrokerage).toBe("Sunshine Realty");
  });
});

// ─── Multi-tenant isolation ────────────────────────────────────────────────

describe("phase4:multi-tenant isolation", () => {
  it("Org A cannot modify Org B's subdomain", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_ma", subdomain: "iso-org-a" });
    await createTestOrg(t, { clerkOrgId: "org_mb", subdomain: "iso-org-b" });
    const asOrgA = t.withIdentity(makeIdentity("org_ma"));

    // Org A tries to take Org B's subdomain
    await expect(
      asOrgA.mutation(api.organizations.saveSubdomain, { subdomain: "iso-org-b" })
    ).rejects.toThrow("That subdomain is already taken.");
  });

  it("Org A cannot see Org B's blog posts", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_ba", subdomain: "blog-a" });
    await createTestOrg(t, { clerkOrgId: "org_bb", subdomain: "blog-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_ba"));
    const asOrgB = t.withIdentity(makeIdentity("org_bb"));

    await asOrgA.mutation(api.blog.create, {
      title: "Org A Post",
      slug: "org-a-post",
      content: "A content",
      isPublished: true,
    });
    await asOrgB.mutation(api.blog.create, {
      title: "Org B Post",
      slug: "org-b-post",
      content: "B content",
      isPublished: true,
    });

    const { page: aList } = await asOrgA.query(api.blog.list, FIRST_POSTS);
    expect(aList).toHaveLength(1);
    expect(aList[0].title).toBe("Org A Post");

    const { page: bList } = await asOrgB.query(api.blog.list, FIRST_POSTS);
    expect(bList).toHaveLength(1);
    expect(bList[0].title).toBe("Org B Post");
  });

  it("Org A cannot set a custom domain already used by Org B", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_ca", subdomain: "cdom-a" });
    await createTestOrg(t, { clerkOrgId: "org_cb", subdomain: "cdom-b" });

    const asOrgA = t.withIdentity(makeIdentity("org_ca"));
    const asOrgB = t.withIdentity(makeIdentity("org_cb"));

    await asOrgA.mutation(api.domains.setCustomDomain, {
      domain: "exclusive.com",
    });

    await expect(
      asOrgB.mutation(api.domains.setCustomDomain, { domain: "exclusive.com" })
    ).rejects.toThrow("Another workspace already uses that web address.");
  });
});
