import { internal } from "./_generated/api";
import { findPublicContactByEmail, validatePublicContact, verifyPublicChallenge, limitPublicSubmission } from "./lib/publicForms";
import { query, internalAction, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { recordSmsConsent } from "./lib/smsConsent";
import { contactNameFields } from "./lib/contactPaging";
import { contactMatchKeys } from "./lib/contactMatchKeys";
import { tagsAsChanged } from "./lib/tagChanges";
import { OPEN_HOUSE_TAG } from "./lib/tagText";
import { OPEN_HOUSE_EMAIL_WORDING, recordEmailAgreement } from "./lib/emailConsent";
import { carryEmailStop } from "./lib/emailOptOut";
import { dueAt, joinProblem } from "./lib/campaignEligibility";

/**
 * Register a visitor at an open house. Internal: the public way in is the HTTP route POST /public/open-house
 * (http.ts), which resolves the workspace and the code from the open-house link and applies the per-IP limit
 * first (CLAUDE.md rule 5), so it cannot be called around that limit.
 */
export const register = internalAction({
  args: { ...{
    organizationId: v.id("organizations"),
    qrCodeId: v.optional(v.id("qrCodes")),
    name: v.string(),
    email: v.string(),
    phone: v.string(),
    buyingTimeline: v.optional(v.string()),
    marketingConsent: v.optional(v.boolean()),
    smsConsent: v.optional(v.boolean()),
    pageUrl: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    preApproved: v.optional(v.boolean()),
    propertyAddress: v.optional(v.string()),
    honeypot: v.optional(v.string()), // Hidden field — if filled, it's a bot
  }, challengeToken: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ success: boolean }> => {
    if (args.honeypot) return { success: true };
    validatePublicContact(args);
    if (!args.phone.trim() || (args.buyingTimeline?.length ?? 0) > 500 || (args.propertyAddress?.length ?? 0) > 500) throw new Error("Invalid registration details");
    if (!args.qrCodeId) throw new Error("Invalid open house link");
    await verifyPublicChallenge(args.challengeToken, "open-house");
    const { challengeToken: _challengeToken, ...submission } = args;
    await ctx.runMutation(internal.openHouse.storeRegistration, submission);
    return { success: true };
  },
});

export const storeRegistration = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    qrCodeId: v.optional(v.id("qrCodes")),
    name: v.string(),
    email: v.string(),
    phone: v.string(),
    buyingTimeline: v.optional(v.string()),
    marketingConsent: v.optional(v.boolean()),
    smsConsent: v.optional(v.boolean()),
    pageUrl: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    preApproved: v.optional(v.boolean()),
    propertyAddress: v.optional(v.string()),
    honeypot: v.optional(v.string()), // Hidden field — if filled, it's a bot
  },
  handler: async (ctx, args) => {
    // Honeypot check
    if (args.honeypot) {
      // Silently ignore bot submissions
      return { success: true };
    }

    validatePublicContact(args);
    if (!args.phone.trim() || (args.buyingTimeline?.length ?? 0) > 500 || (args.propertyAddress?.length ?? 0) > 500) throw new Error("Invalid registration details");
    await limitPublicSubmission(ctx, args.organizationId, args.email);

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(args.email)) {
      throw new Error("Invalid email format");
    }

    // Sanitize inputs (basic XSS prevention)
    const sanitize = (s: string) =>
      s.replace(/[<>]/g, "").trim().slice(0, 500);

    const name = sanitize(args.name);
    const email = args.email.toLowerCase().trim();
    const phone = args.phone.replace(/[^\d+\-() ]/g, "").trim();

    // Verify org exists
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.status === "canceled") {
      throw new Error("Organization not found");
    }

    if (args.qrCodeId) {
      const qr = await ctx.db.get(args.qrCodeId);
      if (!qr || qr.organizationId !== org._id || qr.type !== "openHouse") throw new Error("Invalid open house link");
    }
    let contact = await findPublicContactByEmail(ctx, args.organizationId, email);

    const openHouseTag = OPEN_HOUSE_TAG;
    const _source = args.propertyAddress
      ? `Open House: ${sanitize(args.propertyAddress)}`
      : "Open House";

    if (contact) {
      // Update existing contact — add tag if not present
      // The contact's own tags stay exactly as stored; a sign-in is never refused for the caps.
      const stored = contact.tags ?? [];
      const tags = stored.includes(openHouseTag) ? [...stored] : [...stored, openHouseTag];
      await ctx.db.patch(contact._id, {
        tags: await tagsAsChanged(ctx, args.organizationId, tags, stored, false),
        lastContactedAt: Date.now(),
      });
    } else {
      // Create new contact
      const contactId = await ctx.db.insert("contacts", {
        organizationId: args.organizationId,
        primaryName: name,
        ...contactNameFields(name),
        ...contactMatchKeys({ primaryName: name, primaryPhone: phone }),
        primaryEmail: email,
        primaryPhone: phone,
        source: "openHouse",
        tags: await tagsAsChanged(ctx, args.organizationId, [openHouseTag], [], false),
        notes: args.buyingTimeline
          ? `Buying timeline: ${sanitize(args.buyingTimeline)}${args.preApproved ? " (Pre-approved)" : ""}`
          : undefined,
        createdAt: Date.now(),
      });
      // An address that already asked to stop stays stopped, so no campaign enrolment below.
      await carryEmailStop(ctx, contactId, null);
      contact = await ctx.db.get(contactId);
    }

    // The marketing email box, ticked: recorded with its words, for the address they typed. It marks the contact
    // only when that is its main email, and never lifts a stop (lib/emailConsent).
    if (contact && args.marketingConsent === true) {
      await recordEmailAgreement(ctx, {
        organizationId: args.organizationId,
        contactId: contact._id,
        address: email,
        source: "open_house_form",
        wording: OPEN_HOUSE_EMAIL_WORDING,
        pageUrl: args.pageUrl,
        userAgent: args.userAgent,
      });
    }

    if (contact && args.smsConsent === true) {
      await recordSmsConsent(ctx, {
        org, contactId: contact._id, phone, source: "open_house",
        pageUrl: args.pageUrl, userAgent: args.userAgent,
      });
    }

    if (contact) {
      // Log activity
      await ctx.db.insert("contactActivity", {
        organizationId: args.organizationId,
        contactId: contact._id,
        activityType: "open_house_visit",
        timestamp: Date.now(),
        metadata: {
          propertyAddress: args.propertyAddress,
          buyingTimeline: args.buyingTimeline,
          preApproved: args.preApproved,
          marketingConsent: args.marketingConsent === true,
        },
      });

      // Create agent alert
      await ctx.db.insert("alerts", {
        organizationId: args.organizationId,
        contactId: contact._id,
        type: "activity",
        message: `Open house visitor: ${name} (${email})${args.propertyAddress ? ` at ${args.propertyAddress}` : ""}`,
        isRead: false,
        createdAt: Date.now(),
      });

      // Increment QR scan count if linked
      if (args.qrCodeId) {
        const qr = await ctx.db.get(args.qrCodeId);
        if (qr && qr.organizationId === args.organizationId) {
          await ctx.db.patch(args.qrCodeId, {
            scanCount: qr.scanCount + 1,
          });
        }
      }

      // Check for drip campaign with "Open House" trigger tag
      const campaigns = await ctx.db
        .query("dripCampaigns")
        .withIndex("by_organizationId", (q) =>
          q.eq("organizationId", args.organizationId)
        )
        .collect();

      const matchingCampaign = campaigns.find(
        (c) => c.isActive && c.triggerTag === openHouseTag
      );

      // The shared check, the same as when the agent adds someone: never an address that stopped or bounced, nor
      // someone in it already (running or paused). Someone who has had it before is not put through it again.
      if (
        matchingCampaign &&
        args.marketingConsent === true &&
        (await joinProblem(ctx, args.organizationId, matchingCampaign._id, contact)) === null
      ) {
        const contactId = contact._id;
        const existing = await ctx.db
          .query("dripEnrollments")
          .withIndex("by_contactId", (q) =>
            q.eq("contactId", contactId)
          )
          .collect();

        // Any record: finished, taken out, or past the end of a campaign made shorter since.
        const hadItBefore = existing.some((e) => e.campaignId === matchingCampaign._id);

        if (!hadItBefore) {
          const now = Date.now();
          await ctx.db.insert("dripEnrollments", {
            organizationId: args.organizationId,
            campaignId: matchingCampaign._id,
            contactId: contact._id,
            status: "active",
            currentStep: 0,
            nextActionAt: dueAt(matchingCampaign, 0, now),
            enrolledAt: now,
          });
        }
      }
    }

    return { success: true };
  },
});

export const getRegistrationContext = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const qr = await ctx.db.query("qrCodes").withIndex("by_code", (q) => q.eq("code", args.code)).unique();
    if (!qr || qr.type !== "openHouse") return null;
    const org = await ctx.db.get(qr.organizationId);
    if (!org || org.status === "canceled") return null;
    const listing = qr.associatedListingId ? await ctx.db.get(qr.associatedListingId) : null;
    return { organizationId: org._id, qrCodeId: qr._id, propertyAddress: listing?.organizationId === org._id ? listing.address : undefined };
  },
});
