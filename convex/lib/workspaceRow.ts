import type { UserIdentity } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getOrgUser } from "../auth";
import { hasMinRole } from "./permissions";

/** The workspace's accounts at the payment and texting companies. Nobody but the owner and admins has a use for them. */
const ACCOUNT_IDS = ["stripeCustomerId", "stripeSubscriptionId", "twilioSubAccountSid", "twilioPhoneSid"] as const;

/**
 * A workspace's row as it may leave the server. The texting application (a tax ID, a legal name, a home address and
 * a mobile number) is left out: only smsRegistration.get hands it on, and only to the owner and admins. Every query
 * that returns the row returns it through this, or through workspaceRowFor when it goes to the workspace's own people.
 */
export function workspaceRow(org: Doc<"organizations">): Omit<Doc<"organizations">, "smsRegistration"> {
  const row = { ...org };
  delete row.smsRegistration;
  return row;
}

/** The row for one of the workspace's own people: the account ids above only for the owner and admins. */
export async function workspaceRowFor(
  ctx: QueryCtx | MutationCtx,
  { identity, org }: { identity: UserIdentity; org: Doc<"organizations"> },
) {
  const row = workspaceRow(org);
  if (org.ownerId === identity.subject) return row;
  const member = await getOrgUser(ctx, org._id, identity.subject);
  if (!member || !hasMinRole(member.role, "admin")) for (const id of ACCOUNT_IDS) delete row[id];
  return row;
}
