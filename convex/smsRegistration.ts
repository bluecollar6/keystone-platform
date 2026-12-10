import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import { smsRegistrationFields } from "./schema";
import { normalizeUsPhone, smsConsentDisclosure } from "../src/lib/sms-consent";
import { PLATFORM_DOMAIN } from "./lib/platformDomain";

/**
 * Texting signup: the details the phone carriers require about a business
 * before it may send texts (known as 10DLC registration).
 *
 * This file stores and checks the application. Sending it on to the carriers
 * goes through Twilio and is not wired yet.
 * TODO(twilio): once a Twilio account is connected, add an action that creates
 * the customer profile, brand and campaign from the stored application, and a
 * webhook that moves twilio10dlcStatus to approved or rejected.
 */

type RegistrationFields = Omit<
  NonNullable<Doc<"organizations">["smsRegistration"]>,
  "status" | "submittedAt" | "rejectionReason" | "updatedAt"
>;

const US_STATES = new Set(
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "),
);

function clean(fields: RegistrationFields): RegistrationFields {
  const text = (value: string) => value.trim().slice(0, 200);
  const optional = (value: string | undefined) => (value?.trim() ? text(value) : undefined);
  return {
    businessType: fields.businessType,
    legalName: text(fields.legalName),
    ein: fields.businessType === "business" ? optional(fields.ein?.replace(/[^0-9]/g, "")) : undefined,
    street: text(fields.street),
    city: text(fields.city),
    state: text(fields.state).toUpperCase(),
    zip: text(fields.zip),
    website: optional(fields.website),
    contactFirstName: text(fields.contactFirstName),
    contactLastName: text(fields.contactLastName),
    contactEmail: text(fields.contactEmail).toLowerCase(),
    contactPhone: text(fields.contactPhone),
  };
}

/** What still has to be fixed before the application can be sent, in plain words. */
export function registrationProblems(fields: RegistrationFields): string[] {
  const problems: string[] = [];
  if (!fields.legalName) {
    problems.push(
      fields.businessType === "business"
        ? "Add the legal business name, exactly as it appears on your tax paperwork."
        : "Add your full legal name.",
    );
  }
  if (fields.businessType === "business" && !/^[0-9]{9}$/.test(fields.ein ?? "")) {
    problems.push("Add the 9-digit business tax ID (EIN).");
  }
  if (!fields.street || !fields.city) problems.push("Add the street address and city.");
  if (!US_STATES.has(fields.state)) problems.push("Add the state as two letters, for example FL.");
  if (!/^[0-9]{5}(-[0-9]{4})?$/.test(fields.zip)) problems.push("Add a 5-digit ZIP code.");
  if (!fields.contactFirstName || !fields.contactLastName) problems.push("Add the first and last name of the person to contact.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.contactEmail)) problems.push("Add a working email address for the contact person.");
  if (normalizeUsPhone(fields.contactPhone).length !== 10) problems.push("Add a 10-digit mobile number for the contact person. The carriers text a code to it.");
  if (fields.website && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(fields.website)) problems.push("The website should start with https://");
  return problems;
}

function siteUrl(org: Doc<"organizations">): string {
  if (org.customDomain && org.customDomainVerified) return `https://${org.customDomain}`;
  return `https://${org.subdomain}.${PLATFORM_DOMAIN}`;
}

/** Overall state, in the order an agent moves through it. */
function stage(org: Doc<"organizations">): "not_started" | "draft" | "waiting" | "approved" | "rejected" {
  if (org.twilio10dlcStatus === "approved") return "approved";
  if (org.twilio10dlcStatus === "rejected") return "rejected";
  if (org.smsRegistration?.status === "submitted") return "waiting";
  return org.smsRegistration ? "draft" : "not_started";
}

export const get = query({
  args: {},
  handler: async (ctx) => {
    const { identity, org } = await getAuthenticatedOrg(ctx);
    const member = await getOrgUser(ctx, org._id, identity.subject);
    const role = org.ownerId === identity.subject ? "owner" : member?.role;
    const [firstName = "", ...rest] = (member?.name ?? identity.name ?? "").trim().split(/\s+/);
    const saved = org.smsRegistration;

    return {
      stage: stage(org),
      canEdit: role === "owner" || role === "admin",
      rejectionReason: saved?.rejectionReason ?? null,
      submittedAt: saved?.submittedAt ?? null,
      // Whether applications can be passed on to the carriers yet.
      carrierConnected: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
      // Saved answers, or what we already know so the agent types as little as possible.
      fields: {
        businessType: saved?.businessType ?? ("sole_proprietor" as const),
        legalName: saved?.legalName ?? "",
        ein: saved?.ein ?? "",
        street: saved?.street ?? "",
        city: saved?.city ?? "",
        state: saved?.state ?? "FL",
        zip: saved?.zip ?? "",
        website: saved?.website ?? siteUrl(org),
        contactFirstName: saved?.contactFirstName ?? firstName,
        contactLastName: saved?.contactLastName ?? rest.join(" "),
        contactEmail: saved?.contactEmail ?? member?.email ?? identity.email ?? "",
        contactPhone: saved?.contactPhone ?? member?.phone ?? "",
      },
      knownAddress: org.physicalAddress ?? null,
      // Filed with the application. Written for the agent so they have nothing to draft.
      filedForYou: {
        useCase: `${org.name} texts people who asked to hear from them about buying or selling a home: replies to enquiries, showing and open house follow-ups, and listing updates.`,
        howPeopleAgree: `Visitors tick an optional, unticked box on the contact form or open house sign-in at ${siteUrl(org)}. The box reads: "${smsConsentDisclosure(org.name)}"`,
        sampleMessages: [
          `Hi Maria, this is ${firstName || "your agent"} with ${org.name}. Thanks for stopping by the open house today. Would you like me to send similar homes? Reply STOP to opt out.`,
          `Hi James, ${firstName || "your agent"} at ${org.name} here. The home you asked about has a showing slot open Saturday at 11. Does that work? Reply STOP to opt out.`,
        ],
      },
    };
  },
});

function assertEditable(org: Doc<"organizations">) {
  const current = stage(org);
  if (current === "waiting") throw new Error("Your application has been sent and is waiting for approval. It cannot be changed until the carriers answer.");
  if (current === "approved") throw new Error("Texting is already approved for this account.");
}

/** Save what has been filled in so far. Nothing is checked or sent. */
export const saveDraft = mutation({
  args: smsRegistrationFields,
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    assertEditable(org);
    await ctx.db.patch(org._id, {
      smsRegistration: { ...clean(args), status: "draft", updatedAt: Date.now() },
      // A rejected application goes back to draft once it is edited.
      twilio10dlcStatus: undefined,
    });
    return null;
  },
});

/** Check the application and mark it ready to go to the carriers. Texting stays off until it is approved. */
export const submit = mutation({
  args: smsRegistrationFields,
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");
    assertEditable(org);
    const fields = clean(args);
    const problems = registrationProblems(fields);
    if (problems.length > 0) throw new Error(problems.join(" "));
    const now = Date.now();
    await ctx.db.patch(org._id, {
      smsRegistration: { ...fields, status: "submitted", submittedAt: now, updatedAt: now },
      twilio10dlcStatus: "pending",
    });
    return null;
  },
});
