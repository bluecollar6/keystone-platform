import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { incrementUsage } from "./communications";
import {
  agentMayAsk,
  cleanAddress,
  personMayRestart,
  readAddress,
  recordLinkRestart,
  recordLinkStop,
  standing,
} from "./lib/emailOptOut";
import { submissionLimits } from "./lib/publicForms";
import {
  AGAIN_AGENT_MS,
  AGAIN_PERSON_MS,
  linkKeysFromEnv,
  maskAddress,
  signAgain,
  verifyAgain,
  verifyUnsubscribe,
  type LinkKeys,
  type UnsubscribeClaim,
} from "./lib/unsubscribeToken";
import { AGAIN_NOT_SENT_MESSAGE, emailServiceReady, linkBaseUrl } from "./lib/marketingReady";
import { logger } from "./lib/logger";

/**
 * The public side of the unsubscribe link. No one signs in: the signed token
 * in the link is the only key, it is verified before anything is read, and it
 * names the contact, so the workspace always comes from the token, never from
 * the page's address. Opening a page changes nothing; only a button press (or
 * the mail service's one-click POST) stops or restarts anyone. A stop belongs
 * to the address the email went to, and is kept with that address
 * (lib/emailOptOut emailAddressDecisions), whether or not a contact holds it now.
 */

/** Bound on the contact's sent emails read to find which address an older link went to. */
const SENT_ROWS_READ = 50;
/** Bound on the members read to find the workspace's own contact email. */
const MEMBERS_READ = 50;

const nullableEmail = v.union(v.string(), v.null());
const pageState = v.union(
  v.object({ state: v.literal("invalid") }),
  v.object({ state: v.literal("moved"), orgName: v.string(), contactEmail: nullableEmail }),
  v.object({ state: v.literal("subscribed"), orgName: v.string(), address: v.string() }),
  // `againWorks`: "Email me again" can work on this server now (the email service and the bot check are set up).
  v.object({ state: v.literal("unsubscribed"), orgName: v.string(), address: v.string(), canAskAgain: v.boolean(), againWorks: v.boolean() }),
  // A stop the person did not make stands (the agent's, or one from before records were kept). `linkOnTop`: the
  // person's own link stop stands as well, so only a confirmation from them (asked for by the agent) lifts both.
  v.object({
    state: v.literal("agent"),
    orgName: v.string(),
    address: v.string(),
    linkOnTop: v.boolean(),
    contactEmail: nullableEmail,
  }),
  // `fromThisAddress`: the complaint was made at this main address (not at an address the contact had before).
  v.object({ state: v.literal("spam"), orgName: v.string(), address: v.string(), fromThisAddress: v.boolean() }),
);

/** The workspace's own contact email (the owner's, as {{agentEmail}}), offered on dead ends; null when none is on file. */
async function workspaceEmail(ctx: QueryCtx, organizationId: Id<"organizations">): Promise<string | null> {
  const members = await ctx.db
    .query("users")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))
    .take(MEMBERS_READ);
  const owner = members.find((member) => member.role === "owner") ?? members[0];
  const email = owner?.email?.trim();
  return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** The contact a verified token names, or null for any token that does not verify (malformed ids included). */
async function contactForToken(ctx: QueryCtx, token: string, keys: LinkKeys | null) {
  const claim = await verifyUnsubscribe(keys, token);
  if (!claim) return null;
  const contactId = ctx.db.normalizeId("contacts", claim.contactId);
  const contact = contactId ? await ctx.db.get(contactId) : null;
  if (!contact) return null;
  const org = await ctx.db.get(contact.organizationId);
  if (!org) return null;
  return { claim, contact, org, matches: await claim.matchesAddress(contact.primaryEmail) };
}

/**
 * A link for an address the contact no longer has: the address it was sent
 * to, from the contact's own sent emails (bounded), the one the token's keyed
 * check matches. Null when none matches.
 */
async function sentAddress(ctx: QueryCtx, contact: Doc<"contacts">, claim: UnsubscribeClaim): Promise<string | null> {
  const rows = await ctx.db
    .query("communications")
    .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
    .order("desc")
    .take(SENT_ROWS_READ);
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.organizationId !== contact.organizationId || row.channel !== "email" || row.direction !== "outbound") continue;
    const address = row.toEmail?.trim().toLowerCase();
    if (!address || seen.has(address)) continue;
    seen.add(address);
    if (await claim.matchesAddress(address)) return address;
  }
  return null;
}

/** Whether "Email me again" can work on this server: the confirmation email can be sent and the bot check verified. */
function againWorks(): boolean {
  return emailServiceReady() && Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
}

/** What the page shows for an address a link went to that its contact no longer has: read from the address's decisions. */
async function addressState(ctx: QueryCtx, org: Doc<"organizations">, address: string) {
  const read = await readAddress(ctx, org._id, address);
  const orgName = org.name;
  const masked = maskAddress(address);
  if (!read?.stopped) return { state: "subscribed" as const, orgName, address: masked };
  if (read.personHold === "spam") return { state: "spam" as const, orgName, address: masked, fromThisAddress: true };
  if (read.personHold === "link") return { state: "unsubscribed" as const, orgName, address: masked, canAskAgain: false, againWorks: againWorks() };
  return { state: "agent" as const, orgName, address: masked, linkOnTop: false, contactEmail: await workspaceEmail(ctx, org._id) };
}

/** What the page shows for this contact now, and who can change it. */
async function stateFor(ctx: QueryCtx, contact: Doc<"contacts">, org: Doc<"organizations">) {
  const orgName = org.name;
  const address = maskAddress(contact.primaryEmail ?? "");
  if (!contact.unsubscribed) return { state: "subscribed" as const, orgName, address };
  const state = await standing(ctx, contact);
  if (state.lock === "spam") {
    // "You reported" only when the complaint was made at this main address.
    const fromThisAddress = state.main?.personHold === "spam";
    return { state: "spam" as const, orgName, address, fromThisAddress };
  }
  if (personMayRestart(contact, state)) return { state: "unsubscribed" as const, orgName, address, canAskAgain: true, againWorks: againWorks() };
  if (state.lock === "link" && !state.otherStop) return { state: "unsubscribed" as const, orgName, address, canAskAgain: false, againWorks: againWorks() };
  return {
    state: "agent" as const,
    orgName,
    address,
    linkOnTop: state.lock === "link",
    contactEmail: await workspaceEmail(ctx, org._id),
  };
}

/** The unsubscribe page: who is unsubscribing from whom, and where things stand. Reads only. */
export const lookup = query({
  args: { token: v.string() },
  returns: pageState,
  handler: async (ctx, args) => {
    const keys = await linkKeysFromEnv();
    const found = await contactForToken(ctx, args.token, keys);
    if (!found) return { state: "invalid" as const };
    if (!found.matches) {
      const address = await sentAddress(ctx, found.contact, found.claim);
      if (address) return await addressState(ctx, found.org, address);
      return { state: "moved" as const, orgName: found.org.name, contactEmail: await workspaceEmail(ctx, found.org._id) };
    }
    return await stateFor(ctx, found.contact, found.org);
  },
});

/**
 * Stop marketing emails for the address a valid link was sent to: the named
 * contact's main email, or else the address an earlier email to it went to
 * (its own sent emails). That address is stopped whether or not any contact
 * holds it now, with every contact at it; the named contact only when it still
 * has it. If the address cannot be found, nothing changes ("moved"). Never
 * refused for a valid link: past the per-link limit, nothing more is written
 * once the stop is seen to stand, and it is written if it does not, so
 * "stopped" is always true.
 */
async function stopFor(ctx: MutationCtx, token: string): Promise<"stopped" | "moved" | "invalid"> {
  const keys = await linkKeysFromEnv();
  const found = await contactForToken(ctx, token, keys);
  if (!found) return "invalid";
  const address = found.matches ? cleanAddress(found.contact.primaryEmail) : await sentAddress(ctx, found.contact, found.claim);
  if (!address) return "moved";
  const limit = await submissionLimits.limit(ctx, "unsubscribeToken", { key: token });
  if (!limit.ok) {
    const read = await readAddress(ctx, found.org._id, address);
    if (read?.personHold && (!found.matches || found.contact.unsubscribed)) return "stopped";
  }
  await recordLinkStop(ctx, found.contact, address);
  return "stopped";
}

/** The page's Unsubscribe button. */
export const stop = mutation({
  args: { token: v.string() },
  returns: v.union(v.literal("stopped"), v.literal("moved"), v.literal("invalid")),
  handler: async (ctx, args) => await stopFor(ctx, args.token),
});

/** The one-click POST from a mail service (RFC 8058), through the HTTP endpoint. */
export const oneClickStop = internalMutation({
  args: { token: v.string() },
  returns: v.union(v.literal("stopped"), v.literal("moved"), v.literal("invalid")),
  handler: async (ctx, args) => await stopFor(ctx, args.token),
});

/** Counts a request whose link failed verification against its IP; false once that IP is over the limit. */
export const limitBadLink = internalMutation({
  args: { ip: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => (await submissionLimits.limit(ctx, "unsubscribeBadLinkIp", { key: args.ip })).ok,
});

/** Where a valid link's page is, for the endpoint's GET (which only redirects). Null for a link that does not verify. */
export const pageUrlFor = internalQuery({
  args: { token: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const found = await contactForToken(ctx, args.token, await linkKeysFromEnv());
    return found ? `${linkBaseUrl(found.org)}/unsubscribe/${args.token}` : null;
  },
});

/**
 * "Email me again", after the bot check (in unsubscribeActions.requestAgain):
 * only when every stop standing is one the person made, for the address still
 * on file, at most once an hour and three times a day per address. Makes the
 * confirmation link (bound to the contact's newest record) and counts the
 * email toward the workspace's usage. Returns what to send.
 */
export const prepareAgain = internalMutation({
  args: { token: v.string() },
  returns: v.union(
    v.object({ ok: v.literal(false), message: v.string() }),
    v.object({
      ok: v.literal(true),
      to: v.string(),
      organizationId: v.id("organizations"),
      contactId: v.id("contacts"),
      againToken: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const keys = await linkKeysFromEnv();
    const found = await contactForToken(ctx, args.token, keys);
    if (!found || !keys) return { ok: false as const, message: "This link is not complete. Nothing was changed." };
    if (!found.matches) return { ok: false as const, message: "This link is for an address that is no longer on file. Nothing was changed." };
    const state = await standing(ctx, found.contact);
    if (!personMayRestart(found.contact, state) || !state.newest || !found.contact.primaryEmail) {
      return { ok: false as const, message: "Emails to this address cannot be switched back on from here." };
    }
    // Before the hourly limit is used or the email counted: with no email service it could never go, and a
    // retry must not then be told a link was sent recently.
    if (!emailServiceReady()) {
      logger.error(`"Email me again" for contact ${found.contact._id} refused: the email service is not set up (RESEND_API_KEY)`);
      return { ok: false as const, message: AGAIN_NOT_SENT_MESSAGE };
    }
    const address = found.contact.primaryEmail.trim().toLowerCase();
    const key = `${found.org._id}:${address}`;
    const hour = await submissionLimits.limit(ctx, "emailAgainHour", { key });
    const day = hour.ok ? await submissionLimits.limit(ctx, "emailAgainDay", { key }) : hour;
    if (!hour.ok || !day.ok) {
      return { ok: false as const, message: "A link was sent to this address recently. Check that inbox, or try again later." };
    }
    await incrementUsage(ctx.db, found.org._id, "email", 1);
    const againToken = await signAgain(keys, {
      kind: "person",
      contactId: found.contact._id,
      stopId: state.newest._id,
      address,
      expiresAt: Date.now() + AGAIN_PERSON_MS,
    });
    return { ok: true as const, to: address, organizationId: found.org._id, contactId: found.contact._id, againToken };
  },
});

const againState = v.union(
  v.object({ state: v.literal("invalid") }),
  v.object({ state: v.literal("expired"), orgName: v.string() }),
  v.object({ state: v.literal("moved"), orgName: v.string() }),
  // Already used, or the emails were changed since the link was sent.
  v.object({ state: v.literal("used"), orgName: v.string() }),
  v.object({ state: v.literal("ready"), orgName: v.string(), address: v.string() }),
);

/**
 * The "email me again" link's contact, checked: still valid, still the same
 * address, nothing changed since it was sent (the contact's newest record, and
 * no newer decision about the address), and its kind
 * may lift what stands: the person's own link only the stops they made; the
 * agent's "Ask them to confirm" also the agent's own stop.
 */
async function againFor(ctx: QueryCtx, token: string, keys: LinkKeys | null) {
  const claim = await verifyAgain(keys, token);
  if (!claim) return { state: "invalid" as const };
  const contactId = ctx.db.normalizeId("contacts", claim.contactId);
  const contact = contactId ? await ctx.db.get(contactId) : null;
  const org = contact ? await ctx.db.get(contact.organizationId) : null;
  if (!contact || !org) return { state: "invalid" as const };
  if (Date.now() > claim.expiresAt) return { state: "expired" as const, orgName: org.name };
  if (!(await claim.matchesAddress(contact.primaryEmail))) return { state: "moved" as const, orgName: org.name };
  const state = await standing(ctx, contact);
  const allowed = claim.kind === "person" ? personMayRestart(contact, state) : agentMayAsk(contact, state);
  // When the link was made: its expiry less its kind's lifetime.
  const issuedAt = claim.expiresAt - (claim.kind === "agent" ? AGAIN_AGENT_MS : AGAIN_PERSON_MS);
  const changed = state.newest?._id !== claim.stopId || (state.main?.newestAt ?? 0) > issuedAt;
  if (!allowed || changed) return { state: "used" as const, orgName: org.name };
  return { state: "ready" as const, orgName: org.name, address: maskAddress(contact.primaryEmail ?? ""), contact, kind: claim.kind };
}

/** The "email me again" page. Reads only: opening it changes nothing. */
export const lookupAgain = query({
  args: { token: v.string() },
  returns: againState,
  handler: async (ctx, args) => {
    const found = await againFor(ctx, args.token, await linkKeysFromEnv());
    return found.state === "ready" ? { state: "ready" as const, orgName: found.orgName, address: found.address } : found;
  },
});

/** The person presses "Email me again" on that page: the stops that link may lift are lifted, for this address. */
export const confirmAgain = mutation({
  args: { token: v.string() },
  returns: v.union(v.literal("restarted"), v.literal("invalid"), v.literal("expired"), v.literal("moved"), v.literal("used")),
  handler: async (ctx, args) => {
    const keys = await linkKeysFromEnv();
    const found = await againFor(ctx, args.token, keys);
    if (found.state !== "ready") return found.state;
    const restarted = await recordLinkRestart(ctx, found.contact, found.kind);
    logger.info(`Emails switched back on by the person for contact ${found.contact._id} (${restarted} contact(s), ${found.kind} link)`);
    return "restarted";
  },
});

/** The workspace's name and sending details, for the confirmation email. */
export const orgForEmail = internalQuery({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => await ctx.db.get(args.organizationId),
});
