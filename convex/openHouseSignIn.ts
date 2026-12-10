import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import { agentDetails } from "./communications";
import { contactPhoneKey } from "./lib/contactMatchKeys";
import { OPEN_HOUSE_EMAIL_WORDING, recordEmailAgreement } from "./lib/emailConsent";
import {
  BUYING_TIMELINES,
  SIGN_INS_A_DAY_MAX,
  SIGN_INS_A_HOUSE_MAX,
  SIGN_INS_MANY,
  SIGN_IN_BUSY,
  SIGN_IN_CLOSED,
  SIGN_IN_FULL,
  SIGN_IN_OFTEN,
  cleanSignIn,
  firstSignInAlert,
  manySignInsAlert,
  signInOpen,
  signInProblems,
  timelineNote,
} from "./lib/openHouseSignIn";
import { OPEN_HOUSE_VISITS_MAX, isRealDate, sameName, utcDay, visitDateLabel } from "./lib/openHouseVisits";
import { OPEN_HOUSE_UNAVAILABLE_MESSAGE, submissionLimits, verifyPublicChallenge } from "./lib/publicForms";
import { recordSmsConsent } from "./lib/smsConsent";
import { addVisitorContact, differentEmail, differentPhone, holderNamed, holdersOf, likelierFirst, propertyIn, tickFirstHeld, visitsOf } from "./openHouseVisits";
import { generateShortCode } from "./qrcodes";
import { smsConsentDisclosure } from "../src/lib/sms-consent";

/**
 * Signing in online at an open house. A code belongs to one property and one open house day. What a visitor types on
 * the public page only ever adds to the list of visitors (openHouseVisits) and, for someone new, a contact: anyone can
 * type another person's name, email or number there, so a contact who is already known is never changed, nothing they
 * tick there counts for them, no stop is undone, and no campaign starts. The page is told nothing about who is known.
 */

const signInResult = v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() }));
type SignInResult = { ok: true } | { ok: false; message: string };

/**
 * The open house a code is for, while its workspace and its property are in use; null otherwise. A house that has
 * closed holds no open house. One under contract may (backup offers), and so may one not listed yet.
 */
export async function openHouseOf(ctx: QueryCtx | MutationCtx, code: string) {
  const row = await ctx.db.query("qrCodes").withIndex("by_code", (q) => q.eq("code", code)).unique();
  if (!row || row.type !== "openHouse" || !row.propertyId || !row.openHouseOn) return null;
  const org = await ctx.db.get(row.organizationId);
  const property = await ctx.db.get(row.propertyId);
  if (!org || org.status === "canceled" || !property || property.organizationId !== org._id) return null;
  if (property.archivedAt !== undefined || property.stage === "closed") return null;
  return { org, property, openHouseOn: row.openHouseOn, agentClerkUserId: row.agentClerkUserId, row };
}

/** What the public sign-in page shows. No ids, and nothing about who has signed in. */
export const page = query({
  args: { code: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      address: v.string(),
      openHouseOn: v.string(),
      /** "Saturday, December 12, 2026" */
      day: v.string(),
      /** Null when nobody in the workspace is known by a name for it. */
      agentName: v.union(v.string(), v.null()),
      company: v.string(),
      /** The words beside the two boxes, as they are stored with each agreement. */
      emailWording: v.string(),
      textingWording: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const found = await openHouseOf(ctx, args.code);
    if (!found) return null;
    const { org, property, openHouseOn, agentClerkUserId } = found;
    // Only someone still on the team is named, and never by the email they sign in with.
    const onTeam = agentClerkUserId ? await getOrgUser(ctx, org._id, agentClerkUserId) : null;
    const agent = onTeam ? await agentDetails(ctx, org, onTeam.clerkUserId) : {};
    return {
      address: property.address,
      openHouseOn,
      day: visitDateLabel(openHouseOn),
      agentName: agent.name && !agent.name.includes("@") ? agent.name : null,
      company: agent.brokerage ?? org.name,
      emailWording: OPEN_HOUSE_EMAIL_WORDING,
      textingWording: smsConsentDisclosure(org.name),
    };
  },
});

/** The workspace a code's sign-ins are counted under by the public route's limits; null: the link is unavailable. */
export const workspaceOf = internalQuery({
  args: { code: v.string() },
  returns: v.union(v.null(), v.id("organizations")),
  handler: async (ctx, args) => (await openHouseOf(ctx, args.code))?.org._id ?? null,
});

const typed = {
  code: v.string(),
  name: v.string(),
  email: v.string(),
  phone: v.string(),
  timeline: v.optional(v.string()),
  preApproved: v.optional(v.boolean()),
  emailTick: v.optional(v.boolean()),
  smsTick: v.optional(v.boolean()),
  pageUrl: v.optional(v.string()),
  userAgent: v.optional(v.string()),
};

/**
 * Internal: the only way in is the public route POST /public/open-house (http.ts), which applies the per-address limits
 * and the hidden box first. Checks what was typed and the bot check, then stores it.
 */
export const signIn = internalAction({
  args: { ...typed, challengeToken: v.optional(v.string()) },
  returns: signInResult,
  handler: async (ctx, { challengeToken, ...visitor }): Promise<SignInResult> => {
    const problem = Object.values(signInProblems(visitor))[0];
    if (problem) return { ok: false, message: problem };
    await verifyPublicChallenge(challengeToken, "open-house");
    return await ctx.runMutation(internal.openHouseSignIn.store, visitor);
  },
});

export const store = internalMutation({
  args: typed,
  returns: signInResult,
  handler: async (ctx, args): Promise<SignInResult> => {
    const found = await openHouseOf(ctx, args.code);
    if (!found) return { ok: false, message: OPEN_HOUSE_UNAVAILABLE_MESSAGE };
    const { org, property, openHouseOn, row } = found;
    const now = Date.now();
    if (!signInOpen(openHouseOn, now)) return { ok: false, message: SIGN_IN_CLOSED };
    const problem = Object.values(signInProblems(args))[0];
    if (problem) return { ok: false, message: problem };
    const clean = cleanSignIn(args);
    // The email and the phone each count, so neither can be used again and again beside a new one. Looked at before
    // anything is counted: one refused here uses up none of what the open house's other visitors have.
    const people = [clean.email, clean.phone && `phone:${contactPhoneKey(clean.phone) ?? clean.phone}`].filter((one) => !!one);
    for (const person of people) {
      if (!(await submissionLimits.check(ctx, "openHousePerson", { key: `${args.code}:${person}` })).ok) return { ok: false, message: SIGN_IN_OFTEN };
    }
    if (!(await submissionLimits.limit(ctx, "openHouseCode", { key: args.code })).ok) return { ok: false, message: SIGN_IN_BUSY };
    for (const person of people) await submissionLimits.limit(ctx, "openHousePerson", { key: `${args.code}:${person}` });

    // Full is said to everyone, someone already on the list too: it must not tell who is.
    const visits = await visitsOf(ctx, property._id);
    const today = visits.filter((visit) => visit.visitedOn === openHouseOn);
    const online = (some: typeof visits) => some.filter((visit) => visit.source === "online").length;
    if (visits.length >= OPEN_HOUSE_VISITS_MAX || online(visits) >= SIGN_INS_A_HOUSE_MAX || online(today) >= SIGN_INS_A_DAY_MAX) {
      return { ok: false, message: SIGN_IN_FULL };
    }

    // Who this is: the contact holding the email or phone under this very name. Under another name it may be someone
    // else (a couple or a family share one), so the visit is put with the likeliest holder and the agent is asked.
    const { holders } = await holdersOf(ctx, org._id, clean.email, clean.phone);
    const known = holderNamed(holders, clean.name);
    const asked = known ? null : (likelierFirst(holders, clean.name)[0]?.contact ?? null);

    // Signed in twice: one visit each, and the answer is the same as the first time.
    const twice = today.some((visit) =>
      known ? visit.contactId === known._id && !visit.askWho : asked !== null && visit.contactId === asked._id && sameName(visit.sheetName, clean.name),
    );
    if (twice) return { ok: true };

    const timeline = BUYING_TIMELINES.find((one) => one === args.timeline);
    const preApproved = args.preApproved === true;
    const holder = known ?? asked;
    const contactId =
      holder?._id ?? (await addVisitorContact(ctx, org._id, { ...clean, notes: timelineNote(timeline, preApproved) }, null));
    if (!holder) await newVisitor(ctx, org, contactId, clean, { ...args, timeline, preApproved }, property.address, now);

    const sheetEmail = asked ? clean.email : known ? differentEmail(clean.email, known) : null;
    const sheetPhone = asked ? clean.phone : known ? differentPhone(clean.phone, known) : null;
    await ctx.db.insert("openHouseVisits", {
      organizationId: org._id,
      propertyId: property._id,
      contactId,
      visitedOn: openHouseOn,
      sheetName: clean.name,
      ...(sheetEmail ? { sheetEmail } : {}),
      ...(sheetPhone ? { sheetPhone } : {}),
      source: "online",
      ...(timeline ? { timeline } : {}),
      ...(preApproved ? { preApproved } : {}),
      // A known contact's ticks are kept for the agent to see and never count.
      ...(holder && clean.email && args.emailTick ? { emailTicked: true } : {}),
      ...(holder && clean.phone && args.smsTick ? { smsTicked: true } : {}),
      ...(asked ? { askWho: true } : {}),
      enteredBy: "online",
      createdAt: now,
    });
    await tickFirstHeld(ctx, property, visits, openHouseOn, now);

    // One notification for each open house day, at its first online sign-in; and one more should there be a great many.
    // Counted on the day's own code, which never goes down: taking visitors off the list must not bring either again.
    const count = row.scanCount + 1;
    await ctx.db.patch(row._id, { scanCount: count });
    const message =
      count === 1 ? firstSignInAlert(property.address) : count === SIGN_INS_MANY ? manySignInsAlert(property.address, visitDateLabel(openHouseOn)) : null;
    if (message) await ctx.db.insert("alerts", { organizationId: org._id, type: "activity", message, isRead: false, createdAt: now });
    return { ok: true };
  },
});

/** What only a new contact gets from the page: their agreements, with the words they agreed to, and the activity. */
async function newVisitor(
  ctx: MutationCtx,
  org: Doc<"organizations">,
  contactId: Doc<"contacts">["_id"],
  clean: ReturnType<typeof cleanSignIn>,
  answers: { timeline?: string; preApproved: boolean; emailTick?: boolean; smsTick?: boolean; pageUrl?: string; userAgent?: string },
  address: string,
  now: number,
) {
  const { pageUrl, userAgent } = answers;
  if (clean.email && answers.emailTick) {
    await recordEmailAgreement(ctx, {
      organizationId: org._id,
      contactId,
      address: clean.email,
      source: "open_house_form",
      wording: OPEN_HOUSE_EMAIL_WORDING,
      pageUrl,
      userAgent,
    });
  }
  if (clean.phone && answers.smsTick) {
    await recordSmsConsent(ctx, { org, contactId, phone: clean.phone, source: "open_house", pageUrl, userAgent });
  }
  await ctx.db.insert("contactActivity", {
    organizationId: org._id,
    contactId,
    activityType: "open_house_visit",
    timestamp: now,
    metadata: {
      propertyAddress: address,
      buyingTimeline: answers.timeline,
      preApproved: answers.preApproved,
      marketingConsent: Boolean(clean.email && answers.emailTick),
    },
  });
}

/** The code of one open house's sign-in page, for anyone in the workspace; null when none was made. */
export const codeFor = query({
  args: { propertyId: v.id("properties"), openHouseOn: v.string() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    await propertyIn(ctx, org._id, args.propertyId);
    return (await codeRow(ctx, args.propertyId, args.openHouseOn))?.code ?? null;
  },
});

const codeRow = (ctx: QueryCtx | MutationCtx, propertyId: Doc<"properties">["_id"], openHouseOn: string) =>
  ctx.db
    .query("qrCodes")
    .withIndex("by_propertyId_and_openHouseOn", (q) => q.eq("propertyId", propertyId).eq("openHouseOn", openHouseOn))
    .first();

/** Makes the sign-in code for one open house, or gives the one it has: a sign already printed keeps working. */
export const makeCode = mutation({
  args: { propertyId: v.id("properties"), openHouseOn: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const property = await propertyIn(ctx, org._id, args.propertyId);
    // Before the code it may have: that one leads nowhere now (openHouseOf), so it is not to be printed again.
    if (property.archivedAt !== undefined) throw new Error("This property is archived.");
    if (property.stage === "closed") throw new Error("This property is closed, so it cannot have an open house.");
    const made = await codeRow(ctx, property._id, args.openHouseOn);
    if (made) return made.code;
    const now = Date.now();
    if (!isRealDate(args.openHouseOn)) throw new Error("Pick the date of the open house.");
    if (args.openHouseOn < utcDay(now - 12 * 3_600_000)) throw new Error("That open house day has passed.");
    if (args.openHouseOn > utcDay(now + 366 * 86_400_000)) throw new Error("Pick a day within the next year.");
    let code = generateShortCode();
    while (await ctx.db.query("qrCodes").withIndex("by_code", (q) => q.eq("code", code)).first()) code = generateShortCode();
    await ctx.db.insert("qrCodes", {
      organizationId: org._id,
      code,
      type: "openHouse",
      // The sign carries the page's own address, built from the web address of the day: never sent through /qr/.
      destinationUrl: "",
      // Here: how many sign-ins were kept with it (store), also those since taken off the list.
      scanCount: 0,
      propertyId: property._id,
      openHouseOn: args.openHouseOn,
      agentClerkUserId: identity.subject,
      createdAt: now,
    });
    return code;
  },
});
