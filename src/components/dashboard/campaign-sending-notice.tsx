"use client";

import Link from "next/link";
import { api } from "../../../convex/_generated/api";
import type { MarketingProblem } from "../../../convex/lib/marketingReady";
import { CANNOT_SEND_LINE, SENDING_PROBLEM_LINES } from "../../../convex/lib/campaignText";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useEditAccess } from "@/hooks/use-edit-access";

/** Everything that stops campaign emails going out now (empty when nothing does; undefined while loading). */
export function useSendingProblems(): MarketingProblem[] | undefined {
  return useAuthedQuery(api.campaigns.sendingProblems, {}) as MarketingProblem[] | undefined;
}

/** At the top of each campaign screen while nothing can be sent: every reason, the agent's own with where to do it. */
export function CampaignSendingNotice() {
  const problems = useSendingProblems();
  const access = useEditAccess();
  if (!problems?.length) return null;
  return (
    <div role="status" className="rounded-lg border border-gold/40 bg-gold-wash p-4 text-sm text-foreground">
      <p>{CANNOT_SEND_LINE}</p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {problems.map((problem) => {
          const { text, yours } = SENDING_PROBLEM_LINES[problem];
          return (
            <li key={problem}>
              {text}
              {yours && access ? (
                <>
                  {" "}
                  <Link href="/dashboard/settings#mailing-address" className="font-medium text-primary underline underline-offset-2">
                    Open Settings
                  </Link>
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
