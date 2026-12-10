import type { UserIdentity } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getOrgUser } from "../auth";
import { hasMinRole } from "./permissions";

type Org = Doc<"organizations">;

/**
 * What everyone in a workspace is sent about it: what their screens read, and the mailing address that is printed on
 * every email. A new field reaches nobody until it is added here. The ids of the workspace's accounts at other
 * companies, and the texting application, are never in this list.
 */
const FOR_EVERYONE = [
  "_id", "_creationTime", "name", "ownerId", "tier", "status", "trialEndsAt", "subscriptionCanceledAt", "createdAt",
  "subdomain", "customDomain", "customDomainVerified", "resendDomainVerified", "physicalAddress",
  "logoUrl", "primaryColor", "heroHeadline", "agentBio", "agentLicense", "agentBrokerage",
  "onboardingProgress", "onboardingStep", "onboardingCompletedAt",
] as const satisfies ReadonlyArray<keyof Org>;
/** What only the owner and admins are sent as well: the Billing page asks whether there is a Stripe account. */
const FOR_ADMINS = ["stripeCustomerId"] as const satisfies ReadonlyArray<keyof Org>;
/** What the platform's own list of workspaces shows. */
const FOR_PLATFORM_LIST = [
  "_id", "name", "subdomain", "tier", "status", "trialEndsAt", "customDomain", "customDomainVerified", "mlsConnections", "createdAt",
] as const satisfies ReadonlyArray<keyof Org>;
/**
 * What its page about one workspace shows as well. The texting application (a tax ID, a legal name, a home address and
 * a mobile number) is never here: only smsRegistration.get hands it on, and only to the owner and admins.
 */
const FOR_PLATFORM_DETAIL = ["clerkOrgId", "ownerId", "stripeCustomerId", "stripeSubscriptionId"] as const satisfies ReadonlyArray<keyof Org>;

function pick<T extends object, K extends keyof T>(from: T, keys: readonly K[]): Pick<T, K> {
  return Object.fromEntries(keys.filter((key) => from[key] !== undefined).map((key) => [key, from[key]])) as Pick<T, K>;
}

/** True for the workspace's owner and its admins. */
export async function managesWorkspace(ctx: QueryCtx | MutationCtx, { identity, org }: { identity: UserIdentity; org: Org }): Promise<boolean> {
  if (org.ownerId === identity.subject) return true;
  const member = await getOrgUser(ctx, org._id, identity.subject);
  return Boolean(member && hasMinRole(member.role, "admin"));
}

/** The workspace for one of its own people. Every query of theirs that returns the row returns it through this. */
export async function workspaceRowFor(
  ctx: QueryCtx | MutationCtx,
  found: { identity: UserIdentity; org: Org },
): Promise<Pick<Org, (typeof FOR_EVERYONE)[number] | (typeof FOR_ADMINS)[number]>> {
  return {
    ...pick(found.org, FOR_EVERYONE),
    ...((await managesWorkspace(ctx, found)) ? pick(found.org, FOR_ADMINS) : {}),
  };
}

/** A workspace as the platform's list shows it. */
export const platformListRow = (org: Org) => pick(org, FOR_PLATFORM_LIST);

/** A workspace as the platform's page about it shows it. */
export const platformDetailRow = (org: Org) => pick(org, [...FOR_PLATFORM_LIST, ...FOR_PLATFORM_DETAIL]);

/** A workspace's person as the platform's page about that workspace shows them. */
export const platformPerson = (user: Doc<"users">) => pick(user, ["_id", "name", "email", "role"]);
