import {
  query,
  mutation,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

const fieldValidator = v.union(
  v.literal("primaryEmail"),
  v.literal("spouseEmail"),
  v.literal("primaryPhone"),
  v.literal("spousePhone")
);

const statusValidator = v.union(
  v.literal("valid"),
  v.literal("invalid"),
  v.literal("catch_all"),
  v.literal("unknown"),
  v.literal("spamtrap"),
  v.literal("pending")
);

const lineTypeValidator = v.optional(
  v.union(
    v.literal("mobile"),
    v.literal("landline"),
    v.literal("voip"),
    v.literal("unknown")
  )
);

/**
 * Store a verification result (called from actions).
 */
export const storeResult = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    field: fieldValidator,
    value: v.string(),
    provider: v.union(
      v.literal("zerobounce"),
      v.literal("numverify"),
      v.literal("mock")
    ),
    status: statusValidator,
    lineType: lineTypeValidator,
    carrier: v.optional(v.string()),
    rawResponse: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.deletedAt || contact.organizationId !== args.organizationId) {
      throw new Error("Contact not found");
    }
    // Check for existing result and update instead of duplicating
    const existing = await ctx.db
      .query("verificationResults")
      .withIndex("by_contactId_field", (q) =>
        q.eq("contactId", args.contactId).eq("field", args.field)
      )
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        value: args.value,
        provider: args.provider,
        status: args.status,
        lineType: args.lineType,
        carrier: args.carrier,
        rawResponse: args.rawResponse,
        verifiedAt: Date.now(),
      });
      return existing._id;
    }

    return await ctx.db.insert("verificationResults", {
      organizationId: args.organizationId,
      contactId: args.contactId,
      field: args.field,
      value: args.value,
      provider: args.provider,
      status: args.status,
      lineType: args.lineType,
      carrier: args.carrier,
      rawResponse: args.rawResponse,
      verifiedAt: Date.now(),
    });
  },
});

/**
 * Get all verification results for a contact.
 */
export const getForContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id) {
      return [];
    }

    return await ctx.db
      .query("verificationResults")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .collect();
  },
});

/**
 * Internal query to get contacts needing re-verification (>90 days old).
 */
export const getStaleVerifications = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, args) => {
    const ninetyDaysAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;

    const results = await ctx.db
      .query("verificationResults")
      .collect();

    return results
      .filter((r) => r.verifiedAt < ninetyDaysAgo)
      .slice(0, args.limit);
  },
});

/**
 * Internal query to get a contact by ID (for actions).
 */
export const getContactInternal = internalQuery({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.contactId);
  },
});

/**
 * Trigger verification for a single contact field (called from UI).
 */
export const requestVerification = mutation({
  args: {
    contactId: v.id("contacts"),
    field: fieldValidator,
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }

    // Get the value to verify
    const value = contact[args.field] as string | undefined;
    if (!value) {
      throw new Error(`Contact has no value for ${args.field}`);
    }

    // Create a pending record
    const existing = await ctx.db
      .query("verificationResults")
      .withIndex("by_contactId_field", (q) =>
        q.eq("contactId", args.contactId).eq("field", args.field)
      )
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        status: "pending",
        verifiedAt: Date.now(),
      });
    } else {
      await ctx.db.insert("verificationResults", {
        organizationId: org._id,
        contactId: args.contactId,
        field: args.field,
        value,
        provider: "mock",
        status: "pending",
        verifiedAt: Date.now(),
      });
    }

    // The action will be triggered by the caller (useMutation then useAction)
    return { value, field: args.field };
  },
});
