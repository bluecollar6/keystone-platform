import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  makeIdentity,
} from "./helpers.test";

// ─── subdomains.checkAvailability ──────────────────────────────────────────

describe("subdomains:checkAvailability", () => {
  it("rejects reserved names", async () => {
    const t = createTestConvex();
    const result = await t.query(api.subdomains.checkAvailability, {
      subdomain: "admin",
    });
    expect(result.available).toBe(false);
    expect(result.reason).toMatch(/reserved/i);
  });

  it("rejects reserved names case-insensitively", async () => {
    const t = createTestConvex();
    const result = await t.query(api.subdomains.checkAvailability, {
      subdomain: "WWW",
    });
    expect(result.available).toBe(false);
    expect(result.reason).toMatch(/reserved/i);
  });

  it("rejects invalid format (too short)", async () => {
    const t = createTestConvex();
    const result = await t.query(api.subdomains.checkAvailability, {
      subdomain: "ab",
    });
    expect(result.available).toBe(false);
    expect(result.reason).toMatch(/3-63 characters/i);
  });

  it("marks a valid, untaken name as available", async () => {
    const t = createTestConvex();
    const result = await t.query(api.subdomains.checkAvailability, {
      subdomain: "great-agent",
    });
    expect(result.available).toBe(true);
    expect(result.reason).toBeUndefined();
  });

  it("marks an already-taken name as unavailable", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { subdomain: "taken-name", clerkOrgId: "org_x" });
    const result = await t.query(api.subdomains.checkAvailability, {
      subdomain: "taken-name",
    });
    expect(result.available).toBe(false);
    expect(result.reason).toMatch(/already taken/i);
  });
});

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
    expect(result!.subdomain).toBe("sub-realty");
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

// ─── subdomains.setSubdomain ───────────────────────────────────────────────

describe("subdomains:setSubdomain", () => {
  it("updates the org subdomain with valid format", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_s", subdomain: "old-name" });
    const asOrg = t.withIdentity(makeIdentity("org_s"));

    await asOrg.mutation(api.subdomains.setSubdomain, {
      subdomain: "new-name",
    });

    const result = await t.query(api.subdomains.getBySubdomain, {
      subdomain: "new-name",
    });
    expect(result).not.toBeNull();
    expect(result!.subdomain).toBe("new-name");
  });

  it("rejects invalid subdomain format", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_s2", subdomain: "valid-org" });
    const asOrg = t.withIdentity(makeIdentity("org_s2"));

    await expect(
      asOrg.mutation(api.subdomains.setSubdomain, { subdomain: "a" })
    ).rejects.toThrow("Invalid subdomain format");
  });

  it("prevents taking another org's subdomain", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_a", subdomain: "alpha-org" });
    await createTestOrg(t, { clerkOrgId: "org_b", subdomain: "beta-org" });
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    await expect(
      asOrgB.mutation(api.subdomains.setSubdomain, { subdomain: "alpha-org" })
    ).rejects.toThrow("Subdomain already taken");
  });

  it("allows an org to re-set its own subdomain", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_self", subdomain: "my-domain" });
    const asOrg = t.withIdentity(makeIdentity("org_self"));

    // Should not throw — same org re-claiming its own subdomain
    await asOrg.mutation(api.subdomains.setSubdomain, {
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
    ).rejects.toThrow("Invalid domain format");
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
    ).rejects.toThrow("Domain already in use");
  });

  it("does not let a client self-verify domain ownership", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_dv", subdomain: "verify-org" });
    const asOrg = t.withIdentity(makeIdentity("org_dv"));

    await asOrg.mutation(api.domains.setCustomDomain, {
      domain: "verified.com",
    });
    await expect(asOrg.mutation(api.domains.verifyCustomDomain, { verified: true })).rejects.toThrow("verified by the provider");

    const settings = await asOrg.query(api.domains.getDomainSettings, {});
    expect(settings.customDomainVerified).toBe(false);
  });

  it("throws if verifying with no custom domain set", async () => {
    const t = createTestConvex();
    await createTestOrg(t, { clerkOrgId: "org_dv2", subdomain: "no-domain" });
    const asOrg = t.withIdentity(makeIdentity("org_dv2"));

    await expect(
      asOrg.mutation(api.domains.verifyCustomDomain, { verified: true })
    ).rejects.toThrow("No custom domain configured");
  });
});

// ─── blog CRUD ─────────────────────────────────────────────────────────────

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

    const posts = await asOrg.query(api.blog.list, {});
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

    const posts = await asOrg.query(api.blog.list, {});
    expect(posts).toHaveLength(1);
    expect(posts[0].isPublished).toBe(false);
    expect(posts[0].publishedAt).toBeUndefined();
  });
});

describe("blog:getBySlug", () => {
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
      asOrgA.mutation(api.subdomains.setSubdomain, { subdomain: "iso-org-b" })
    ).rejects.toThrow("Subdomain already taken");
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

    const aList = await asOrgA.query(api.blog.list, {});
    expect(aList).toHaveLength(1);
    expect(aList[0].title).toBe("Org A Post");

    const bList = await asOrgB.query(api.blog.list, {});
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
    ).rejects.toThrow("Domain already in use");
  });
});
