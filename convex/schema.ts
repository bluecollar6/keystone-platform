import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { onboardingStepValidator } from "./lib/onboarding";
import { alertKindValidator, alertPlaceValidator } from "./lib/alertPlace";

export const propertyStage = v.union(
  v.literal("prospect"),
  v.literal("prep"),
  v.literal("marketing"),
  v.literal("live"),
  v.literal("under_contract"),
  v.literal("closed")
);

export const photoReading = v.object({
  roomType: v.string(),
  isExterior: v.boolean(),
  fixedFeatures: v.array(v.string()),
  materials: v.array(v.string()),
  furniture: v.array(v.string()),
  palette: v.array(v.string()),
  light: v.string(),
  exits: v.array(v.string()),
  appeal: v.union(
    v.literal("hero"),
    v.literal("supporting"),
    v.literal("utility")
  ),
  sceneDescription: v.string(),
  model: v.string(),
  readAt: v.number(),
  costUsd: v.number(),
});

export const writingStyle = v.union(v.literal("plain"), v.literal("warm"), v.literal("luxury"));
export const descriptionLength = v.union(v.literal("short"), v.literal("medium"), v.literal("long"));
/** One other person on the agent's own team, as kept in Personalize. */
export const teamPerson = v.object({ name: v.string(), phone: v.optional(v.string()), email: v.optional(v.string()) });
/** A group of rooms in a walkthrough, as in lib/photoOrder's PHOTO_GROUPS. */
export const photoGroup = v.union(
  v.literal("front"), v.literal("entry"), v.literal("living"), v.literal("kitchen"), v.literal("dining"),
  v.literal("primary"), v.literal("bedrooms"), v.literal("extras"), v.literal("outside"), v.literal("air"),
);
export const fontStyle = v.union(
  v.literal("clean"), v.literal("classic"), v.literal("elegant"), v.literal("modern"), v.literal("bold"),
);
export const postLayout = v.union(v.literal("band"), v.literal("overlay"), v.literal("frame"));
// "custom" is the agent's own layout, copied from one of their past flyers.
export const flyerLayout = v.union(v.literal("classic"), v.literal("gallery"), v.literal("showcase"), v.literal("story"), v.literal("custom"));
/** A flyer layout copied from an agent's own past flyer: where each piece sits, as fractions of the page. See lib/flyerCopy. */
export const flyerCopy = v.object({
  blocks: v.array(
    v.object({
      kind: v.union(
        v.literal("photo"), v.literal("panel"), v.literal("address"), v.literal("price"), v.literal("facts"), v.literal("headline"),
        v.literal("description"), v.literal("points"), v.literal("agent"), v.literal("logo"), v.literal("headshot"), v.literal("qr"), v.literal("label"),
      ),
      x: v.number(),
      y: v.number(),
      w: v.number(),
      h: v.number(),
      color: v.union(v.literal("dark"), v.literal("white"), v.literal("accent"), v.literal("second"), v.literal("light")),
      align: v.union(v.literal("left"), v.literal("center"), v.literal("right")),
      size: v.number(),
    }),
  ),
  accentColor: v.string(),
  secondColor: v.optional(v.string()),
  fontStyle,
  summary: v.string(),
});
export const flyerSize = v.union(v.literal("small"), v.literal("medium"), v.literal("large"));
export const flyerRibbon = v.union(v.literal("just_listed"), v.literal("open_house"), v.literal("price_change"), v.literal("sold"));
/** The pieces of a flyer that can be switched on or off. Unset means "as usual". */
export const flyerShow = v.object({
  price: v.optional(v.boolean()),
  points: v.optional(v.boolean()),
  headshot: v.optional(v.boolean()),
  logo: v.optional(v.boolean()),
});
/** One property's flyer as the agent left it. Unset fields come from the listing. */
export const flyerEdits = v.object({
  layout: v.optional(flyerLayout),
  photoIds: v.optional(v.array(v.id("propertyPhotos"))),
  headline: v.optional(v.string()),
  description: v.optional(v.string()),
  points: v.optional(v.array(v.string())),
  show: v.optional(flyerShow),
  openHouseLine: v.optional(v.string()),
  qrLink: v.optional(v.string()),
  color: v.optional(v.string()),
  textSize: v.optional(flyerSize),
  photoSize: v.optional(flyerSize),
  ribbon: v.optional(flyerRibbon),
});
export const socialOccasion = v.union(
  v.literal("just_listed"),
  v.literal("open_house"),
  v.literal("price_change"),
  v.literal("under_contract"),
  v.literal("sold"),
);
/** Facebook and Instagram are written, changed and kept apart: each has its own format. */
export const socialPlatform = v.union(v.literal("facebook"), v.literal("instagram"), v.literal("short"));
export const socialPurpose = v.union(v.literal("engage"), v.literal("prompt"), v.literal("inform"));
export const socialTone = v.union(v.literal("plain"), v.literal("warm"), v.literal("upbeat"), v.literal("polished"));
/** What the agent picks before posts are written. Remembered for the next house. */
export const socialChoices = v.object({
  tone: socialTone,
  length: descriptionLength,
  showPrice: v.boolean(),
  emoji: v.boolean(),
});

export const smsConsentSource = v.union(
  v.literal("contact_form"),
  v.literal("open_house"),
  v.literal("stop_reply"),
  v.literal("agent_removed"),
);

export const smsRegistrationFields = {
  businessType: v.union(v.literal("sole_proprietor"), v.literal("business")),
  legalName: v.string(),
  ein: v.optional(v.string()),
  street: v.string(),
  city: v.string(),
  state: v.string(),
  zip: v.string(),
  website: v.optional(v.string()),
  contactFirstName: v.string(),
  contactLastName: v.string(),
  contactEmail: v.string(),
  contactPhone: v.string(),
};

export const smsRegistration = v.object({
  ...smsRegistrationFields,
  status: v.union(v.literal("draft"), v.literal("submitted")),
  submittedAt: v.optional(v.number()),
  rejectionReason: v.optional(v.string()),
  updatedAt: v.number(),
});

export default defineSchema({
  membershipEvents: defineTable({
    clerkOrgId: v.string(), clerkUserId: v.string(), timestamp: v.number(), accessRank: v.number(),
  }).index("by_membership", ["clerkOrgId", "clerkUserId"]),
  // One row per processed webhook event (Stripe, Resend), so a retried event is applied once.
  // Rows older than WEBHOOK_RECEIPT_KEEP_MS are deleted daily (webhookReceipts.prune).
  webhookReceipts: defineTable({ provider: v.string(), eventId: v.string(), createdAt: v.number() })
    .index("by_provider_and_eventId", ["provider", "eventId"])
    .index("by_createdAt", ["createdAt"]),
  // ─── Organizations (tenants) ───────────────────────────────────────
  organizations: defineTable({
    clerkOrgId: v.string(),
    name: v.string(),
    ownerId: v.string(), // Clerk user ID of the org owner
    tier: v.union(v.literal("solo"), v.literal("team"), v.literal("brokerage")),
    status: v.union(
      v.literal("trialing"),
      v.literal("active"),
      v.literal("past_due"),
      v.literal("canceled")
    ),
    subdomain: v.string(),
    customDomain: v.optional(v.string()),
    customDomainVerified: v.optional(v.boolean()),
    checkoutReservation: v.optional(v.object({ selection: v.string(), expires: v.number() })),
    managedHostnameId: v.optional(v.string()),
    managedEmailDomainId: v.optional(v.string()),
    domainVerificationSource: v.optional(v.literal("cloudflare")),

    // Stripe
    stripeCustomerId: v.optional(v.string()),
    stripeSubscriptionId: v.optional(v.string()),
    trialEndsAt: v.optional(v.number()),
    subscriptionCanceledAt: v.optional(v.number()),

    // Branding
    logoUrl: v.optional(v.string()),
    primaryColor: v.optional(v.string()),
    secondaryColor: v.optional(v.string()),
    physicalAddress: v.optional(v.string()), // CAN-SPAM requirement

    // Social links
    socialLinks: v.optional(
      v.object({
        facebook: v.optional(v.string()),
        instagram: v.optional(v.string()),
        linkedin: v.optional(v.string()),
        youtube: v.optional(v.string()),
        twitter: v.optional(v.string()),
      })
    ),

    // Cloudflare custom hostname
    cloudflareHostnameId: v.optional(v.string()),

    // Website builder settings
    agentPhoto: v.optional(v.string()),
    agentBio: v.optional(v.string()),
    agentLicense: v.optional(v.string()),
    agentBrokerage: v.optional(v.string()),
    heroImageUrl: v.optional(v.string()),
    heroHeadline: v.optional(v.string()),
    heroSubheadline: v.optional(v.string()),
    testimonials: v.optional(
      v.array(
        v.object({
          name: v.string(),
          text: v.string(),
        })
      )
    ),
    blogEnabled: v.optional(v.boolean()),
    // The brokerage's name in Personalize is the same as this workspace's, and the owner or an admin said that is its
    // licensed name: this name, who and when. Another name there is asked about again (websiteSettings.brokerageOf).
    websiteBrokerageOk: v.optional(v.object({ name: v.string(), at: v.number(), clerkUserId: v.string() })),

    // Integration status
    // `priority`: a mail (MX) record's, which the agent's domain host asks for.
    emailDnsRecords: v.optional(v.array(v.object({ type: v.string(), name: v.string(), value: v.string(), priority: v.optional(v.number()) }))),
    // The tags Settings → Tags lists even when no contact has them, as renamed or removed there (tags.ts). Unset:
    // the standard ones (PREDEFINED_TAGS). An empty list is real: the agent removed them all. At most 50, each at
    // most 60 characters (lib/tagText suggestedTagsAfter).
    suggestedTags: v.optional(v.array(v.string())),
    resendDomainId: v.optional(v.string()),
    resendDomainVerified: v.optional(v.boolean()),
    emailVerificationSource: v.optional(v.literal("resend")),
    twilioSubAccountSid: v.optional(v.string()),
    twilioPhoneNumber: v.optional(v.string()),
    twilioPhoneSid: v.optional(v.string()),
    // What the carriers need to know about the business before it may text.
    smsRegistration: v.optional(smsRegistration),
    twilio10dlcStatus: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("approved"),
        v.literal("rejected")
      )
    ),
    mlsConnections: v.optional(v.array(v.string())),

    // Onboarding
    onboardingProgress: v.optional(
      v.object({
        contactsImported: v.optional(v.boolean()),
        qrCodeCreated: v.optional(v.boolean()),
        firstEmailSent: v.optional(v.boolean()),
        websiteConfigured: v.optional(v.boolean()),
      })
    ),
    onboardingCompletedAt: v.optional(v.number()),
    onboardingStep: v.optional(onboardingStepValidator),

    // Stripe lazy init mutex
    stripeSetupInProgress: v.optional(v.boolean()),

    createdAt: v.number(),
  })
    .index("by_clerkOrgId", ["clerkOrgId"])
    .index("by_subdomain", ["subdomain"])
    .index("by_customDomain", ["customDomain"])
    .index("by_ownerId", ["ownerId"])
    .index("by_stripeCustomerId", ["stripeCustomerId"])
    .index("by_stripeSubscriptionId", ["stripeSubscriptionId"])
    .index("by_twilioPhoneNumber", ["twilioPhoneNumber"])
    // The daily end-of-trial job reads only trials that have ended (trialManager.expireTrials).
    .index("by_status_and_trialEndsAt", ["status", "trialEndsAt"]),

  // ─── Users (agents, admins within an org) ──────────────────────────
  users: defineTable({
    clerkUserId: v.string(),
    organizationId: v.id("organizations"),
    role: v.union(
      v.literal("owner"),
      v.literal("admin"),
      v.literal("agent"),
      v.literal("assistant")
    ),
    email: v.string(),
    name: v.string(),
    phone: v.optional(v.string()),
    agentPhoto: v.optional(v.string()),
    licenseNumber: v.optional(v.string()),
    brokerageName: v.optional(v.string()),
    bio: v.optional(v.string()),
    // What an admin chose for someone who is not one: true, they can only look; false, they can edit. Unset: nobody
    // has chosen (they joined without an invitation we know), so they can only look and the Team page asks. `role`
    // is worked out from this and the sign-in service's own role (lib/team roleFor); every check reads `role`.
    viewOnly: v.optional(v.boolean()),
    createdAt: v.number(),
  })
    .index("by_clerkUserId", ["clerkUserId"])
    .index("by_organizationId_and_clerkUserId", ["organizationId", "clerkUserId"])
    .index("by_organizationId", ["organizationId"]),

  // ─── Team invitations ─────────────────────────────────────────────
  // What an admin chose for someone when inviting them, kept until they join. The invitation itself is the sign-in
  // service's; it knows only admins and members, so this says what a member may do. One row per address.
  teamInvites: defineTable({
    organizationId: v.id("organizations"),
    email: v.string(), // trimmed, lower-cased
    access: v.union(v.literal("admin"), v.literal("edit"), v.literal("look")),
    createdAt: v.number(),
  }).index("by_organizationId_and_email", ["organizationId", "email"]),

  // ─── Contacts (CRM leads/clients) ─────────────────────────────────
  contacts: defineTable({
    organizationId: v.id("organizations"),
    primaryName: v.string(),
    spouseName: v.optional(v.string()),
    primaryPhone: v.optional(v.string()),
    spousePhone: v.optional(v.string()),
    primaryEmail: v.optional(v.string()),
    spouseEmail: v.optional(v.string()),
    /** More household members after the first (the spouse fields), as contact details only (lib/household). */
    moreHousehold: v.optional(v.array(v.object({ name: v.string(), phone: v.optional(v.string()), email: v.optional(v.string()) }))),
    mailingAddress: v.optional(
      v.object({
        street: v.string(),
        city: v.string(),
        state: v.string(),
        zip: v.string(),
      })
    ),
    secondaryAddress: v.optional(
      v.object({
        street: v.string(),
        city: v.string(),
        state: v.string(),
        zip: v.string(),
      })
    ),
    source: v.optional(
      v.union(
        v.literal("website"),
        v.literal("openHouse"),
        v.literal("referral"),
        v.literal("socialMedia"),
        v.literal("manual"),
        v.literal("other")
      )
    ),
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
    unsubscribed: v.optional(v.boolean()),
    // They agreed to marketing emails (newsletters, follow-up emails): when, and for which address (trimmed,
    // lower-cased). It counts only while that is still their main email, and never lifts a stop. Each agreement's
    // record is in emailConsentRecords (lib/emailConsent).
    emailAgreedAt: v.optional(v.number()),
    emailAgreedAddress: v.optional(v.string()),
    // When an agent last sent "Ask them to confirm" after the person unsubscribed with the link (once per 30 days).
    emailConfirmAskedAt: v.optional(v.number()),
    // Addresses the email service reported as a hard (permanent) bounce, one entry per address (lib/emailBounce).
    // Not a request to stop: senders skip the address only while it is still on the contact, so editing it clears it.
    // dripAlerted: the agent was told once that a follow-up email is waiting for this address.
    emailBounces: v.optional(
      v.array(
        v.object({
          address: v.string(),
          at: v.number(),
          type: v.literal("permanent"),
          subType: v.optional(v.string()),
          dripAlerted: v.optional(v.boolean()),
        }),
      ),
    ),
    // Texting consent, kept in step with the consentRecords table.
    smsConsent: v.optional(v.union(v.literal("granted"), v.literal("revoked"))),
    smsConsentAt: v.optional(v.number()),
    behavioralScore: v.optional(v.number()), // Rolling 30-day score
    // When the agent was last told what this person did lately (scoring.ts): kept here, so dismissing the notice does
    // not bring another inside the week.
    activityToldAt: v.optional(v.number()),
    portalLinked: v.optional(v.boolean()),
    portalClerkUserId: v.optional(v.string()),
    lastContactedAt: v.optional(v.number()),
    deletedAt: v.optional(v.number()), // Soft delete timestamp
    createdAt: v.number(),
    // The name as the list orders it, and the same turned around (lib/contactPaging). Optional only until
    // backfillNameKeys has run.
    nameKey: v.optional(v.string()),
    nameDesc: v.optional(v.string()),
    // What a newcomer is matched by (lib/contactMatchKeys): each phone as digits without a leading US 1, and the
    // name with the mailing address. Optional: a contact may have none, and older contacts until backfillNameKeys
    // has run.
    phoneKey: v.optional(v.string()),
    spousePhoneKey: v.optional(v.string()),
    mailingKey: v.optional(v.string()),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_email", ["organizationId", "primaryEmail"])
    .index("by_portalClerkUserId", ["portalClerkUserId"])
    // The list's orders. Each starts with deletedAt so the index itself leaves deleted contacts out. People who
    // tie on the date or score stay in A to Z order: by nameKey when read lowest first, and by nameDesc
    // when read highest first (a reversed key read backwards is A to Z).
    .index("by_organizationId_and_deletedAt_and_nameKey", ["organizationId", "deletedAt", "nameKey"])
    .index("by_organizationId_and_deletedAt_and_createdAt_and_nameKey", ["organizationId", "deletedAt", "createdAt", "nameKey"])
    .index("by_organizationId_and_deletedAt_and_createdAt_and_nameDesc", ["organizationId", "deletedAt", "createdAt", "nameDesc"])
    .index("by_organizationId_and_deletedAt_and_lastContactedAt_and_nameKey", ["organizationId", "deletedAt", "lastContactedAt", "nameKey"])
    .index("by_organizationId_and_deletedAt_and_lastContactedAt_and_nameDesc", ["organizationId", "deletedAt", "lastContactedAt", "nameDesc"])
    .index("by_organizationId_and_deletedAt_and_behavioralScore_and_nameKey", ["organizationId", "deletedAt", "behavioralScore", "nameKey"])
    .index("by_organizationId_and_deletedAt_and_behavioralScore_and_nameDesc", ["organizationId", "deletedAt", "behavioralScore", "nameDesc"])
    // Matching a newcomer to the people already there, deleted contacts left out by the index itself.
    .index("by_organizationId_and_deletedAt_and_phoneKey", ["organizationId", "deletedAt", "phoneKey"])
    .index("by_organizationId_and_deletedAt_and_spousePhoneKey", ["organizationId", "deletedAt", "spousePhoneKey"])
    .index("by_organizationId_and_deletedAt_and_mailingKey", ["organizationId", "deletedAt", "mailingKey"]),

  // ─── Consent records (proof that a person agreed to be texted) ─────
  // One row per event, never edited: a grant from a form, or a withdrawal.
  consentRecords: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    channel: v.literal("sms"),
    action: v.union(v.literal("granted"), v.literal("revoked")),
    source: smsConsentSource,
    phone: v.optional(v.string()),
    disclosure: v.optional(v.string()), // the exact words shown beside the box
    disclosureVersion: v.optional(v.string()),
    pageUrl: v.optional(v.string()), // reported by the visitor's browser
    userAgent: v.optional(v.string()), // reported by the visitor's browser
    detail: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_contactId", ["contactId"])
    .index("by_organizationId", ["organizationId"]),

  // ─── A tag rename or removal still going through the contacts (tags.ts) ─────
  // The first 1,000 contacts change at once; beyond that the rest go in the
  // background, a page at a time, while this row exists. One per workspace.
  // While it exists, tags written to any contact come out already changed.
  tagChanges: defineTable({
    organizationId: v.id("organizations"),
    kind: v.union(v.literal("rename"), v.literal("remove")),
    from: v.string(),
    to: v.optional(v.string()), // the new name, or the tag a removed tag's contacts move to
    cursor: v.string(), // the next page of contacts
    updated: v.number(), // contacts changed so far
    resumes: v.optional(v.number()), // times resumed at this cursor after stalling; it gives up after 3
    givingUp: v.optional(v.boolean()), // no more contacts: only its newsletters are gone over once more (tags.aimAfterGivingUp)
    startedAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_updatedAt", ["updatedAt"]),

  // ─── Phone numbers that asked to stop texts (lib/smsConsent) ─────
  // One row per number per workspace, kept apart from contacts: a STOP belongs to the number, so it holds for a
  // contact made later, one deleted and restored, and a number no contact has.
  smsStops: defineTable({
    organizationId: v.id("organizations"),
    phoneKey: v.string(), // the number as compared, without an extension (stopKey)
    stoppedAt: v.number(), // the first time it was stopped
    source: v.union(v.literal("stop_reply"), v.literal("agent_removed")),
  }).index("by_organizationId_and_phoneKey", ["organizationId", "phoneKey"]),

  // ─── Texts counted toward the most one number may get in 24 hours (sms.reserveText) ─────
  // One row per text, written just before it goes. Only ever counted: whether someone may be texted at all (their
  // agreement, a STOP) is never read from here. Rows over two days old go at that number's next text.
  smsSends: defineTable({
    organizationId: v.id("organizations"),
    phoneKey: v.string(), // the ten digits that were texted (lib/textHours usNumber)
    sentAt: v.number(),
  }).index("by_organizationId_and_phoneKey_and_sentAt", ["organizationId", "phoneKey", "sentAt"]),

  // ─── A text still being matched (sms.ts) ─────
  // A STOP, or a reply whose number no contact has as a match key, is matched by
  // looking through the workspace's contacts a page at a time in the background.
  // One row per text while that runs, deleted when it is done; a row left behind
  // (a page that failed) is picked up again by the resume-stuck-text-scans cron.
  textScans: defineTable({
    organizationId: v.id("organizations"),
    sender: v.string(), // the number that texted, as compared (normalizeUsPhone)
    kind: v.union(v.literal("stop"), v.literal("reply")),
    from: v.string(),
    body: v.string(),
    twilioSid: v.string(),
    receivedAt: v.number(),
    messageRecorded: v.boolean(), // the message and the agent's alert are already on a contact
    revokedByScan: v.number(),
    cursor: v.union(v.null(), v.string()), // the next page; null for the first
    updatedAt: v.number(),
    attempts: v.number(), // times picked up again after stalling
    // Set after it stalled too often: the agent was alerted, it is not tried again, and the row (with the number
    // and the message) is deleted 30 days later.
    status: v.optional(v.literal("failed")),
  }).index("by_status_and_updatedAt", ["status", "updatedAt"]),

  // A contact asking not to get marketing emails, and any switch back on: one row
  // per change, never edited (lib/emailOptOut). Kept apart from texting's
  // consentRecords so the texting record stays texting only. contacts.unsubscribed
  // stays the flag every sender reads.
  emailOptOutRecords: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    action: v.union(v.literal("stopped"), v.literal("restarted")),
    // "agent": an agent recorded it. "carried": a new contact whose email address had already asked to stop
    // in this workspace (lib/emailOptOut carryEmailStop). "spam_complaint": the email service reported that
    // they marked one of our emails as spam (Resend webhook); only they can ask to be emailed again.
    // "link": the person used the unsubscribe link in one of our emails (and its copies on same-address contacts,
    // and the person's own confirmed "email me again"); only they can ask to be emailed again.
    source: v.union(v.literal("agent"), v.literal("carried"), v.literal("spam_complaint"), v.literal("link")),
    clerkUserId: v.string(),
    byName: v.optional(v.string()), // their name at the time, so it survives them leaving the team
    note: v.optional(v.string()),
    // The address the change was about (trimmed, lower-cased): the contact's main email then, or the address a
    // link or a complaint came from; "" when the contact had no email. Unset only on rows from before it was kept
    // (emailOptOut:backfillAddressDecisions fills it).
    address: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_contactId", ["contactId"]),

  // ─── Marketing email agreements ───────────────────────────────────
  // A person agreeing to marketing emails: one row per agreement, never edited (lib/emailConsent), but for a note
  // when they sign in again at the same open house without it (openHouseSignIn.followLatest). Kept per contact and
  // address and never carried to another contact at the same address (a stop is carried; an agreement is not).
  // Any other withdrawing is a stop (emailOptOutRecords).
  emailConsentRecords: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    address: v.string(), // trimmed, lower-cased: the address they agreed for
    // "open_house_form": they ticked the box on the open house online sign-in page. "agent": an agent recorded
    // that the person told them.
    source: v.union(v.literal("open_house_form"), v.literal("agent")),
    clerkUserId: v.optional(v.string()), // the agent who recorded it
    byName: v.optional(v.string()), // their name at the time, so it survives them leaving the team
    note: v.optional(v.string()), // the agent's own words on how they were told; or why a box ticked did not count
    wording: v.optional(v.string()), // the exact words beside the box the person ticked
    pageUrl: v.optional(v.string()), // reported by the visitor's browser
    userAgent: v.optional(v.string()), // reported by the visitor's browser
    createdAt: v.number(),
  }).index("by_contactId", ["contactId"]),

  // ─── Email address decisions ──────────────────────────────────────
  // Stops and switch-backs about an email ADDRESS in a workspace, kept apart from the contacts that hold it,
  // so a stop stays with the address when a contact's email changes, is cleared, or the contact is deleted,
  // and a new contact at that address is stopped too (lib/emailOptOut). Each contact's own history stays in
  // emailOptOutRecords; contacts.unsubscribed stays the flag every sender reads.
  emailAddressDecisions: defineTable({
    organizationId: v.id("organizations"),
    address: v.string(), // trimmed, lower-cased
    decision: v.union(v.literal("stopped"), v.literal("on")),
    // On a stop: what made it. "carried": from history, origin not known (the backfill).
    source: v.optional(v.union(v.literal("link"), v.literal("spam_complaint"), v.literal("agent"), v.literal("carried"))),
    // On a switch back on: the person's own "Email me again", their confirmation after the agent asked, or an
    // agent with a written reason.
    lift: v.optional(v.union(v.literal("person"), v.literal("agent_asked"), v.literal("agent"))),
    contactId: v.optional(v.id("contacts")), // the contact it came through, for the card's dates and wording
    recordId: v.optional(v.id("emailOptOutRecords")), // the contact record it goes with
    createdAt: v.number(),
  })
    .index("by_organizationId_address_createdAt", ["organizationId", "address", "createdAt"])
    // The addresses a record was filed under (a backfilled lift reuses its stop's).
    .index("by_recordId", ["recordId"]),

  // Where each address stands now: one row per workspace and address, set from its newest decision on every
  // decision (emailAddressDecisions stays the record). A send reads only the stopped ones.
  emailAddressStates: defineTable({
    organizationId: v.id("organizations"),
    address: v.string(), // trimmed, lower-cased
    stopped: v.boolean(),
    // The newest decision's kind: what made the stop, or who switched it back on.
    source: v.optional(v.union(v.literal("link"), v.literal("spam_complaint"), v.literal("agent"), v.literal("carried"))),
    lift: v.optional(v.union(v.literal("person"), v.literal("agent_asked"), v.literal("agent"))),
    at: v.number(), // when the newest decision was made
  })
    .index("by_organizationId_address", ["organizationId", "address"])
    .index("by_organizationId_stopped", ["organizationId", "stopped"]),

  // ─── Contact Activity (behavioral tracking) ────────────────────────
  contactActivity: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    activityType: v.union(
      v.literal("listing_view"),
      v.literal("search"),
      v.literal("favorite"),
      v.literal("showing_request"),
      v.literal("page_view"),
      v.literal("email_open"),
      v.literal("email_click"),
      v.literal("open_house_visit"),
      v.literal("qr_scan"),
      // A visit typed in from the paper sign-in sheet: never scored (scoring has no weight for it). The dashboard's recent
      // activity shows it; the contact page's Activity leaves it out, since its Open houses list says it.
      v.literal("open_house_paper_sign_in")
    ),
    timestamp: v.number(),
    sessionId: v.optional(v.string()),
    metadata: v.optional(v.any()), // Flexible: listing details, search criteria, etc.
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"])
    .index("by_contactId_timestamp", ["contactId", "timestamp"])
    // One kind across all workspaces, as it was written down: scoring's timer reads only the kinds it counts.
    .index("by_activityType", ["activityType"])
    // One kind on one contact, newest first: the contact page's Activity reads only the kinds it shows.
    .index("by_contactId_and_activityType_and_timestamp", ["contactId", "activityType", "timestamp"])
    .index("by_organizationId_timestamp", ["organizationId", "timestamp"])
    .index("by_organizationId_and_activityType_and_timestamp", ["organizationId", "activityType", "timestamp"]), // one kind in a week, for the reports

  // ─── Communications (email, SMS, calls, notes) ─────────────────────
  communications: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    channel: v.union(
      v.literal("email"),
      v.literal("sms"),
      v.literal("call"),
      v.literal("note")
    ),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    subject: v.optional(v.string()),
    body: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("queued"),
        v.literal("sent"),
        v.literal("delivered"),
        v.literal("opened"),
        v.literal("clicked"),
        v.literal("bounced"),
        v.literal("complained"),
        v.literal("failed"),
        // Handed to the email service and never answered: it may or may not have gone. Never counted as sent.
        v.literal("unconfirmed")
      )
    ),
    externalId: v.optional(v.string()), // Resend messageId or Twilio SID
    toEmail: v.optional(v.string()), // The address an outbound email went to, so a bounce marks that address
    ccEmails: v.optional(v.array(v.string())), // Also copied: a bounce on an email to more than one address marks none
    writtenKey: v.optional(v.string()), // An email written on the contact's page: the same for every press of Send on it
    newsletterId: v.optional(v.id("newsletters")), // This recipient's copy of a newsletter: never moves "Last contacted"
    // A logged call that moved "Last contacted": the date it replaced (null: there was none), so Undo can put it back.
    lastContactedBefore: v.optional(v.union(v.number(), v.null())),
    // A logged call: the sign-in id of whoever logged it, the one who may take it back (with the owner).
    loggedBy: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_and_createdAt", ["organizationId", "createdAt"]) // the week's messages, for the reports
    .index("by_contactId", ["contactId"])
    .index("by_contactId_and_createdAt", ["contactId", "createdAt"]) // the contact's Timeline, newest first
    .index("by_contactId_and_channel_and_createdAt", ["contactId", "channel", "createdAt"]) // one kind of it
    .index("by_externalId", ["externalId"])
    .index("by_newsletterId_and_contactId", ["newsletterId", "contactId"]) // one person's copy of a newsletter
    .index("by_newsletterId_and_toEmail", ["newsletterId", "toEmail"]), // one mailbox's copy of a newsletter

  // ─── Listings (MLS property data) ──────────────────────────────────
  listings: defineTable({
    organizationId: v.id("organizations"),
    mlsId: v.string(),
    address: v.string(),
    city: v.optional(v.string()),
    state: v.optional(v.string()),
    zip: v.optional(v.string()),
    price: v.number(),
    beds: v.optional(v.number()),
    baths: v.optional(v.number()),
    sqft: v.optional(v.number()),
    propertyType: v.optional(
      v.union(
        v.literal("singleFamily"),
        v.literal("condo"),
        v.literal("townhome"),
        v.literal("multiFamily"),
        v.literal("land"),
        v.literal("other")
      )
    ),
    description: v.optional(v.string()),
    photoUrls: v.optional(v.array(v.string())),
    latitude: v.optional(v.number()),
    longitude: v.optional(v.number()),
    mlsStatus: v.union(
      v.literal("active"),
      v.literal("pending"),
      v.literal("sold"),
      v.literal("withdrawn")
    ),
    openHouses: v.optional(
      v.array(
        v.object({
          date: v.string(),
          startTime: v.string(),
          endTime: v.string(),
        })
      )
    ),
    isNewConstruction: v.optional(v.boolean()),
    yearBuilt: v.optional(v.number()),
    lotSize: v.optional(v.number()),
    communityName: v.optional(v.string()),
    rawData: v.optional(v.any()), // Full MLS record for reference
    lastSyncedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_mlsId", ["organizationId", "mlsId"])
    .index("by_organizationId_status", ["organizationId", "mlsStatus"]),

  // ─── Saved Searches ────────────────────────────────────────────────
  savedSearches: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    name: v.string(),
    criteria: v.object({
      minPrice: v.optional(v.number()),
      maxPrice: v.optional(v.number()),
      minBeds: v.optional(v.number()),
      maxBeds: v.optional(v.number()),
      minBaths: v.optional(v.number()),
      maxBaths: v.optional(v.number()),
      minSqft: v.optional(v.number()),
      maxSqft: v.optional(v.number()),
      propertyTypes: v.optional(v.array(v.string())),
      communities: v.optional(v.array(v.string())),
      zips: v.optional(v.array(v.string())),
      keywords: v.optional(v.string()),
    }),
    alertFrequency: v.union(
      v.literal("instant"),
      v.literal("daily"),
      v.literal("weekly")
    ),
    lastAlertAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"]),

  // ─── Favorites ─────────────────────────────────────────────────────
  favorites: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    listingId: v.id("listings"),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"]),

  // ─── Showing Requests ──────────────────────────────────────────────
  showingRequests: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    listingId: v.id("listings"),
    preferredDateTime: v.number(),
    notes: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("confirmed"),
      v.literal("completed"),
      v.literal("canceled")
    ),
    agentResponse: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_and_preferredDateTime", ["organizationId", "preferredDateTime"]) // today's and the next showings
    .index("by_contactId", ["contactId"]),

  // ─── Transactions ──────────────────────────────────────────────────
  transactions: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    propertyAddress: v.string(),
    // The house it was started from (properties.transactionId points back while the deal is not canceled).
    propertyId: v.optional(v.id("properties")),
    price: v.optional(v.number()),
    closingDate: v.optional(v.number()),
    type: v.union(
      v.literal("buyer"),
      v.literal("seller"),
      v.literal("dual")
    ),
    status: v.union(
      v.literal("active"),
      v.literal("pending"),
      v.literal("closed"),
      v.literal("canceled")
    ),
    checklistTemplate: v.optional(
      v.union(
        v.literal("buyer"),
        v.literal("seller"),
        v.literal("dual")
      )
    ),
    notes: v.optional(v.string()),
    progressPercent: v.optional(v.number()),
    // No longer written: late items are worked out when a deal is read (lib/deals dealProgress).
    overdueCount: v.optional(v.number()),
    // Set while what belongs to it is deleted in batches: hidden everywhere until it is gone.
    deletingAt: v.optional(v.number()),
    // The closing date there was last a notice of, and the day it was raised (dealNotices.ts).
    told: v.optional(v.object({ date: v.number(), on: v.string() })),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"])
    .index("by_organizationId_status", ["organizationId", "status"])
    .index("by_organizationId_and_status_and_closingDate", ["organizationId", "status", "closingDate"]) // the list, soonest closing first
    .index("by_organizationId_and_closingDate", ["organizationId", "closingDate"]), // closings coming up, for the weekly report

  // ─── Transaction Checklist Items ──────────────────────────────────
  transactionChecklistItems: defineTable({
    organizationId: v.id("organizations"),
    transactionId: v.id("transactions"),
    itemId: v.string(),
    title: v.string(),
    // The line that stands for the closing (lib/deals closingLine): it shows and changes the deal's closingDate, and
    // keeps no date of its own. False on every other line of a deal made since lines were marked; missing on older ones.
    closing: v.optional(v.boolean()),
    dueDate: v.optional(v.number()),
    completed: v.boolean(),
    completedAt: v.optional(v.number()),
    order: v.number(),
    // The due date there was last a notice of, and the day it was raised (dealNotices.ts).
    told: v.optional(v.object({ date: v.number(), on: v.string() })),
  })
    .index("by_transactionId", ["transactionId"])
    .index("by_organizationId_and_completed_and_dueDate", ["organizationId", "completed", "dueDate"]) // the open dates of every deal, in order
    .index("by_organizationId", ["organizationId"]),

  // ─── Transaction Timeline Events ──────────────────────────────────
  transactionTimelineEvents: defineTable({
    organizationId: v.id("organizations"),
    transactionId: v.id("transactions"),
    action: v.string(),
    timestamp: v.number(),
    details: v.optional(v.string()),
  })
    .index("by_transactionId", ["transactionId"])
    // A deal's newest status change in one read: the day a closed deal was closed (transactions.closedAtOf).
    .index("by_transactionId_and_action", ["transactionId", "action"])
    .index("by_organizationId", ["organizationId"]),

  // ─── Transaction Documents ─────────────────────────────────────────
  // A deal document's file that has arrived in storage and is not kept yet (documents.noteUpload). One that is still
  // not kept a day later is deleted (documents.clearUnkeptFiles), unless something uses it by then.
  pendingDocumentFiles: defineTable({
    organizationId: v.id("organizations"),
    storageId: v.id("_storage"),
    createdAt: v.number(),
  })
    .index("by_storageId", ["storageId"])
    .index("by_organizationId", ["organizationId"])
    .index("by_createdAt", ["createdAt"]),

  transactionDocuments: defineTable({
    organizationId: v.id("organizations"),
    transactionId: v.id("transactions"),
    name: v.string(),
    url: v.string(),
    storageId: v.optional(v.string()),
    category: v.union(
      v.literal("contract"),
      v.literal("disclosure"),
      v.literal("hoa"),
      v.literal("financing"),
      v.literal("title"),
      v.literal("insurance"),
      v.literal("inspection"),
      v.literal("other")
    ),
    externalSignUrl: v.optional(v.string()),
    uploadedAt: v.number(),
    // Where it stands, set by the agent (lib/deals DOCUMENT_STATUSES). None: never set, as every older document.
    status: v.optional(v.union(v.literal("draft"), v.literal("sent_for_signature"), v.literal("signed"), v.literal("final"))),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_transactionId", ["transactionId"])
    // So an uploaded file can be recognised as a deal document (personalize: never adopted or deleted as a logo).
    .index("by_storageId", ["storageId"]),

  // ─── Deal Document History ────────────────────────────────────────
  // What was done to each deal document, by whom and when: only ever added (documents.ts, with the change it tells),
  // never changed or deleted by the app but with its whole deal (transactions.ts removeStep). A removed document's
  // lines stay, so `documentId` may name a document that is gone. Names, categories and statuses only: never a link's
  // address, never anything from a file.
  transactionDocumentEvents: defineTable({
    organizationId: v.id("organizations"),
    transactionId: v.id("transactions"),
    documentId: v.id("transactionDocuments"),
    // The document as it was then.
    documentName: v.string(),
    documentCategory: v.string(),
    documentStatus: v.optional(v.string()),
    action: v.union(
      v.literal("added_file"),
      v.literal("added_link"),
      v.literal("renamed"),
      v.literal("category_changed"),
      v.literal("sign_link_added"),
      v.literal("sign_link_changed"),
      v.literal("sign_link_removed"),
      v.literal("status_changed"),
      v.literal("removed")
    ),
    // A name, a category or a status, before and after: nothing else.
    from: v.optional(v.string()),
    to: v.optional(v.string()),
    // Who: their sign-in id, and their name as the workspace knew it then.
    byUserId: v.string(),
    byName: v.string(),
    at: v.number(),
  })
    .index("by_documentId_and_at", ["documentId", "at"])
    // Also every line of a deal, by its first field alone (transactions.ts removeStep).
    .index("by_transactionId_and_action", ["transactionId", "action"])
    // seedTestData clears a workspace's rows of each table it lists by an index of this name.
    .index("by_organizationId", ["organizationId"]),

  // ─── Other People on a Deal ───────────────────────────────────────
  // Co-buyer, lender, title company, the other side's agent…: at most PEOPLE_MAX a deal (lib/deals). Nothing is ever
  // sent to them. Picked from the contacts, the contact's details are copied once and `contactId` kept for a link.
  transactionPeople: defineTable({
    organizationId: v.id("organizations"),
    transactionId: v.id("transactions"),
    role: v.union(
      v.literal("co_buyer"),
      v.literal("co_seller"),
      v.literal("lender"),
      v.literal("title"),
      v.literal("other_agent"),
      v.literal("attorney"),
      v.literal("inspector"),
      v.literal("other")
    ),
    // What they are, in the agent's words: only for "other".
    roleWords: v.optional(v.string()),
    name: v.string(),
    // Where they work ("Gulf Shore Lending"): shown after the name.
    company: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    contactId: v.optional(v.id("contacts")),
    order: v.number(),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_transactionId", ["transactionId"])
    // The deals a contact was picked onto (dealPeople.ts forContact).
    .index("by_organizationId_and_contactId", ["organizationId", "contactId"]),

  // ─── Email Templates ───────────────────────────────────────────────
  emailTemplates: defineTable({
    organizationId: v.id("organizations"),
    name: v.string(),
    subject: v.string(),
    body: v.string(), // Rich text (HTML)
    category: v.optional(
      v.union(
        v.literal("drip"),
        v.literal("newsletter"),
        v.literal("alert"),
        v.literal("general")
      )
    ),
    variables: v.optional(v.array(v.string())), // e.g. ["firstName", "agentName"]
    createdAt: v.number(),
  }).index("by_organizationId", ["organizationId"]),

  // ─── Drip Campaigns ────────────────────────────────────────────────
  dripCampaigns: defineTable({
    organizationId: v.id("organizations"),
    name: v.string(),
    triggerTag: v.optional(v.string()), // Tag that auto-enrolls contacts
    steps: v.array(
      v.object({
        delayDays: v.number(),
        templateId: v.id("emailTemplates"),
        channel: v.union(v.literal("email"), v.literal("sms")),
      })
    ),
    isActive: v.boolean(),
    // Set while its people's records are deleted in batches: hidden everywhere until it is gone (or the delete stops).
    deletingAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_organizationId", ["organizationId"]),

  // ─── Drip Enrollments ──────────────────────────────────────────────
  dripEnrollments: defineTable({
    organizationId: v.id("organizations"),
    campaignId: v.id("dripCampaigns"),
    contactId: v.id("contacts"),
    status: v.union(
      v.literal("active"),
      v.literal("paused"),
      v.literal("completed"),
      v.literal("unsubscribed")
    ),
    currentStep: v.number(),
    nextActionAt: v.optional(v.number()),
    // While the campaign is off (nextActionAt is then unset): how much of the wait for their next email was left.
    waitLeftMs: v.optional(v.number()),
    // Times in a row the current step's email was refused; cleared when a step goes out.
    failedSends: v.optional(v.number()),
    // The step's email was handed to the email service and the answer never came: it may have gone. `since` is the
    // first try; the same email is tried again with the same key for a few hours, then recorded as unconfirmed.
    retrying: v.optional(v.object({ step: v.number(), since: v.number(), rowId: v.id("communications") })),
    // The steps whose email could not be confirmed as sent (never sent again: a missing email beats two).
    unconfirmedSteps: v.optional(v.array(v.number())),
    // Why this step's email did not go at the last run, when only the send itself could tell.
    held: v.optional(
      v.object({
        step: v.number(),
        why: v.union(v.literal("not_set_up"), v.literal("too_long"), v.literal("refused"), v.literal("busy")),
      })
    ),
    // How a completed record ended, so adding an email later does not change it. Older records have none.
    endedAs: v.optional(v.union(v.literal("finished"), v.literal("taken_out"))),
    // The tag that put them in, when a campaign's starting tag did (lib/campaignStart), not the agent by hand.
    startedByTag: v.optional(v.string()),
    enrolledAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"])
    .index("by_campaignId", ["campaignId"])
    .index("by_status_nextActionAt", ["status", "nextActionAt"]),

  // ─── Drip Runs ─────────────────────────────────────────────────────
  // The daily send that is going now, at most one row: a second one started meanwhile stops at once. `aliveAt` is
  // moved by each page, so a run that died is recognised and taken over.
  dripRuns: defineTable({ startedAt: v.number(), aliveAt: v.number() }),

  // ─── Alerts ────────────────────────────────────────────────────────
  alerts: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.optional(v.id("contacts")),
    type: v.union(
      v.literal("system"),
      v.literal("activity"),
      v.literal("behavioral")
    ),
    message: v.string(),
    isRead: v.boolean(),
    // The tag change it says was given up part way (tags.changeStopped).
    tagChangeId: v.optional(v.id("tagChanges")),
    // Out of sight once its cause is fixed (lib/alertPlace): kept stored, left out by alerts.list and unreadCount.
    kind: v.optional(alertKindValidator),
    // The screen it names, shown as a button: one of a fixed list, never an address (lib/alertPlace).
    place: v.optional(alertPlaceValidator),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_isRead", ["organizationId", "isRead"])
    .index("by_organizationId_and_type", ["organizationId", "type"])
    .index("by_tagChangeId", ["tagChangeId"]),

  // ─── Usage Ledger ──────────────────────────────────────────────────
  usageLedger: defineTable({
    organizationId: v.id("organizations"),
    billingPeriodStart: v.number(),
    billingPeriodEnd: v.number(),
    emailsSent: v.number(),
    emailsLimit: v.number(),
    smsSent: v.number(),
    smsLimit: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_billingPeriodStart", ["organizationId", "billingPeriodStart"]),

  // ─── QR Codes ──────────────────────────────────────────────────────
  qrCodes: defineTable({
    organizationId: v.id("organizations"),
    code: v.string(), // Unique short code
    type: v.union(
      v.literal("contact"),
      v.literal("openHouse"),
      v.literal("newConstruction")
    ),
    destinationUrl: v.string(),
    scanCount: v.number(),
    associatedListingId: v.optional(v.id("listings")),
    associatedContactId: v.optional(v.id("contacts")),
    // An open house's own sign-in code (convex/openHouseSignIn.ts): the house, its day ("YYYY-MM-DD"), and whose
    // name the sign-in page shows. An openHouse code without them takes no sign-ins.
    propertyId: v.optional(v.id("properties")),
    openHouseOn: v.optional(v.string()),
    agentClerkUserId: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_propertyId_and_openHouseOn", ["propertyId", "openHouseOn"])
    .index("by_code", ["code"]),

  // ─── Blog Posts ────────────────────────────────────────────────────
  blogPosts: defineTable({
    organizationId: v.id("organizations"),
    title: v.string(),
    slug: v.string(),
    // True when the app made the address from the title (none given, or the box emptied); unset once a person types one.
    slugMade: v.optional(v.boolean()),
    content: v.string(), // Rich text (HTML)
    featuredImageUrl: v.optional(v.string()),
    isPublished: v.boolean(),
    publishedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_and_isPublished_and_publishedAt", ["organizationId", "isPublished", "publishedAt"]) // the public list
    .index("by_organizationId_slug", ["organizationId", "slug"])
    .index("by_organizationId_and_title", ["organizationId", "title"]), // "You already have a post with this title."

  // ─── Tasks ─────────────────────────────────────────────────────────
  tasks: defineTable({
    organizationId: v.id("organizations"),
    title: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.number()),
    linkedContactId: v.optional(v.id("contacts")),
    linkedTransactionId: v.optional(v.id("transactions")),
    linkedPropertyId: v.optional(v.id("properties")),
    assignedTo: v.optional(v.id("users")),
    priority: v.optional(
      v.union(v.literal("low"), v.literal("medium"), v.literal("high"))
    ),
    status: v.union(
      v.literal("pending"),
      v.literal("in_progress"),
      v.literal("completed")
    ),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_and_status_and_dueDate", ["organizationId", "status", "dueDate"]) // what is due, soonest first
    .index("by_organizationId_and_linkedContactId", ["organizationId", "linkedContactId"]) // a contact's tasks
    .index("by_organizationId_and_linkedTransactionId", ["organizationId", "linkedTransactionId"]), // a deal's tasks

  // ─── Properties (the agent's own listings) ────────────────────────
  // The spine of the product: one row per property the agent is working,
  // moving through stages from winning the listing to after the sale.
  // Distinct from `listings`, which is a per-org copy of MLS search data.
  properties: defineTable({
    organizationId: v.id("organizations"),
    address: v.string(),
    city: v.optional(v.string()),
    state: v.optional(v.string()),
    zip: v.optional(v.string()),
    stage: propertyStage,
    stageChangedAt: v.number(),
    sellerContactId: v.optional(v.id("contacts")),
    transactionId: v.optional(v.id("transactions")),
    listPrice: v.optional(v.number()),
    beds: v.optional(v.number()),
    baths: v.optional(v.number()),
    sqft: v.optional(v.number()),
    yearBuilt: v.optional(v.number()),
    propertyType: v.optional(v.string()),
    // Everything else known about the home that has no field of its own
    // (lot size, HOA fee, garage, MLS number...), as the agent confirmed it.
    extraFacts: v.optional(v.array(v.object({ label: v.string(), value: v.string() }))),
    // Approved marketing copy. Only a person puts text here.
    headline: v.optional(v.string()),
    description: v.optional(v.string()),
    sellingPoints: v.optional(v.array(v.string())),
    // What the assistant wrote, waiting for the agent to approve or discard.
    descriptionDraft: v.optional(
      v.object({
        headline: v.string(),
        description: v.string(),
        sellingPoints: v.array(v.string()),
        generatedAt: v.number(),
        model: v.string(),
      })
    ),
    // This property's flyer as the agent edited it. Never changes the approved listing text.
    flyer: v.optional(
      v.object({
        ...flyerEdits.fields,
        updatedAt: v.number(),
        // The agent read what the wording check found and chose to go ahead. Kept as a record.
        accepted: v.optional(
          v.object({ at: v.number(), clerkUserId: v.string(), flags: v.array(v.string()) }),
        ),
      }),
    ),
    // Social captions the assistant drafted, kept so they are not paid for twice.
    socialPosts: v.optional(
      v.object({
        occasion: socialOccasion,
        note: v.optional(v.string()),
        facebook: v.string(),
        instagram: v.string(),
        short: v.string(),
        generatedAt: v.number(),
      })
    ),
    // The promo video, made by the video maker (a separate worker) from this
    // property's photos. `slug` is the house's name there and is only ever
    // written by the server, so one workspace cannot point at another's film.
    video: v.optional(
      v.object({
        slug: v.string(),
        state: v.union(
          v.literal("sending"),
          v.literal("planning"),
          v.literal("planned"),
          v.literal("making"),
          v.literal("ready"),
          v.literal("stopped")
        ),
        // What was asked for last, so a stopped job says what it was doing.
        phase: v.union(v.literal("sending"), v.literal("planning"), v.literal("making")),
        // Goes up each time a job starts. A timer left over from an older job sees a different number and stops.
        run: v.number(),
        photosTotal: v.number(),
        photosSent: v.number(),
        photosAdded: v.number(),
        // When the job now running (or last run) was started.
        startedAt: v.optional(v.number()),
        // Scenes waiting to be made again, by photo. The video maker makes one at a time.
        queue: v.optional(v.array(v.string())),
        label: v.optional(v.string()),
        etaSeconds: v.optional(v.number()),
        message: v.optional(v.string()),
        scenes: v.optional(v.number()),
        estimateUsd: v.optional(v.number()),
        upToUsd: v.optional(v.number()),
        filmStorageId: v.optional(v.id("_storage")),
        posterStorageId: v.optional(v.id("_storage")),
        filmName: v.optional(v.string()),
        // When the video maker wrote the film. A film cut again keeps its name, so this tells the two apart.
        filmAt: v.optional(v.number()),
        // This property's photos in the video maker's order: its listing-01.jpg is the first one here.
        photoIds: v.optional(v.array(v.id("propertyPhotos"))),
        reels: v.optional(
          v.array(v.object({ storageId: v.id("_storage"), label: v.string(), seconds: v.number() }))
        ),
        updatedAt: v.number(),
      })
    ),
    // Checklist steps the agent ticked by hand (keys from lib/propertyStages).
    completedSteps: v.optional(v.array(v.string())),
    // Kept as a record: the agent confirmed, when photos were copied from a listing,
    // that it is their own listing and they may use its photos. Who is read from the
    // sign-in, never sent by the browser. `source` is the listing's link, or
    // "pasted page" / "saved page" (lib/photoRights).
    photoRights: v.optional(
      v.object({ at: v.number(), clerkUserId: v.string(), source: v.string() }),
    ),
    // When this home was chosen for the agent's website (websiteSettings.showHome). Only a live or under contract one
    // that is not archived is ever on it (lib/website), so a sold home is gone without anyone taking it off.
    onWebsiteAt: v.optional(v.number()),
    // Kept as a record: the agent confirmed they may use this home's photos on their website. Photos added after `at`
    // are not shown there until it is confirmed again.
    websitePhotosOk: v.optional(v.object({ at: v.number(), clerkUserId: v.string() })),
    // What the newest stage move changed, so the Undo in its toast (properties.undoStage) can put it back: the stage
    // and when it had moved there, and the website place and photo tick the move took away. Replaced by each move.
    stageUndo: v.optional(
      v.object({
        movedAt: v.number(),
        from: propertyStage,
        fromChangedAt: v.number(),
        onWebsiteAt: v.optional(v.number()),
        websitePhotosOk: v.optional(v.object({ at: v.number(), clerkUserId: v.string() })),
      }),
    ),
    photoCount: v.number(),
    photosReadCount: v.number(),
    // Running total of AI spend on this property, in US dollars. Only goes up.
    aiSpendUsd: v.optional(v.number()),
    archivedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_and_stage", ["organizationId", "stage"])
    // So an uploaded file can be recognised as a property's film or poster (personalize: never adopted or deleted as a logo).
    .index("by_video_filmStorageId", ["video.filmStorageId"])
    .index("by_video_posterStorageId", ["video.posterStorageId"])
    .index("by_organizationId_and_transactionId", ["organizationId", "transactionId"]) // the property a deal belongs to
    .index("by_organizationId_and_onWebsiteAt", ["organizationId", "onWebsiteAt"]), // the homes on the website

  // One social post: a property, an occasion and a platform. Every occasion
  // keeps its own posts, and each platform's post is changed on its own.
  propertySocialPosts: defineTable({
    organizationId: v.id("organizations"),
    propertyId: v.id("properties"),
    occasion: socialOccasion,
    platform: socialPlatform,
    text: v.string(),
    // The words before the last change, so one step can be undone.
    previousText: v.optional(v.string()),
    // The details typed for this occasion: an open house time, a new price.
    note: v.optional(v.string()),
    // Why the agent was posting when it was written: to engage, to prompt or to inform.
    purpose: v.optional(socialPurpose),
    generatedAt: v.number(),
    updatedAt: v.number(),
  }).index("by_propertyId_and_occasion_and_platform", ["propertyId", "occasion", "platform"]),

  // ─── Personalize: one person's contact line, look and writing style ──
  agentStyles: defineTable({
    organizationId: v.id("organizations"),
    clerkUserId: v.string(),
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    brokerageName: v.optional(v.string()),
    licenseNumber: v.optional(v.string()),
    website: v.optional(v.string()),
    // More of what agents print about themselves: "Broker Associate", the office line and the office address.
    title: v.optional(v.string()),
    officePhone: v.optional(v.string()),
    officeAddress: v.optional(v.string()),
    accentColor: v.optional(v.string()),
    flyerShowPrice: v.optional(v.boolean()),
    flyerSmallPrint: v.optional(v.string()),
    writingStyle: v.optional(writingStyle),
    descriptionLength: v.optional(descriptionLength),
    closingLine: v.optional(v.string()),
    avoidWords: v.optional(v.array(v.string())),
    hashtags: v.optional(v.string()),
    // The tone, length, price and emoji choices last used for social posts.
    socialChoices: v.optional(socialChoices),
    // Design: the look picked once and followed by flyers and picture posts.
    logoStorageId: v.optional(v.id("_storage")),
    headshotStorageId: v.optional(v.id("_storage")),
    secondColor: v.optional(v.string()),
    // True once the agent picked their colours themselves (a swatch, their own, or a suggestion they accepted),
    // so a Save that only wrote the starting green is not mistaken for a choice.
    colorsChosen: v.optional(v.boolean()),
    fontStyle: v.optional(fontStyle),
    postLayout: v.optional(postLayout),
    // The flyer layout and pieces this agent's flyers start with.
    flyerLayout: v.optional(flyerLayout),
    flyerShowDefaults: v.optional(flyerShow),
    flyerTextSize: v.optional(flyerSize),
    flyerPhotoSize: v.optional(flyerSize),
    // The layout copied from the agent's own past flyer, and when.
    flyerCopy: v.optional(flyerCopy),
    flyerCopyAt: v.optional(v.number()),
    // What the assistant said it saw in the agent's old posts, when the look was learned from them.
    lookSummary: v.optional(v.string()),
    lookLearnedAt: v.optional(v.number()),
    lookSpendUsd: v.optional(v.number()),
    // The agent's own team, kept for them. Not printed on anything. At most 10 people.
    teamName: v.optional(v.string()),
    teamMembers: v.optional(v.array(teamPerson)),
    // What Add property starts each new house with. Same caps as properties.cleanFields.
    usualCity: v.optional(v.string()),
    usualState: v.optional(v.string()),
    usualPropertyType: v.optional(v.string()),
    // The agent's usual photo order: every room group once, first to last (lib/photoOrder). Unset means the standard order.
    photoOrder: v.optional(v.array(photoGroup)),
    updatedAt: v.number(),
  })
    .index("by_organizationId_and_clerkUserId", ["organizationId", "clerkUserId"])
    .index("by_logoStorageId", ["logoStorageId"])
    .index("by_headshotStorageId", ["headshotStorageId"]),

  // What the assistant cost that no property holds: work done before one exists
  // (listing_import, reading a listing on Add property) and what deleted ones
  // had cost (deleted_property; its month is when the cost was moved here, not
  // when it was spent, so it is never shown by month). One row per workspace,
  // kind and month (UTC). Work on a property stays on properties.aiSpendUsd.
  assistantSpend: defineTable({
    organizationId: v.id("organizations"),
    kind: v.union(v.literal("listing_import"), v.literal("deleted_property")),
    month: v.string(),
    usd: v.number(),
    count: v.number(),
    updatedAt: v.number(),
  }).index("by_organizationId_and_kind_and_month", ["organizationId", "kind", "month"]),

  propertyPhotos: defineTable({
    organizationId: v.id("organizations"),
    propertyId: v.id("properties"),
    storageId: v.id("_storage"),
    // A browser-made copy, at most 1568px on its long edge, that the assistant
    // reads instead of the multi-megabyte original.
    smallStorageId: v.optional(v.id("_storage")),
    position: v.number(),
    caption: v.optional(v.string()),
    // What the assistant saw in the photo. Editable by the agent; the same
    // structure estate-vision uses to keep a video model from inventing things.
    reading: v.optional(photoReading),
    readingEditedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_propertyId_and_position", ["propertyId", "position"])
    .index("by_organizationId", ["organizationId"])
    .index("by_storageId", ["storageId"])
    .index("by_smallStorageId", ["smallStorageId"]),

  // ─── Newsletters ────────────────────────────────────────────────────
  newsletters: defineTable({
    organizationId: v.id("organizations"),
    name: v.string(),
    subject: v.string(),
    body: v.string(), // Rich text (HTML)
    blocks: v.optional(
      v.array(
        v.object({
          type: v.string(), // "featuredListings" | "marketStats" | "agentMessage" | "communitySpotlight" | "ctaButton" | "socialLinks" | "divider"
          content: v.optional(v.any()),
        })
      )
    ),
    recipientFilter: v.optional(
      v.union(v.literal("all"), v.literal("tags"), v.literal("manual"))
    ),
    recipientTags: v.optional(v.array(v.string())),
    recipientContactIds: v.optional(v.array(v.id("contacts"))),
    recipientCount: v.optional(v.number()),
    status: v.union(
      v.literal("draft"),
      v.literal("scheduled"),
      v.literal("sending"),
      v.literal("sent"),
      v.literal("failed")
    ),
    scheduledAt: v.optional(v.number()),
    sentAt: v.optional(v.number()),
    // When Send was pressed, or the scheduled time came; people added after it are not sent this one.
    sendStartedAt: v.optional(v.number()),
    // Who pressed Send or Schedule (their name and phone fill the agent fields), and where replies go, as it was then.
    sentBy: v.optional(v.string()),
    replyTo: v.optional(v.string()),
    // While sending: how far through the people it has got, and when it last took some (newsletters.claimPage).
    sendAfter: v.optional(v.number()),
    lastPageAt: v.optional(v.number()),
    // Emails the service refused, and emails it never answered for (they may or may not have gone).
    refused: v.optional(v.number()),
    unconfirmed: v.optional(v.number()),
    // Closed after it stopped part-way, and why: the rest were not sent, and it can carry on.
    stoppedEarly: v.optional(v.boolean()),
    // It went through everyone, and fewer were left to send to than were counted when it started.
    fewerLeft: v.optional(v.boolean()),
    // Tags it was going to that were removed while it was under way: they reach nobody, and say who it went to.
    removedTags: v.optional(v.array(v.string())),
    stopReason: v.optional(
      v.union(
        v.literal("stopped"), // by hand
        v.literal("busy"),
        v.literal("not_set_up"),
        v.literal("refused"),
        v.literal("no_answer"),
        v.literal("interrupted"),
        v.literal("not_ready"), // the unsubscribe link, the mailing address and so on (lib/marketingReady)
      ),
    ),
    // Why nothing was sent: no one chosen could get it, or the sending did not go through.
    failedReason: v.optional(
      v.union(
        v.literal("no_recipients"),
        v.literal("not_sent"),
        // Marketing email needs the unsubscribe link (set up on the server) and the workspace's mailing address.
        v.literal("link_not_set_up"),
        v.literal("no_mailing_address"),
        // Only on older ones: each address is checked by itself now, however many have stopped.
        v.literal("too_many_stops"),
        // The prepared email is longer than Gmail shows whole (lib/marketingEmail MAX_EMAIL_BYTES).
        v.literal("too_long"),
        // The email service (RESEND_API_KEY) is not set up on the server (lib/marketingReady emailServiceReady).
        v.literal("email_not_set_up"),
        // The product's own web address, which the unsubscribe link is on, is not set up (lib/marketingReady).
        v.literal("web_address_not_set_up"),
      ),
    ),
    stats: v.optional(
      v.object({
        sent: v.number(),
        opens: v.number(),
        clicks: v.number(),
        bounces: v.number(),
      })
    ),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_and_status", ["organizationId", "status"]) // the ones not sent yet, for a tag rename
    .index("by_status", ["status"])
    .index("by_status_and_scheduledAt", ["status", "scheduledAt"]) // the ones due now
    .index("by_organizationId_and_status_and_stoppedEarly", ["organizationId", "status", "stoppedEarly"]), // the ones that can carry on

  // ─── Feature Flags ─────────────────────────────────────────────────
  featureFlags: defineTable({
    name: v.string(),
    description: v.optional(v.string()),
    isEnabled: v.boolean(),
    scope: v.union(
      v.literal("global"),
      v.literal("tier"),
      v.literal("org"),
      v.literal("percentage")
    ),
    tiers: v.optional(
      v.array(
        v.union(
          v.literal("solo"),
          v.literal("team"),
          v.literal("brokerage")
        )
      )
    ),
    orgIds: v.optional(v.array(v.id("organizations"))),
    percentage: v.optional(v.number()),
  }).index("by_name", ["name"]),

  // ─── Verification Results ──────────────────────────────────────────
  verificationResults: defineTable({
    organizationId: v.id("organizations"),
    contactId: v.id("contacts"),
    field: v.union(
      v.literal("primaryEmail"),
      v.literal("spouseEmail"),
      v.literal("primaryPhone"),
      v.literal("spousePhone")
    ),
    value: v.string(), // The email or phone that was verified
    provider: v.union(
      v.literal("zerobounce"),
      v.literal("numverify"),
      v.literal("mock")
    ),
    status: v.union(
      v.literal("valid"),
      v.literal("invalid"),
      v.literal("catch_all"),
      v.literal("unknown"),
      v.literal("spamtrap"),
      v.literal("pending")
    ),
    lineType: v.optional(
      v.union(
        v.literal("mobile"),
        v.literal("landline"),
        v.literal("voip"),
        v.literal("unknown")
      )
    ),
    carrier: v.optional(v.string()),
    rawResponse: v.optional(v.any()),
    verifiedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_contactId", ["contactId"])
    .index("by_contactId_field", ["contactId", "field"]),

  // ─── LEEPA Property Records ────────────────────────────────────────
  propertyRecords: defineTable({
    organizationId: v.id("organizations"),
    parcelId: v.string(),
    ownerName: v.optional(v.string()),
    mailingAddress: v.optional(v.string()),
    propertyAddress: v.string(),
    subdivision: v.optional(v.string()),
    assessedValue: v.optional(v.number()),
    marketValue: v.optional(v.number()),
    yearBuilt: v.optional(v.number()),
    landUse: v.optional(v.string()),
    acreage: v.optional(v.number()),
    rawData: v.optional(v.any()),
    lastFetchedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_parcelId", ["parcelId"])
    .index("by_subdivision", ["subdivision"]),

  // ─── Social Posts ──────────────────────────────────────────────────
  socialPosts: defineTable({
    organizationId: v.id("organizations"),
    content: v.string(),
    platforms: v.array(
      v.union(
        v.literal("facebook"),
        v.literal("instagram"),
        v.literal("linkedin")
      )
    ),
    imageUrls: v.optional(v.array(v.string())),
    scheduledAt: v.optional(v.number()),
    publishedAt: v.optional(v.number()),
    status: v.union(
      v.literal("draft"),
      v.literal("scheduled"),
      v.literal("publishing"),
      v.literal("published"),
      v.literal("failed")
    ),
    errorMessage: v.optional(v.string()),
    platformResults: v.optional(v.any()), // Per-platform post IDs, errors
    engagement: v.optional(
      v.object({
        likes: v.optional(v.number()),
        comments: v.optional(v.number()),
        shares: v.optional(v.number()),
        clicks: v.optional(v.number()),
      })
    ),
    // Planned to be posted by hand (lib/plannedPosts): the calendar day, "YYYY-MM-DD", and the house it is about.
    plannedFor: v.optional(v.string()),
    propertyId: v.optional(v.id("properties")),
    // The property's own post its words were copied from, and what that said then.
    copiedFrom: v.optional(v.object({ occasion: socialOccasion, platform: socialPlatform, text: v.string() })),
    // "I posted it": the day they said, when they said it, and who (a Clerk user id).
    postedOn: v.optional(v.string()),
    postedAt: v.optional(v.number()),
    markedBy: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_status", ["status"])
    .index("by_organizationId_and_status_and_postedAt", ["organizationId", "status", "postedAt"])
    .index("by_scheduledAt", ["scheduledAt"]),

  // ─── Social Account Connections ────────────────────────────────────
  socialAccounts: defineTable({
    organizationId: v.id("organizations"),
    platform: v.union(
      v.literal("facebook"),
      v.literal("instagram"),
      v.literal("linkedin")
    ),
    accountName: v.string(),
    accountId: v.string(), // Platform-specific account/page ID
    accessToken: v.optional(v.string()), // Encrypted in production
    refreshToken: v.optional(v.string()),
    tokenExpiresAt: v.optional(v.number()),
    isConnected: v.boolean(),
    connectedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_platform", ["organizationId", "platform"]),

  // ─── Audience Segments ─────────────────────────────────────────────
  audienceSegments: defineTable({
    organizationId: v.id("organizations"),
    name: v.string(),
    description: v.optional(v.string()),
    filters: v.object({
      tags: v.optional(v.array(v.string())),
      minScore: v.optional(v.number()),
      maxScore: v.optional(v.number()),
      sources: v.optional(v.array(v.string())),
      lastActivityDays: v.optional(v.number()), // Active in last N days
      hasEmail: v.optional(v.boolean()),
      hasPhone: v.optional(v.boolean()),
    }),
    matchCount: v.optional(v.number()),
    lastExportedAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_organizationId", ["organizationId"]),

  // ─── Rate Limits ───────────────────────────────────────────────────
  rateLimits: defineTable({
    key: v.string(),
    timestamps: v.array(v.number()),
    expiresAt: v.number(),
  }).index("by_key", ["key"]),

  // ─── Email Sync Accounts ──────────────────────────────────────────
  emailSyncAccounts: defineTable({
    organizationId: v.id("organizations"),
    userId: v.id("users"),
    provider: v.union(v.literal("gmail"), v.literal("outlook")),
    emailAddress: v.string(),
    accessToken: v.optional(v.string()), // Encrypted in production
    refreshToken: v.optional(v.string()),
    tokenExpiresAt: v.optional(v.number()),
    isConnected: v.boolean(),
    syncEnabled: v.boolean(),
    syncMode: v.union(
      v.literal("all"),
      v.literal("contacts_only")
    ),
    lastSyncAt: v.optional(v.number()),
    lastSyncCursor: v.optional(v.string()), // Provider-specific sync token
    connectedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_userId", ["userId"])
    .index("by_provider", ["provider"]),

  // ─── Seller net sheets ────────────────────────────────────────────
  // One per property: the sale price and the costs the agent typed, all in whole cents (a percent line in
  // hundredths of a percent). Nothing in it is looked up or worked out from tax rates (convex/lib/netSheet.ts).
  sellerNetSheets: defineTable({
    organizationId: v.id("organizations"),
    propertyId: v.id("properties"),
    salePriceCents: v.optional(v.number()),
    lines: v.array(
      v.object({
        key: v.string(),
        label: v.string(),
        credit: v.boolean(),
        amountCents: v.optional(v.number()),
        percentHundredths: v.optional(v.number()),
        // A blank line the PDF prints as "not yet known, not included". Never kept once the line has a figure.
        showUnknown: v.optional(v.boolean()),
      }),
    ),
    // The offer the sale price (and the seller concessions line) were taken from, as the screen took them: termsAt
    // is the offer's updatedAt then. kept: the offer's price and concessions when the agent chose to keep these
    // figures after it changed (lib/netSheet priceFromStatus). Gone once the price is typed by hand. Never a row of
    // nets across offers.
    priceFrom: v.optional(
      v.object({
        offerId: v.id("propertyOffers"),
        label: v.string(),
        priceCents: v.number(),
        concessionsCents: v.optional(v.number()),
        termsAt: v.number(),
        kept: v.optional(v.object({ priceCents: v.number(), concessionsCents: v.optional(v.number()), at: v.number() })),
      }),
    ),
    // Where the Seller concessions line's figure came from, apart from the price's: an offer's concessions as
    // taken (termsAt is the offer's updatedAt then), kept only while the line holds exactly that amount. null: known
    // to be typed or none. Unset: a sheet saved before this was kept, so nothing is claimed either way. kept: the
    // agent kept this figure after the offer changed its concessions; the figure is theirs, said as "kept by you from".
    concessionsFrom: v.optional(
      v.union(
        v.object({
          offerId: v.id("propertyOffers"),
          label: v.string(),
          cents: v.number(),
          termsAt: v.number(),
          kept: v.optional(v.literal(true)),
        }),
        v.null(),
      ),
    ),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index("by_propertyId", ["propertyId"]),

  // ─── Offers on a property ─────────────────────────────────────────
  // Up to 12 per property, in the order the agent keeps them (position), never sorted by price. Every term as the
  // agent typed it, money in whole cents; nothing is ranked or worked out (convex/lib/offers.ts).
  propertyOffers: defineTable({
    organizationId: v.id("organizations"),
    propertyId: v.id("properties"),
    position: v.number(),
    label: v.string(),
    priceCents: v.number(),
    financing: v.optional(
      v.union(v.literal("cash"), v.literal("conventional"), v.literal("fha"), v.literal("va"), v.literal("usda"), v.literal("other")),
    ),
    financingOther: v.optional(v.string()),
    downPaymentCents: v.optional(v.number()),
    downPaymentPercentHundredths: v.optional(v.number()),
    earnestMoneyCents: v.optional(v.number()),
    closingDate: v.optional(v.string()),
    contingencies: v.object({
      inspection: v.boolean(),
      financing: v.boolean(),
      appraisal: v.boolean(),
      saleOfBuyersHome: v.boolean(),
    }),
    // The offer states it has none: never together with a contingency (kept only when true).
    noContingencies: v.optional(v.boolean()),
    otherContingencies: v.optional(v.string()),
    contingencyNotes: v.optional(v.string()),
    concessionsCents: v.optional(v.number()),
    escalationUpToCents: v.optional(v.number()),
    escalationByCents: v.optional(v.number()),
    escalationNotes: v.optional(v.string()),
    notes: v.optional(v.string()),
    // Withdrawn by the buyer: kept on file and on the screen, left off the seller's page unless ticked back on
    // (onSellerPage, kept only when true). Neither is a term: changing them never changes updatedAt.
    withdrawnAt: v.optional(v.number()),
    onSellerPage: v.optional(v.boolean()),
    // The last time it was withdrawn and then put back in: a private note on the agent's screen, never on the
    // seller's page. Not a term. onSellerPage: its tick while withdrawn, put back if this was a slip.
    backIn: v.optional(v.object({ withdrawnAt: v.number(), backAt: v.number(), onSellerPage: v.optional(v.boolean()) })),
    createdAt: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index("by_propertyId_and_position", ["propertyId", "position"]),

  // ─── Showings on a property ───────────────────────────────────────
  // Up to 300 per property (convex/lib/showings.ts). The date and time as the agent picked them, never converted. The
  // showing agent and brokerage are for the agent only; nothing about buyers, and no phone or email, is kept.
  propertyShowings: defineTable({
    organizationId: v.id("organizations"),
    propertyId: v.id("properties"),
    date: v.string(),
    time: v.string(),
    showingAgent: v.optional(v.string()),
    brokerage: v.optional(v.string()),
    interest: v.optional(v.union(v.literal("interested"), v.literal("notInterested"))),
    priceCameUp: v.boolean(),
    conditionCameUp: v.boolean(),
    feedback: v.optional(v.string()),
    followUp: v.boolean(),
    /** The agent left this showing off the seller update: kept on the showing, so every window and teammate sees it. */
    offSellerUpdate: v.optional(v.boolean()),
    createdAt: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  })
    .index("by_propertyId_and_date_and_time", ["propertyId", "date", "time"])
    // The showings still to get back to, across the workspace, oldest first: Today's list (today.followUps).
    .index("by_organizationId_and_followUp_and_date_and_time", ["organizationId", "followUp", "date", "time"]),

  // ─── Open house visitors on a property ─────────────────────────────
  // Typed in by the agent from the paper sign-in sheet (convex/openHouseVisits.ts), up to 500 per property. The
  // visitor's details live on the contact; a visit is only who came, to which property, on which day.
  openHouseVisits: defineTable({
    organizationId: v.id("organizations"),
    propertyId: v.id("properties"),
    contactId: v.id("contacts"),
    visitedOn: v.string(), // the open house date, "YYYY-MM-DD"
    sheetName: v.string(), // the name as written on the sheet (the contact may go by another)
    // The sheet's email or phone, kept only when it differed from the contact's when the visit was added. Shown
    // under the visitor while it still differs; never written to the contact by the program.
    sheetEmail: v.optional(v.string()),
    sheetPhone: v.optional(v.string()),
    // Signed in by the visitor on the online page (convex/openHouseSignIn.ts); unset: typed in from paper.
    source: v.optional(v.literal("online")),
    timeline: v.optional(v.string()),
    preApproved: v.optional(v.boolean()),
    // Someone already in the contacts ticked the marketing email or the texting box: kept here, never counted.
    emailTicked: v.optional(v.boolean()),
    smsTicked: v.optional(v.boolean()),
    // The contact holds the email or phone typed but goes by another name: the agent is to say who it was. Until
    // then sheetEmail and sheetPhone are exactly what was typed.
    askWho: v.optional(v.boolean()),
    // This online sign-in made the contact: only then do its ticks count (openHouseSignIn.followLatest).
    newContact: v.optional(v.literal(true)),
    // The filled-in form it last came from (random, made by the visitor's browser) and how many times that form had
    // been sent: what tells a later sending from an earlier one that arrives late. Never shown to anyone.
    formKey: v.optional(v.string()),
    formPress: v.optional(v.number()),
    enteredBy: v.string(), // the agent's Clerk user id, or "online"
    createdAt: v.number(),
  })
    .index("by_propertyId_and_visitedOn", ["propertyId", "visitedOn"])
    // A contact's own visits, newest first, for the contact's page (openHouseVisits.forContact).
    .index("by_contactId_and_visitedOn", ["contactId", "visitedOn"])
    // The workspace's recent open houses, for Today's follow-ups (today.followUps).
    .index("by_organizationId_and_visitedOn", ["organizationId", "visitedOn"]),

  // ─── Open houses the agent has followed up on ──────────────────────
  // One row per house and open house day the agent marked done on Today (today.ts); Undo deletes it. Only who came
  // that day is followed up on; nothing is sent.
  openHouseFollowUps: defineTable({
    organizationId: v.id("organizations"),
    propertyId: v.id("properties"),
    visitedOn: v.string(), // the open house date, "YYYY-MM-DD"
    doneAt: v.number(),
    doneBy: v.string(),
  }).index("by_organizationId_and_propertyId_and_visitedOn", ["organizationId", "propertyId", "visitedOn"]),

  // ─── Price changes on a property ──────────────────────────────────
  // Kept for the record (convex/propertyPrices.ts), up to 100 per property, never edited or deleted on their own: a
  // mistake is put right by another change. Money in whole cents; the property's own price stays in whole dollars.
  propertyPriceChanges: defineTable({
    organizationId: v.id("organizations"),
    propertyId: v.id("properties"),
    fromCents: v.number(),
    toCents: v.number(),
    at: v.number(),
    by: v.string(),
    /** Written from Price history for a price changed in Property info: when it really changed is not known. */
    recordedAfterwards: v.optional(v.boolean()),
    /** The reminders after this change the agent ticked as done (lib/priceChange PRICE_REMINDERS). */
    doneItems: v.optional(
      v.array(v.union(v.literal("flyer"), v.literal("pictures"), v.literal("reels"), v.literal("otherPosts"), v.literal("mls"))),
    ),
  }).index("by_propertyId_and_at", ["propertyId", "at"]),
});
