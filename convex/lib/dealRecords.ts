import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { DEAL_MESSAGES } from "./deals";

/** A deal whose records are being deleted in batches reads as gone everywhere. */
export const isDealGone = (deal: Doc<"transactions">) => deal.deletingAt !== undefined;

/** The workspace's own deal, or null when it is not there, belongs to another workspace, or is being deleted. */
export async function findDeal(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
  id: Id<"transactions">,
): Promise<Doc<"transactions"> | null> {
  const deal = await ctx.db.get(id);
  return deal && deal.organizationId === organizationId && !isDealGone(deal) ? deal : null;
}

/** The workspace's own deal; throws the plain refusal when there is none. */
export async function ownedDeal(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
  id: Id<"transactions">,
): Promise<Doc<"transactions">> {
  const deal = await findDeal(ctx, organizationId, id);
  if (!deal) throw new ConvexError(DEAL_MESSAGES.notFound);
  return deal;
}
