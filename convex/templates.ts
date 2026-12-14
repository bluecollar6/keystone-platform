import { query, mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getAuthenticatedOrg, getOrgUser, getWritableOrg } from "./auth";
import { agentDetails } from "./communications";
import { canEdit } from "./lib/permissions";
import { styleOf } from "./personalize";
import { isGone } from "./lib/campaignEligibility";
import { refuseOtherWorkspace } from "./lib/otherWorkspace";
import { fillMergeFields, MERGE_FIELD_SAMPLES, refuseUnknownMergeFields, unknownMergeFields } from "./lib/mergeFields";
import {
  CAMPAIGNS_READ,
  TEMPLATE_CHANGED_WHILE_SAVING,
  TEMPLATES_MAX,
  templateProblem,
  templateVersion,
  usedInWords,
} from "./lib/templateText";

// With bodies capped at 50,000 bytes, reading all TEMPLATES_MAX (100) templates is at most about 5 MB (Convex allows
// 16 MiB a call).
export { CAMPAIGNS_READ, TEMPLATES_MAX };

/**
 * Supported template variables and their sample values for preview (the one
 * list, in convex/lib/mergeFields.ts, shared with the preview in the browser).
 */
export const TEMPLATE_VARIABLES = MERGE_FIELD_SAMPLES;

/**
 * The merge fields for one person, as drips and newsletters fill them: the
 * contact's names, the agent's (the workspace owner's) details, and the company.
 */
export function mergeFields(
  contact: { primaryName: string; spouseName?: string },
  agent: { name?: string; phone?: string; email?: string } | null | undefined,
  org: { name: string },
): Record<string, string> {
  return {
    "{{firstName}}": contact.primaryName.split(" ")[0] ?? "",
    "{{lastName}}": contact.primaryName.split(" ").slice(1).join(" ") ?? "",
    "{{spouseName}}": contact.spouseName ?? "",
    "{{agentName}}": agent?.name ?? org.name,
    "{{agentPhone}}": agent?.phone ?? "",
    "{{agentEmail}}": agent?.email ?? "",
    "{{companyName}}": org.name,
  };
}

/**
 * How {{agentName}} stands, for a preview to say so. `nameMissing`: nobody saved one, so the workspace's name stands for
 * it. `nameIsWorkspace`: the one on the team record is the workspace's own name. That may be right (an agent whose
 * workspace carries their name), or come from being let in before answering "Your name"; saved in Personalize, it is right.
 */
export async function nameStands(ctx: QueryCtx, org: Doc<"organizations">, clerkUserId: string, name: string | undefined) {
  const same = name !== undefined && name === org.name.trim();
  return {
    nameMissing: !name,
    nameIsWorkspace: same && !(await styleOf(ctx, org._id, clerkUserId))?.name?.trim(),
  };
}

/**
 * Replace template variables with actual contact/org data, in one pass (text
 * that was put in is never read again). For an HTML body ("html") every value
 * is escaped, so a name can never become a link or markup; for a subject or a
 * text message ("text") it goes in as it is. A field we cannot fill is left as
 * typed: sends refuse those first (unknownMergeFields).
 */
export function substituteVariables(
  text: string,
  data: Record<string, string>,
  as: "html" | "text",
): string {
  return fillMergeFields(text, data, as);
}

/**
 * The campaigns using each template, by name, from one bounded read of the workspace's campaigns (at most 501 small
 * rows). `complete` is false when the workspace has more campaigns than were read.
 */
async function campaignsByTemplate(ctx: QueryCtx | MutationCtx, organizationId: Id<"organizations">) {
  const campaigns = await ctx.db
    .query("dripCampaigns")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))
    .take(CAMPAIGNS_READ + 1);
  const used = new Map<string, string[]>();
  for (const campaign of campaigns.slice(0, CAMPAIGNS_READ)) {
    if (isGone(campaign)) continue;
    for (const templateId of new Set(campaign.steps.map((step) => step.templateId))) {
      used.set(templateId, [...(used.get(templateId) ?? []), campaign.name]);
    }
  }
  return { used, complete: campaigns.length <= CAMPAIGNS_READ };
}

/**
 * The campaigns that use one template, every one of them (a delete must never miss one), but not one being deleted:
 * nobody can open it to change it. Should that delete stop, turning the campaign on refuses the missing template.
 */
async function campaignsUsing(ctx: MutationCtx, organizationId: Id<"organizations">, templateId: Id<"emailTemplates">) {
  const names: string[] = [];
  for await (const campaign of ctx.db
    .query("dripCampaigns")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))) {
    if (!isGone(campaign) && campaign.steps.some((step) => step.templateId === templateId)) names.push(campaign.name);
  }
  return names;
}

/**
 * The workspace's email templates, newest first, without their bodies (no list shows them): each with the names of
 * the campaigns that use it (so the screen can say why one cannot be deleted before anyone tries) and the merge
 * fields it uses that cannot be filled in (so Campaigns can say which steps wait). `full` says no more can be added;
 * `usedInComplete` is false when there were more campaigns than were read. `category` still filters, for older callers.
 */
export const list = query({
  args: {
    category: v.optional(
      v.union(
        v.literal("drip"),
        v.literal("newsletter"),
        v.literal("alert"),
        v.literal("general")
      )
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const kept = await ctx.db
      .query("emailTemplates")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .order("desc")
      .take(TEMPLATES_MAX + 1);
    // More than the most there can be only with data from before the limit: the newest are listed, and `more` says so.
    const shown = kept.slice(0, TEMPLATES_MAX);
    const templates = args.category ? shown.filter((t) => t.category === args.category) : shown;

    const { used, complete } = await campaignsByTemplate(ctx, org._id);
    return {
      templates: templates.map((template) => ({
        _id: template._id,
        _creationTime: template._creationTime,
        name: template.name,
        subject: template.subject,
        createdAt: template.createdAt,
        usedIn: used.get(template._id) ?? [],
        cannotFill: unknownMergeFields(template.subject, template.body),
      })),
      full: kept.length >= TEMPLATES_MAX,
      more: kept.length > TEMPLATES_MAX,
      usedInComplete: complete,
    };
  },
});

/**
 * Get a single template by ID.
 */
export const get = query({
  args: { id: v.id("emailTemplates") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const template = await ctx.db.get(args.id);
    if (!template || template.organizationId !== org._id) return null;
    return template;
  },
});

/**
 * Who a campaign's emails are signed by: the workspace's owner, named as in the email window on a contact's page and in
 * newsletters (communications.agentDetails: Personalize first, then their team record). The daily send and the template
 * preview both use this one. Never a teammate in the owner's place: what the owner has not filled in stays out, and
 * the workspace's name stands for theirs (mergeFields).
 */
export async function campaignAgent(
  ctx: QueryCtx,
  org: Doc<"organizations">,
): Promise<{ clerkUserId: string; name?: string; phone?: string; email?: string }> {
  return { clerkUserId: org.ownerId, ...(await agentDetails(ctx, org, org.ownerId)) };
}

/**
 * The agent's and the company's fields exactly as a campaign fills them (campaignAgent), so the template preview signs
 * off with their real name and phone. One nobody has filled in is "".
 *
 * Someone who may not edit is never given the phone or the email (the team list does not give them either): those come
 * back "" and `withheld` says which ones the sent email does carry. `signInEmail`: the email that goes out is the one
 * the owner signs in with, because Personalize has none; `own` is whether that is the person asking. `mailingAddress`
 * is the one printed under every campaign email, or null.
 */
export const previewAgent = query({
  args: {},
  returns: v.object({
    agentName: v.string(),
    agentPhone: v.string(),
    agentEmail: v.string(),
    companyName: v.string(),
    withheld: v.object({ phone: v.boolean(), email: v.boolean() }),
    signInEmail: v.boolean(),
    own: v.boolean(),
    nameMissing: v.boolean(),
    nameIsWorkspace: v.boolean(),
    mailingAddress: v.union(v.string(), v.null()),
  }),
  handler: async (ctx) => {
    const { identity, org } = await getAuthenticatedOrg(ctx);
    const member = await getOrgUser(ctx, org._id, identity.subject);
    const edits = org.ownerId === identity.subject || Boolean(member && canEdit(member.role));
    const agent = await campaignAgent(ctx, org);
    const fields = mergeFields({ primaryName: "" }, agent, org);
    const phone = fields["{{agentPhone}}"];
    const email = fields["{{agentEmail}}"];
    const saved = email ? (await styleOf(ctx, org._id, agent.clerkUserId))?.email?.trim() : undefined;
    return {
      agentName: fields["{{agentName}}"],
      agentPhone: edits ? phone : "",
      agentEmail: edits ? email : "",
      companyName: fields["{{companyName}}"],
      withheld: { phone: !edits && phone !== "", email: !edits && email !== "" },
      signInEmail: edits && email !== "" && saved !== email,
      own: agent.clerkUserId === identity.subject,
      ...(await nameStands(ctx, org, agent.clerkUserId, agent.name)),
      mailingAddress: org.physicalAddress?.trim() || null,
    };
  },
});

/**
 * Create a new email template.
 */
export const create = mutation({
  args: {
    name: v.string(),
    subject: v.string(),
    body: v.string(),
    category: v.optional(
      v.union(
        v.literal("drip"),
        v.literal("newsletter"),
        v.literal("alert"),
        v.literal("general")
      )
    ),
    variables: v.optional(v.array(v.string())),
    /** The workspace the form was opened in: refused when another one is signed in to now. */
    workspace: v.optional(v.id("organizations")),
  },
  handler: async (ctx, args) => {
    if (args.workspace !== undefined) refuseOtherWorkspace((await getAuthenticatedOrg(ctx)).org._id, args.workspace);
    const { org } = await getWritableOrg(ctx);
    refuseProblems({ name: args.name, subject: args.subject, body: args.body });
    // A field nothing can fill would stop every drip step that uses this template, so it is refused here.
    refuseUnknownMergeFields(args.subject, args.body);
    const kept = await ctx.db
      .query("emailTemplates")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .take(TEMPLATES_MAX);
    if (kept.length >= TEMPLATES_MAX) throw new Error(`You have ${TEMPLATES_MAX} templates, the most there can be. Delete one you no longer use first.`);

    return await ctx.db.insert("emailTemplates", {
      organizationId: org._id,
      name: args.name.trim(),
      subject: args.subject.trim(),
      body: args.body,
      category: args.category,
      variables: args.variables,
      createdAt: Date.now(),
    });
  },
});

/**
 * Update an existing email template.
 */
export const update = mutation({
  args: {
    id: v.id("emailTemplates"),
    name: v.optional(v.string()),
    subject: v.optional(v.string()),
    body: v.optional(v.string()),
    category: v.optional(
      v.union(
        v.literal("drip"),
        v.literal("newsletter"),
        v.literal("alert"),
        v.literal("general")
      )
    ),
    variables: v.optional(v.array(v.string())),
    /** templateVersion of the saved template the change was made on: refused if it has been saved since. */
    basedOn: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const template = await ctx.db.get(args.id);
    if (!template || template.organizationId !== org._id) {
      throw new Error("Template not found");
    }
    if (args.basedOn !== undefined && args.basedOn !== templateVersion(template)) {
      throw new Error(TEMPLATE_CHANGED_WHILE_SAVING);
    }
    refuseProblems({ name: args.name, subject: args.subject, body: args.body });
    refuseUnknownMergeFields(args.subject ?? "", args.body ?? "");

    const { id: _id, basedOn: _basedOn, ...updates } = args;
    // Filter out undefined values
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }
    if (args.name !== undefined) patch.name = args.name.trim();
    if (args.subject !== undefined) patch.subject = args.subject.trim();

    await ctx.db.patch(args.id, patch);
  },
});

/**
 * Delete an email template. Never one a campaign uses, running or paused: its step would point at nothing and that
 * campaign would stop there without a word.
 */
export const remove = mutation({
  args: { id: v.id("emailTemplates") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const template = await ctx.db.get(args.id);
    if (!template || template.organizationId !== org._id) {
      throw new Error("Template not found");
    }

    const usedIn = await campaignsUsing(ctx, org._id, args.id);
    if (usedIn.length > 0) {
      throw new Error(
        `This template is used in ${usedIn.length === 1 ? "the campaign" : "the campaigns"} ${usedInWords(usedIn.map((name) => `"${name}"`))}. Choose another template there first, then delete it.`
      );
    }

    await ctx.db.delete(args.id);
  },
});

/** Each given field's problem, refused in plain words (a field not given is left as it is). */
function refuseProblems(fields: { name?: string; subject?: string; body?: string }) {
  for (const field of ["name", "subject", "body"] as const) {
    const value = fields[field];
    if (value === undefined) continue;
    const problem = templateProblem(field, value);
    if (problem) throw new Error(problem);
  }
}
