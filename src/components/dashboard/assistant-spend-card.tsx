"use client";

import { useId, useState } from "react";
import { Receipt } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { spendMonth } from "../../../convex/lib/assistantSpend";
import { useAuthedQuery } from "@/hooks/use-authed-query";

/** "$0.12"; a total above nothing but below a cent says so rather than showing $0.00. */
export function spendText(usd: number): string {
  if (usd > 0 && usd < 0.005) return "under $0.01";
  return `$${usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const listingsRead = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "listing" : "listings"} read`;

type Summary = {
  imports: { monthUsd: number; monthCount: number; allUsd: number; allCount: number };
  designUsd: number;
  importEstimateUsd: number;
  recordedFrom: number | null;
};

function Figure({ label, usd, count }: { label: string; usd: number; count: number }) {
  return (
    <div>
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1">
        {count === 0 ? (
          <span className="font-display text-3xl">Nothing yet</span>
        ) : (
          <>
            <span className="block font-display text-3xl tabular-nums">{spendText(usd)}</span>
            <span className="mt-0.5 block text-sm text-muted-foreground">{listingsRead(count)}</span>
          </>
        )}
      </dd>
    </div>
  );
}

/** Settings: what the assistant has cost the workspace for work done before a property exists. */
export function AssistantSpendCard() {
  const titleId = useId();
  // The browser's month, worked out once: a backend query may not read the clock.
  const [month] = useState(() => spendMonth(Date.now()));
  const summary = useAuthedQuery(api.assistantSpend.summary, { month }) as Summary | undefined;

  return (
    <section aria-labelledby={titleId} className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
      <div className="flex items-start gap-4 sm:gap-5">
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold-wash text-gold-deep ring-1 ring-gold/25">
          <Receipt className="h-5 w-5" strokeWidth={1.5} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="font-display text-[1.0625rem] font-normal">
            What the assistant has cost
          </h3>
          <p className="mt-0.5 max-w-2xl text-sm leading-6 text-muted-foreground">
            Filling in Add property from a listing is paid before the house is in your properties, so it is added up here, for
            everyone in this workspace.
          </p>

          {summary === undefined ? (
            <p role="status" className="mt-4 text-sm text-muted-foreground">
              Loading what the assistant has cost…
            </p>
          ) : (
            <>
              <dl className="mt-5 grid grid-cols-2 gap-6 sm:max-w-md">
                <Figure label="This month" usd={summary.imports.monthUsd} count={summary.imports.monthCount} />
                <Figure label="All time" usd={summary.imports.allUsd} count={summary.imports.allCount} />
              </dl>
              {summary.imports.allCount === 0 ? (
                <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
                  Each listing the assistant reads costs about {spendText(summary.importEstimateUsd)} and will be added up here.
                </p>
              ) : null}
              <p className="mt-4 max-w-2xl text-sm leading-6">
                {summary.designUsd > 0
                  ? `Copying a flyer's layout and matching the look of old posts, for everyone in this workspace: ${spendText(summary.designUsd)} in all. These are not kept by month.`
                  : "Copying a flyer's layout and matching the look of old posts, for everyone in this workspace: nothing spent yet."}
              </p>
              <div className="mt-4 space-y-1 border-t border-border pt-4 text-sm leading-6 text-muted-foreground">
                {summary.recordedFrom !== null ? (
                  <p>
                    This total was added in{" "}
                    {new Date(summary.recordedFrom).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}.
                    Listings read before it was added were not recorded, so they are not included.
                  </p>
                ) : null}
                <p>Reading photos, drafting descriptions and writing social posts are counted on each property, under its Photos.</p>
                <p>
                  The promo video and messages to its film editor are not added up anywhere yet; their prices show on their buttons and
                  beside the editor&apos;s message box.
                </p>
                <p>A try where the assistant stopped part way without an answer is not counted.</p>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
