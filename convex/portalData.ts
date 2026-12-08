import { internal } from "./_generated/api";
import { findPublicContactByEmail, validatePublicContact, verifyPublicChallenge, limitPublicSubmission } from "./lib/publicForms";
import { query, internalAction, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { recordSmsConsent } from "./lib/smsConsent";
import { contactNameFields } from "./lib/contactPaging";
import { contactMatchKeys } from "./lib/contactMatchKeys";
import { carryEmailStop } from "./lib/emailOptOut";

/**
 * Get public website settings for an org (used by portal pages).
 * No auth required — this is public-facing data.
 */
export const getWebsiteSettings = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.status === "canceled") return null;

    return {
      _id: org._id,
      name: org.name,
      subdomain: org.subdomain,
      customDomain: org.customDomain ?? null,
      logoUrl: org.logoUrl ?? null,
      primaryColor: org.primaryColor ?? "#2563eb",
      secondaryColor: org.secondaryColor ?? "#1e40af",
      agentPhoto: org.agentPhoto ?? null,
      agentBio: org.agentBio ?? null,
      agentLicense: org.agentLicense ?? null,
      agentBrokerage: org.agentBrokerage ?? null,
      heroImageUrl: org.heroImageUrl ?? null,
      heroHeadline: org.heroHeadline ?? null,
      heroSubheadline: org.heroSubheadline ?? null,
      testimonials: org.testimonials ?? [],
      blogEnabled: org.blogEnabled ?? false,
      socialLinks: org.socialLinks ?? null,
      physicalAddress: org.physicalAddress ?? null,
    };
  },
});

/** The workspace a public contact form names, if it is one that takes messages (not canceled); else null. */
export const publicOrganization = internalQuery({
  args: { organizationId: v.string() },
  returns: v.union(v.id("organizations"), v.null()),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("organizations", args.organizationId);
    const org = id ? await ctx.db.get(id) : null;
    return org && org.status !== "canceled" ? org._id : null;
  },
});

/**
 * Create a contact from the public portal contact form. Internal: the public way in is the HTTP route
 * POST /public/contact (http.ts), which applies the per-IP limit first (CLAUDE.md rule 5), so it cannot be
 * called around that limit.
 */
export const submitContactForm = internalAction({
  args: { ...{
    organizationId: v.id("organizations"),
    name: v.string(),
    email: v.string(),
    phone: v.optional(v.string()),
    message: v.optional(v.string()),
    honeypot: v.optional(v.string()),
    smsConsent: v.optional(v.boolean()),
    pageUrl: v.optional(v.string()),
    userAgent: v.optional(v.string()),
  }, challengeToken: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ success: boolean }> => {
    if (args.honeypot) return { success: true };
    validatePublicContact(args);
    await verifyPublicChallenge(args.challengeToken, "contact");
    const { challengeToken: _challengeToken, ...submission } = args;
    await ctx.runMutation(internal.portalData.storeContactForm, submission);
    return { success: true };
  },
});

export const storeContactForm = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    name: v.string(),
    email: v.string(),
    phone: v.optional(v.string()),
    message: v.optional(v.string()),
    honeypot: v.optional(v.string()),
    smsConsent: v.optional(v.boolean()),
    pageUrl: v.optional(v.string()),
    userAgent: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.honeypot) { return null; }

    validatePublicContact(args);
    await limitPublicSubmission(ctx, args.organizationId, args.email);

    // Validate the org exists
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.status === "canceled") {
      throw new Error("Organization not found");
    }

    // The texting box only counts when it was ticked and a phone number was given.
    const grantConsent = async (contactId: Id<"contacts">) => {
      if (args.smsConsent !== true || !args.phone?.trim()) return;
      await recordSmsConsent(ctx, {
        org, contactId, phone: args.phone.trim(), source: "contact_form",
        pageUrl: args.pageUrl, userAgent: args.userAgent,
      });
    };

    // Check for existing contact with this email
    const existing = await findPublicContactByEmail(ctx, args.organizationId, args.email);

    if (existing) {
      await ctx.db.insert("communications", {
        organizationId: args.organizationId, contactId: existing._id,
        channel: "note", direction: "inbound", body: `[Website inquiry]: ${args.message ?? ""}`, createdAt: Date.now(),
      });
      await grantConsent(existing._id);
      return existing._id;
    }

    // Create new contact
    const contactId = await ctx.db.insert("contacts", {
      organizationId: args.organizationId,
      primaryName: args.name.trim(),
      ...contactNameFields(args.name),
      ...contactMatchKeys({ primaryName: args.name, primaryPhone: args.phone }),
      primaryEmail: args.email.trim().toLowerCase(),
      primaryPhone: args.phone,
      source: "website",
      notes: args.message
        ? `[Website inquiry]: ${args.message}`
        : undefined,
      createdAt: Date.now(),
    });
    // An address that already asked to stop stays stopped on the new contact.
    await carryEmailStop(ctx, contactId, null);
    await grantConsent(contactId);
    return contactId;
  },
});
