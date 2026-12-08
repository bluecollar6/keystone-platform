/// <reference types="vite/client" />
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import { vi } from "vitest";
import { convexTest } from "convex-test";
import schema from "../schema";
import { type Id } from "../_generated/dataModel";
import { contactMatchKeys } from "../lib/contactMatchKeys";

// Eagerly import all Convex modules so convex-test can resolve them.
// import.meta.glob is a Vite/Vitest feature that returns lazy module loaders.
// Must include _generated/ for convex-test to resolve module paths.
const modules = import.meta.glob("../**/*.*s");

/**
 * Create a fresh Convex test instance with our schema.
 */
export function createTestConvex() {
  const t = convexTest(schema, modules);
  rateLimiterTest.register(t);
  return t;
}

/**
 * Insert a test organization and return its ID.
 */
export async function createTestOrg(
  t: ReturnType<typeof convexTest>,
  overrides: Partial<{
    clerkOrgId: string;
    name: string;
    ownerId: string;
    subdomain: string;
    tier: "solo" | "team" | "brokerage";
    status: "trialing" | "active" | "past_due" | "canceled";
    /** The mailing address marketing emails carry; null for a workspace that has not filled it in. */
    physicalAddress: string | null;
  }> = {}
): Promise<Id<"organizations">> {
  const orgId = await t.run(async (ctx) => {
    return await ctx.db.insert("organizations", {
      clerkOrgId: overrides.clerkOrgId ?? "org_test_default",
      name: overrides.name ?? "Test Org",
      ownerId: overrides.ownerId ?? "user_test_default",
      subdomain: overrides.subdomain ?? "test-org",
      tier: overrides.tier ?? "solo",
      status: overrides.status ?? "active",
      physicalAddress: overrides.physicalAddress === null ? undefined : (overrides.physicalAddress ?? TEST_MAILING_ADDRESS),
      createdAt: Date.now(),
    });
  });
  return orgId;
}

/**
 * Insert a test contact in a given org.
 */
export async function createTestContact(
  t: ReturnType<typeof convexTest>,
  orgId: Id<"organizations">,
  overrides: Partial<{
    primaryName: string;
    primaryEmail: string;
    primaryPhone: string;
    source: "website" | "openHouse" | "referral" | "socialMedia" | "manual" | "other";
    tags: string[];
    deletedAt: number;
  }> = {}
): Promise<Id<"contacts">> {
  const contactId = await t.run(async (ctx) => {
    const primaryName = overrides.primaryName ?? "Test Contact";
    return await ctx.db.insert("contacts", {
      organizationId: orgId,
      primaryName,
      // As every real write site stores them, so a test contact is found by phone like a real one.
      ...contactMatchKeys({ primaryName, primaryPhone: overrides.primaryPhone }),
      primaryEmail: overrides.primaryEmail ?? "test@example.com",
      primaryPhone: overrides.primaryPhone,
      source: overrides.source ?? "manual",
      tags: overrides.tags,
      deletedAt: overrides.deletedAt,
      createdAt: Date.now(),
    });
  });
  return contactId;
}

/**
 * Build an auth identity object for use with `t.withIdentity(...)`.
 * The identity must include orgId to pass getAuthenticatedOrg.
 */
export function makeIdentity(clerkOrgId: string, userId?: string) {
  return {
    subject: userId ?? "user_test_default",
    issuer: "https://clerk.test",
    orgId: clerkOrgId,
    orgRole: "org:admin",
    email: "test@example.com",
    name: "Test User",
  };
}

/** The mailing address test workspaces have unless a test says otherwise. */
export const TEST_MAILING_ADDRESS = "100 Test Way, Fort Myers, FL 33901";
/** A test-only unsubscribe link secret: base64 of 32 bytes. */
export const TEST_LINK_SECRET = btoa("unsubscribe-link-test-secret-32b");
export const TEST_SITE_URL = "https://test-deployment.convex.site";

/** What a deployment ready to send marketing email has: the link secret and its own site URL. */
export function stubMarketingEnv() {
  vi.stubEnv("UNSUBSCRIBE_LINK_SECRET", TEST_LINK_SECRET);
  vi.stubEnv("CONVEX_SITE_URL", TEST_SITE_URL);
}

/** The agent's own part of a marketing email (the first cell, before the footer), or null if it is not wrapped. */
export function emailBody(html: string): string | null {
  // The body's own table, directly followed by the footer's table.
  const match = /^<table role="presentation"[^>]*data-part="body"><tr><td(?: style="padding-bottom:\d+px")?><div style="overflow:hidden">([\s\S]*?)<\/div><\/td><\/tr><\/table><table [^>]*data-part="footer">/.exec(html);
  return match ? match[1] : null;
}
