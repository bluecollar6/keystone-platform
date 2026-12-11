import { v } from "convex/values";
import { internalMutation, mutation } from "./_generated/server";
import { getOrgUser, getWritableOrg } from "./auth";
import { bounceFor } from "./lib/emailBounce";

/** What the agent is told, once per contact and address, when a follow-up email waits for a bounced address. */
export const dripWaitingAlert = (name: string, address: string) =>
  `A follow-up email to ${name} is waiting: the last email to ${address} bounced. Correct the address on their page.`;

/**
 * Clear a hard-bounce mark by hand, once the person has confirmed the address
 * is theirs. Agents and above, on their own workspace's contacts. Kept as a
 * note on the contact, with who cleared it and when, in the contact's history.
 */
export const clear = mutation({
  args: { contactId: v.id("contacts"), address: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org, identity } = await getWritableOrg(ctx);
    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id || contact.deletedAt) throw new Error("Contact not found");
    const bounce = bounceFor(contact, args.address);
    if (!bounce) throw new Error("There is no bounce to clear for this address");
    const remaining = (contact.emailBounces ?? []).filter((entry) => entry.address !== bounce.address);
    await ctx.db.patch(contact._id, { emailBounces: remaining.length ? remaining : undefined });
    const member = await getOrgUser(ctx, org._id, identity.subject);
    const who = member?.name?.trim() || identity.name?.trim() || "A team member";
    await ctx.db.insert("communications", {
      organizationId: org._id,
      contactId: contact._id,
      channel: "note",
      direction: "outbound",
      body: `${who} cleared the bounce on ${bounce.address}: ${contact.primaryName} confirmed it is their address.`,
      createdAt: Date.now(),
    });
    return null;
  },
});

/**
 * A drip email step was held because its address hard-bounced. Tell the agent
 * once per contact and address: the bounce entry remembers it was told, so
 * the daily drip run does not raise it again. A new bounce mark (after the
 * address was changed or cleared) can raise it again.
 */
export const alertDripWaiting = internalMutation({
  args: { contactId: v.id("contacts"), address: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const contact = await ctx.db.get(args.contactId);
    if (!contact) return false;
    const bounce = bounceFor(contact, args.address);
    if (!bounce || bounce.dripAlerted) return false;
    await ctx.db.insert("alerts", {
      organizationId: contact.organizationId,
      contactId: contact._id,
      type: "system",
      message: dripWaitingAlert(contact.primaryName, bounce.address),
      isRead: false,
      createdAt: Date.now(),
    });
    await ctx.db.patch(contact._id, {
      emailBounces: (contact.emailBounces ?? []).map((entry) =>
        entry.address === bounce.address ? { ...entry, dripAlerted: true } : entry,
      ),
    });
    return true;
  },
});
