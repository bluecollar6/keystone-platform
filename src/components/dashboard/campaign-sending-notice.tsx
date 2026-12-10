"use client";

import { api } from "../../../convex/_generated/api";
import type { MarketingProblem } from "../../../convex/lib/marketingReady";
import { sendingProblemLine } from "../../../convex/lib/campaignText";
import { useAuthedQuery } from "@/hooks/use-authed-query";

/** What stops campaign emails going out now (null when nothing does; undefined while loading). */
export function useSendingProblem(): MarketingProblem | null | undefined {
  return useAuthedQuery(api.campaigns.sendingProblem, {}) as MarketingProblem | null | undefined;
}

/** At the top of each campaign screen while nothing can be sent, so no agent learns it from silence. */
export function CampaignSendingNotice() {
  const problem = useSendingProblem();
  if (!problem) return null;
  return (
    <p role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm text-foreground">
      {sendingProblemLine(problem)}
    </p>
  );
}
