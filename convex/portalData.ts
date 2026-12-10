import { internal } from "./_generated/api";
import { findPublicContactByEmail, validatePublicContact, verifyPublicChallenge, limitPublicSubmission } from "./lib/publicForms";
import { query, internalAction, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { normalizeUsPhone } from "../src/lib/sms-consent";
import { recordSmsConsent } from "./lib/smsConsent";
import { contactNameFields } from "./lib/contactPaging";
import { contactMatchKeys } from "./lib/contactMatchKeys";
import { carryEmailStop } from "./lib/emailOptOut";

/**
 * What the public website's home and about pages show. Anyone can call this, so it holds only what those two pages
 * print: never the mailing address (it can be someone's home), the plan or the domain setup. Nor the words about the
 * agent or the clients' quotes: Settings, Website says only people in the workspace see those (websiteSettings.preview).
 */
export const getWebsiteSettings = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.status === "canceled") return null;

    return {
      name: org.name,
      primaryColor: org.primaryColor ?? "#2563eb",
      agentPhoto: org.agentPhoto ?? null,
      agentLicense: org.agentLicense ?? null,
      agentBrokerage: org.agentBrokerage ?? null,
      heroImageUrl: org.heroImageUrl ?? null,
      heroHeadline: org.heroHeadline ?? null,
      heroSubheadline: org.heroSubheadline ?? null,
      socialLinks: org.socialLinks ?? null,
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

    // Someone already in the contacts is never changed from here, as at an open house (openHouseSignIn.store): anyone
    // can type a client's email. The message goes on their Timeline, with what was typed for the agent to judge.
    const existing = await findPublicContactByEmail(ctx, args.organizationId, args.email);
    if (existing) {
      await ctx.db.insert("communications", {
        organizationId: args.organizationId, contactId: existing._id,
        channel: "note", direction: "inbound", body: `[Website inquiry]: ${[args.message, ...typedByKnown(existing, args)].filter(Boolean).join("\n\n")}`,
        createdAt: Date.now(),
      });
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
    // The texting box only counts when it was ticked and a phone number was given.
    const phone = args.phone?.trim();
    if (args.smsConsent === true && phone) {
      await recordSmsConsent(ctx, { org, contactId, phone, source: "contact_form", pageUrl: args.pageUrl, userAgent: args.userAgent });
    }
    return contactId;
  },
});

/** What a form sent under a known contact's email typed besides the message: told to the agent, saved nowhere else. */
function typedByKnown(contact: Doc<"contacts">, typed: { phone?: string; smsConsent?: boolean }): string[] {
  const phone = typed.phone?.replace(/\s+/g, " ").trim();
  const onFile = [contact.primaryPhone, contact.spousePhone].some((one) => one && phone && normalizeUsPhone(one) === normalizeUsPhone(phone));
  // Repeated only when it is a phone number and nothing else: other words would read as this note's own.
  const digits = phone?.replace(/[^0-9]/g, "").length ?? 0;
  const isPhone = digits >= 7 && digits <= 15 && /^[0-9+().\-/ ]+(?:(?:x|ext\.?) ?[0-9]+)?$/i.test(phone ?? "");
  const about = isPhone
    ? `Phone typed on the form: ${phone}. It is not on this contact and was not added.`
    : "Something that is not a phone number was typed in the phone box.";
  return [
    ...(phone && !onFile ? [about] : []),
    ...(typed.smsConsent === true ? ["The texting box was ticked on the form. This does not count as this contact agreeing to texts."] : []),
  ];
}
