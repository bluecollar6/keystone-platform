import { mutation } from "./_generated/server";
import { type Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { getWritableOrg } from "./auth";
import { contactNameFields } from "./lib/contactPaging";
import { contactMailingIdentity, contactMailingKey, contactMatchKeys, contactPhoneKey } from "./lib/contactMatchKeys";
import { carryEmailStop } from "./lib/emailOptOut";
import { dropStaleBounces } from "./lib/emailBounce";
import { tagsAsChanged } from "./lib/tagChanges";
import { contactSourceFromText } from "./lib/contactSource";

const addressValidator = v.object({ street: v.string(), city: v.string(), state: v.string(), zip: v.string() });
const emailKey = (email?: string) => email?.trim().toLowerCase();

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
        mailingAddress: v.optional(addressValidator),
        secondaryAddress: v.optional(addressValidator),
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
    const { org, identity } = await getWritableOrg(ctx);
    // One time for the whole batch, as a real Convex mutation sees it (its clock is fixed for the call),
    // so every contact in one import shares one date added.
    const now = Date.now();

    if (args.contacts.length > 100) throw new Error("Import at most 100 contacts per batch");

    // Duplicates are found through indexes, reading only the people who share a row's email, phone or
    // address, never the whole workspace. Each looks newest first and takes the first that really matches, so
    // the newest of several matching contacts is chosen, as before. Contacts saved or merged earlier in this
    // batch are found too: a mutation reads its own writes.
    const firstMatch = async (candidates: AsyncIterable<Doc<"contacts">>, matches: (contact: Doc<"contacts">) => boolean) => {
      for await (const candidate of candidates) if (matches(candidate)) return candidate;
      return undefined;
    };
    // The main email, as saved (every write lowercases it; older ones once normalizeLegacyEmails has run).
    const findByEmail = (email: string) =>
      firstMatch(
        ctx.db
          .query("contacts")
          .withIndex("by_organizationId_email", (q) => q.eq("organizationId", org._id).eq("primaryEmail", email))
          .order("desc"),
        (candidate) => !candidate.deletedAt,
      );
    // The main phone only, never the spouse's, as before.
    const findByPhone = (phone: string) =>
      firstMatch(
        ctx.db
          .query("contacts")
          .withIndex("by_organizationId_and_deletedAt_and_phoneKey", (q) =>
            q.eq("organizationId", org._id).eq("deletedAt", undefined).eq("phoneKey", phone),
          )
          .order("desc"),
        (candidate) => contactPhoneKey(candidate.primaryPhone) === phone,
      );
    // The same name and mailing address, only among people with no email and no phone, as before. The stored
    // key may be cut short, so the whole name and address are compared.
    const findByMailing = (row: { primaryName: string; mailingAddress?: { street: string; city: string; state: string; zip: string } }) => {
      const identity = contactMailingIdentity(row);
      const key = contactMailingKey(row);
      if (!identity || !key) return undefined;
      return firstMatch(
        ctx.db
          .query("contacts")
          .withIndex("by_organizationId_and_deletedAt_and_mailingKey", (q) =>
            q.eq("organizationId", org._id).eq("deletedAt", undefined).eq("mailingKey", key),
          )
          .order("desc"),
        (candidate) =>
          !emailKey(candidate.primaryEmail) &&
          !contactPhoneKey(candidate.primaryPhone) &&
          contactMailingIdentity(candidate) === identity,
      );
    };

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
        const rowEmail = emailKey(contact.primaryEmail);
        const rowPhone = contactPhoneKey(contact.primaryPhone);
        const dupeByEmail = rowEmail ? await findByEmail(rowEmail) : undefined;
        const dupeByPhone = rowPhone ? await findByPhone(rowPhone) : undefined;
        if (dupeByEmail && dupeByPhone && dupeByEmail._id !== dupeByPhone._id) {
          errors.push("Skipped row: email and phone match different existing contacts; review manually");
          skipped++;
          continue;
        }
        const dupeByMailing = !rowEmail && !rowPhone ? await findByMailing(contact) : undefined;
        const dupe = dupeByEmail ?? dupeByPhone ?? dupeByMailing;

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
            const patch: Partial<Doc<"contacts">> = {};

            if (args.duplicateAction === "overwrite") {
              patch.primaryName = contact.primaryName.trim();
              Object.assign(patch, contactNameFields(contact.primaryName));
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
                  patch[field] = field === "primaryEmail" ? emailKey(newVal) : newVal.trim();
                }
              }
            }

            for (const field of ["mailingAddress", "secondaryAddress"] as const) {
              if (contact[field]) {
                const current = dupe[field];
                const incoming = contact[field];
                patch[field] = args.duplicateAction === "overwrite" || !current ? incoming : {
                  street: current.street || incoming.street,
                  city: current.city || incoming.city,
                  state: current.state || incoming.state,
                  zip: current.zip || incoming.zip,
                };
              }
            }
            // Merge tags
            if (contact.tags && contact.tags.length > 0) {
              const existingTags = dupe.tags ?? [];
              // The contact's own tags stay exactly as stored; only the file's are cleaned. Over the caps: this row is
              // not imported, and the row's message says why.
              patch.tags = await tagsAsChanged(ctx, org._id, [...new Set([...existingTags, ...contact.tags])], existingTags);
            }

            if (Object.keys(patch).length > 0) {
              Object.assign(patch, contactMatchKeys({ ...dupe, ...patch }));
              await ctx.db.patch(dupe._id, patch);
              // An email address merged in that already asked to stop stops this contact too.
              if (patch.primaryEmail || patch.spouseEmail) {
                // Newly at an address only when the merge changed its main email.
                const mainChanged = Boolean(patch.primaryEmail) && String(patch.primaryEmail).trim().toLowerCase() !== dupe.primaryEmail?.trim().toLowerCase();
                await carryEmailStop(ctx, dupe._id, identity, { newAtAddress: mainChanged });
              }
              if (patch.primaryEmail || patch.spouseEmail) await dropStaleBounces(ctx, dupe._id);
            }
            merged++;
            continue;
          }
        }

        // Create new contact. The source is matched the way the import screen's preview matches it ("Referral",
        // "open house", "referral" all count); wording it does not know is left empty, as the preview says.
        const id = await ctx.db.insert("contacts", {
          organizationId: org._id,
          primaryName: contact.primaryName.trim(),
          ...contactNameFields(contact.primaryName),
          ...contactMatchKeys(contact),
          spouseName: contact.spouseName?.trim() || undefined,
          primaryPhone: contact.primaryPhone?.trim() || undefined,
          spousePhone: contact.spousePhone?.trim() || undefined,
          primaryEmail: emailKey(contact.primaryEmail) || undefined,
          spouseEmail: contact.spouseEmail?.trim() || undefined,
          mailingAddress: contact.mailingAddress,
          secondaryAddress: contact.secondaryAddress,
          source: contactSourceFromText(contact.source),
          tags: await tagsAsChanged(ctx, org._id, contact.tags),
          notes: contact.notes?.trim() || undefined,
          createdAt: now,
        });
        // An address that already asked to stop stays stopped on the new contact.
        await carryEmailStop(ctx, id, identity);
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
