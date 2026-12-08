import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/** A tag rename, or a removal that may move people to another tag. */
export type TagChange = { kind: "rename" | "remove"; from: string; to?: string };

/** A contact's tags after the change, or null when the change does not touch them. */
export function changedTags(tags: string[] | undefined, change: TagChange): string[] | null {
  const current = tags ?? [];
  if (!current.includes(change.from)) return null;
  if (change.kind === "rename") {
    // Deduplicate in case the new name is already there.
    return [...new Set(current.map((tag) => (tag === change.from ? (change.to ?? tag) : tag)))];
  }
  const next = current.filter((tag) => tag !== change.from);
  if (change.to && !next.includes(change.to)) next.push(change.to);
  return next;
}

/**
 * The tags to store on a contact being written. While a rename or removal is
 * still going through the workspace's contacts, tags written meanwhile come out
 * as if the change had already reached them: a contact behind the background
 * run would otherwise keep the old tag, and one ahead of it would lose a tag
 * given after the agent was told the change was made. Every write of a
 * contact's tags goes through this (one indexed read).
 */
export async function tagsAsChanged<T extends string[] | undefined>(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  tags: T,
): Promise<T> {
  if (!tags?.length) return tags;
  const running = await ctx.db
    .query("tagChanges")
    .withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId))
    .first();
  if (!running) return tags;
  return (changedTags(tags, running) ?? tags) as T;
}
