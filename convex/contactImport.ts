import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg } from "./auth";

/**
 * Import a batch of contacts with duplicate detection.
 */
export const importBatch = mutation({
  args: {
    contacts: v.array(
      v.object({
        primaryName: v.string(),
        spouseName: v.optional(v.string()),
        primaryPhone: v.optional(v.string()),
        spousePhone: v.optional(v.string()),
        primaryEmail: v.optional(v.string()),
        spouseEmail: v.optional(v.string()),
        source: v.optional(v.string()),
        tags: v.optional(v.array(v.string())),
        notes: v.optional(v.string()),
      })
    ),
    duplicateAction: v.union(
      v.literal("skip"),
      v.literal("merge"),
      v.literal("overwrite")
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    // Load existing contacts for duplicate detection
    const existing = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    const existingByEmail = new Map<string, typeof existing[0]>();
    const existingByPhone = new Map<string, typeof existing[0]>();
    for (const c of existing) {
      if (c.primaryEmail && !c.deletedAt) {
        existingByEmail.set(c.primaryEmail.toLowerCase(), c);
      }
      if (c.primaryPhone && !c.deletedAt) {
        existingByPhone.set(c.primaryPhone, c);
      }
    }

    let created = 0;
    let skipped = 0;
    let merged = 0;
    const errors: string[] = [];

    for (const contact of args.contacts) {
      try {
        if (!contact.primaryName.trim()) {
          errors.push(`Skipped row: missing primary name`);
          skipped++;
          continue;
        }

        // Check for duplicates
        const dupeByEmail = contact.primaryEmail
          ? existingByEmail.get(contact.primaryEmail.toLowerCase())
          : undefined;
        const dupeByPhone = contact.primaryPhone
          ? existingByPhone.get(contact.primaryPhone)
          : undefined;
        const dupe = dupeByEmail ?? dupeByPhone;

        if (dupe) {
          if (args.duplicateAction === "skip") {
            skipped++;
            continue;
          }

          if (
            args.duplicateAction === "merge" ||
            args.duplicateAction === "overwrite"
          ) {
            // Merge: only update fields that are currently empty
            // Overwrite: replace all fields
            const patch: Record<string, unknown> = {};

            if (args.duplicateAction === "overwrite") {
              patch.primaryName = contact.primaryName;
            }

            const fieldsToMerge = [
              "spouseName",
              "primaryPhone",
              "spousePhone",
              "primaryEmail",
              "spouseEmail",
              "notes",
            ] as const;

            for (const field of fieldsToMerge) {
              const newVal = contact[field];
              if (newVal) {
                if (
                  args.duplicateAction === "overwrite" ||
                  !dupe[field]
                ) {
                  patch[field] = newVal;
                }
              }
            }

            // Merge tags
            if (contact.tags && contact.tags.length > 0) {
              const existingTags = dupe.tags ?? [];
              patch.tags = [...new Set([...existingTags, ...contact.tags])];
            }

            if (Object.keys(patch).length > 0) {
              await ctx.db.patch(dupe._id, patch);
            }
            merged++;
            continue;
          }
        }

        // Create new contact
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const sourceValue = contact.source as any;
        const validSources = [
          "website",
          "openHouse",
          "referral",
          "socialMedia",
          "manual",
          "other",
        ];

        await ctx.db.insert("contacts", {
          organizationId: org._id,
          primaryName: contact.primaryName.trim(),
          spouseName: contact.spouseName?.trim() || undefined,
          primaryPhone: contact.primaryPhone?.trim() || undefined,
          spousePhone: contact.spousePhone?.trim() || undefined,
          primaryEmail: contact.primaryEmail?.trim() || undefined,
          spouseEmail: contact.spouseEmail?.trim() || undefined,
          source: validSources.includes(sourceValue)
            ? sourceValue
            : undefined,
          tags: contact.tags,
          notes: contact.notes?.trim() || undefined,
          createdAt: Date.now(),
        });
        created++;
      } catch (err) {
        errors.push(
          `Error importing ${contact.primaryName}: ${err instanceof Error ? err.message : "Unknown error"}`
        );
      }
    }

    return { created, skipped, merged, errors };
  },
});
