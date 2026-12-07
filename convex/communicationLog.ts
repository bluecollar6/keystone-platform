import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";
import { markContacted } from "./lib/lastContacted";

/**
 * Log a phone call manually.
 */
export const logCall = mutation({
  args: {
    contactId: v.id("contacts"),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    body: v.optional(v.string()), // Call notes
    callDate: v.optional(v.number()), // Defaults to now
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }

    const createdAt = args.callDate ?? Date.now();
    const id = await ctx.db.insert("communications", {
      organizationId: org._id,
      contactId: args.contactId,
      channel: "call",
      direction: args.direction,
      body: args.body,
      status: "delivered",
      createdAt,
    });
    await markContacted(ctx, org._id, args.contactId, createdAt);
    return id;
  },
});

/**
 * Add a note to a contact.
 */
export const addNote = mutation({
  args: {
    contactId: v.id("contacts"),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    const contact = await ctx.db.get(args.contactId);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }

    return await ctx.db.insert("communications", {
      organizationId: org._id,
      contactId: args.contactId,
      channel: "note",
      direction: "outbound",
      body: args.body,
      createdAt: Date.now(),
    });
  },
});

/**
 * List communications with optional filtering.
 */
export const listFiltered = query({
  args: {
    contactId: v.id("contacts"),
    channel: v.optional(
      v.union(
        v.literal("email"),
        v.literal("sms"),
        v.literal("call"),
        v.literal("note")
      )
    ),
    direction: v.optional(
      v.union(v.literal("inbound"), v.literal("outbound"))
    ),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let comms = await ctx.db
      .query("communications")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .collect();

    // Verify org scoping
    comms = comms.filter((c) => c.organizationId === org._id);

    // Filter by channel
    if (args.channel) {
      comms = comms.filter((c) => c.channel === args.channel);
    }

    // Filter by direction
    if (args.direction) {
      comms = comms.filter((c) => c.direction === args.direction);
    }

    // Search in subject + body
    if (args.search) {
      const term = args.search.toLowerCase();
      comms = comms.filter(
        (c) =>
          (c.subject?.toLowerCase().includes(term) ?? false) ||
          (c.body?.toLowerCase().includes(term) ?? false)
      );
    }

    // Sort by createdAt descending (newest first)
    comms.sort((a, b) => b.createdAt - a.createdAt);

    return comms;
  },
});
