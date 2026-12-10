import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import { smsRegistrationFields } from "./schema";
import { smsConsentDisclosure } from "../src/lib/sms-consent";
import { PLATFORM_DOMAIN, isStandInAddress } from "./lib/platformDomain";
import { cleanDetails, detailNeeds, type TextingDetails } from "./lib/textingDetails";
import { verifiedWebsite } from "./lib/verifiedDomains";

/**
 * Texting signup: the details the phone carriers require about a business
 * before it may send texts (known as 10DLC registration).
 *
 * This file keeps and checks the details. NOTHING sends them to the carriers
 * yet, so nothing here or on screen may say they were sent, and they stay
 * editable.
 * TODO(twilio): once a Twilio account is connected, add an action that creates
 * the customer profile, brand and campaign from the stored details, and a
 * webhook that moves twilio10dlcStatus to approved or rejected. That action,
 * and only it, marks them "submitted" (with a Twilio id to show for it) and
 * brings back a stage for waiting on the carriers.
 */

/** The workspace's own working web address, or null: the stand-in address is nobody's site. */
function ownWebsite(org: Doc<"organizations">): string | null {
  const address = org.customDomain && verifiedWebsite(org) ? `https://${org.customDomain}` : `https://${org.subdomain}.${PLATFORM_DOMAIN}`;
  return isStandInAddress(address) ? null : address;
}

/** Where things stand. Details saved as "submitted" by an earlier version were never sent either: they are saved. */
function stage(org: Doc<"organizations">): "not_started" | "draft" | "approved" | "rejected" {
  if (org.twilio10dlcStatus === "approved") return "approved";
  if (org.twilio10dlcStatus === "rejected") return "rejected";
  return org.smsRegistration ? "draft" : "not_started";
}

export const get = query({
  args: {},
  handler: async (ctx) => {
    const { identity, org } = await getAuthenticatedOrg(ctx);
    const member = await getOrgUser(ctx, org._id, identity.subject);
    const role = org.ownerId === identity.subject ? "owner" : member?.role;
    const [firstName = "", ...rest] = (member?.name ?? identity.name ?? "").trim().split(/\s+/);
    const canEdit = role === "owner" || role === "admin";
    // The answers hold a tax ID, a legal name, an address and a mobile number, and a reason for refusal may quote
    // them: nobody but the owner and admins is sent any of it, only where things stand.
    const saved = canEdit ? org.smsRegistration : undefined;
    const website = ownWebsite(org);

    return {
      stage: stage(org),
      canEdit,
      // Approval alone sends nothing: there must be a number to text from.
      hasNumber: Boolean(org.twilioPhoneNumber),
      rejectionReason: saved?.rejectionReason ?? null,
      ownWebsite: website,
      // A saved address on the stand-in is not given back as an answer (below): the page says so, or it just vanishes.
      websiteLeftOut: saved?.website && isStandInAddress(saved.website) ? saved.website : null,
      // Saved answers, or what we already know so the agent types as little as possible.
      fields: !canEdit ? null : {
        businessType: saved?.businessType ?? ("sole_proprietor" as const),
        legalName: saved?.legalName ?? "",
        ein: saved?.ein ?? "",
        street: saved?.street ?? "",
        city: saved?.city ?? "",
        state: saved?.state ?? "FL",
        zip: saved?.zip ?? "",
        // Once saved, an emptied box stays empty. An earlier version filled in the stand-in address: not an answer.
        website: saved ? (saved.website && !isStandInAddress(saved.website) ? saved.website : "") : (website ?? ""),
        contactFirstName: saved?.contactFirstName ?? firstName,
        contactLastName: saved?.contactLastName ?? rest.join(" "),
        contactEmail: saved?.contactEmail ?? member?.email ?? identity.email ?? "",
        contactPhone: saved?.contactPhone ?? member?.phone ?? "",
      },
      knownAddress: canEdit ? (org.physicalAddress ?? null) : null,
      // Goes with the details. Written for the agent so they have nothing to draft.
      filedForYou: {
        useCase: `${org.name} texts people who asked to hear from them about buying or selling a home: replies to enquiries, showing and open house follow-ups, and listing updates.`,
        howPeopleAgree: `Visitors tick an optional, unticked box on the contact form or open house sign-in${website ? ` at ${website}` : ""}. The box reads: "${smsConsentDisclosure(org.name)}"`,
        sampleMessages: [
          `Hi Maria, this is ${firstName || "your agent"} with ${org.name}. Thanks for stopping by the open house today. Would you like me to send similar homes? Reply STOP to opt out.`,
          `Hi James, ${firstName || "your agent"} at ${org.name} here. The home you asked about has a showing slot open Saturday at 11. Does that work? Reply STOP to opt out.`,
        ],
      },
    };
  },
});

async function keep(ctx: MutationCtx, details: TextingDetails, complete: boolean) {
  const { org } = await getWritableOrg(ctx, "admin");
  if (stage(org) === "approved") throw new Error("Texting is already approved for this account.");
  if (complete) {
    const needs = Object.values(detailNeeds(details));
    if (needs.length > 0) throw new Error(needs.join(" "));
  }
  await ctx.db.patch(org._id, {
    smsRegistration: { ...cleanDetails(details), status: "draft", updatedAt: Date.now() },
    // Refused details are just details again once they are changed.
    twilio10dlcStatus: undefined,
  });
  return null;
}

/** Save what has been filled in so far. Nothing is checked, and nothing is sent to anyone. */
export const saveDraft = mutation({
  args: smsRegistrationFields,
  handler: async (ctx, args) => await keep(ctx, args, false),
});

/** Save the details only if nothing is missing, or say what is. Nothing is sent to anyone. */
export const submit = mutation({
  args: smsRegistrationFields,
  handler: async (ctx, args) => await keep(ctx, args, true),
});
