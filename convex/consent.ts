import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { recordNumbersOfStop, revokeSmsConsent, smsBlockReason, stoppedNumbers } from "./lib/smsConsent";
import { smsConsentDisclosure } from "../src/lib/sms-consent";

/**
 * The words shown beside the texting box on an agent's public forms.
 * Public: visitors are not signed in. Returns only the wording, which names
 * the agent's business, and nothing else about the organization.
 */
export const publicDisclosure = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.status === "canceled") return null;
    return smsConsentDisclosure(org.name);
  },
});

/**
 * Texting consent for one contact: whether they can be texted right now, the
 * plain-language reason when they cannot, and the history of what they agreed
 * to (newest first).
 */
export const forContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id) return null;

    const records = await ctx.db
      .query("consentRecords")
      .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
      .order("desc")
      .take(25);
    const stopped = await stoppedNumbers(ctx, contact);

    return {
      status: contact.smsConsent ?? ("none" as const),
      since: contact.smsConsentAt ?? null,
      blockedReason: smsBlockReason(org, contact, stopped),
      /** The contact's phones that asked for no texts, on this contact or anywhere else in the workspace. */
      stopped,
      records: records
        .filter((record) => record.organizationId === org._id)
        .map((record) => ({
          _id: record._id,
          action: record.action,
          source: record.source,
          phone: record.phone ?? null,
          disclosure: record.disclosure ?? null,
          pageUrl: record.pageUrl ?? null,
          detail: record.detail ?? null,
          createdAt: record.createdAt,
        })),
    };
  },
});

/**
 * The agent stops texts to a contact who asked them to (in person, by email,
 * on a call). Both phones on the contact are stopped, anywhere in the
 * workspace, since the agent does not say which one. An agent can only ever
 * take consent away here: giving consent has to come from the person
 * themselves, through a form.
 */
export const stopTexting = mutation({
  args: { contactId: v.id("contacts"), reason: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id || contact.deletedAt) {
      throw new Error("Contact not found");
    }
    if (contact.smsConsent === "revoked") return null;
    await revokeSmsConsent(ctx, {
      contact,
      source: "agent_removed",
      detail: args.reason,
    });
    return null;
  },
});

/**
 * One-time backfill of smsStops from the record of every stop made before that
 * table, in every workspace, deleted contacts included. Run once after deploy with
 * `{ cursor: null }`; it goes on by itself, 100 records at a time, until it has
 * been through them all. Safe to run again: each number keeps one row, with its
 * first stop's date. It changes no contact and sends nothing.
 */
export const backfillNumberStops = internalMutation({
  args: { cursor: v.union(v.null(), v.string()) },
  returns: v.object({ stops: v.number(), isDone: v.boolean() }),
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("consentRecords").paginate({ cursor, numItems: 100 });
    const stops = page.page.filter((record) => record.action === "revoked");
    for (const record of stops) await recordNumbersOfStop(ctx, record);
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.consent.backfillNumberStops, { cursor: page.continueCursor });
    }
    return { stops: stops.length, isDone: page.isDone };
  },
});
