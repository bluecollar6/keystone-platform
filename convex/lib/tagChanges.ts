import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { OPEN_HOUSE_TAG, tagLimitProblem, tagsToStore } from "./tagText";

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
 * The tags a newsletter is sent to, after the change, or null when the change does not touch them. Until the change
 * has reached every contact (`finished` false) it is sent to both names, so one going out meanwhile misses nobody;
 * then only to the new one. A removed tag with no other in its place goes at once, though contacts further down still
 * carry it: the agent was told it reaches nobody. None left is nobody, never everyone.
 */
export function aimedTags(tags: string[] | undefined, change: TagChange, finished: boolean): string[] | null {
  if (!tags?.includes(change.from)) return null;
  if (finished || change.to === undefined) return changedTags(tags, change);
  return !tags.includes(change.to) ? [...tags, change.to] : null;
}

/** The rename or removal still going through the workspace, if any. */
const runningChange = (ctx: QueryCtx, organizationId: Id<"organizations">) =>
  ctx.db.query("tagChanges").withIndex("by_organizationId", (q) => q.eq("organizationId", organizationId)).first();

/** The tags a newsletter going out now is sent to, when a change that is still running has not reached it yet. */
export async function tagsAimedNow(ctx: QueryCtx, organizationId: Id<"organizations">, tags: string[] | undefined) {
  const running = tags?.length ? await runningChange(ctx, organizationId) : null;
  return (running && aimedTags(tags, running, false)) ?? tags;
}

/**
 * The tag a campaign starts from, after the change; null when the change does not touch it. "Open House" is left out
 * both ways: open house visitors are always given that name, whatever it was renamed to, and it starts no campaign
 * (lib/campaignStart), so a campaign is never moved onto it or off it by a rename.
 */
export function startingTagAfter(tag: string | undefined, change: TagChange): { tag: string | undefined } | null {
  if (tag === undefined || tag !== change.from || change.from === OPEN_HOUSE_TAG || change.to === OPEN_HOUSE_TAG) return null;
  return { tag: change.to };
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
  given: T,
  /** The contact's tags now (none for a new contact): left exactly as stored. */
  stored: readonly string[] = [],
  /** Check the caps on the tags being added (an agent's typing or a file); not for a sign-in adding a set tag. */
  limits = true,
): Promise<T> {
  if (given === undefined) return given;
  let tags: string[] = given;
  let had: readonly string[] = stored;
  if (tags.length) {
    const running = await runningChange(ctx, organizationId);
    // The rename or removal first, on the tags as given and as stored, so what it touches is still known as stored.
    if (running) {
      tags = changedTags(tags, running) ?? tags;
      had = [...stored, ...(changedTags([...stored], running) ?? [])];
    }
  }
  // The backstop for every screen and file: only typed text is cleaned ("Buyer, Past Client" is two tags, a tag
  // already there, capitals aside, is not added again); the contact's own tags stay byte for byte.
  const next = tagsToStore(tags, had);
  if (limits) {
    const problem = tagLimitProblem(had, next);
    if (problem) throw new Error(problem);
  }
  return next as T;
}
