"use client";

import { type ReactNode, useId, useState } from "react";
import { Receipt } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { spendMonth } from "../../../convex/lib/assistantSpend";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { PLATFORM_NAME } from "@/lib/constants";

/** "$0.12"; a total above nothing but below a cent says so rather than showing $0.00. */
export function spendText(usd: number): string {
  if (usd > 0 && usd < 0.005) return "under $0.01";
  return `$${usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const plural = (count: number, one: string, many: string) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
/** "December 2026" */
const monthName = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const listings = (count: number) => plural(count, "listing", "listings");

type Summary = {
  imports: { monthUsd: number; monthCount: number; allUsd: number; allCount: number };
  designUsd: number;
  /** `usd` includes `deletedUsd`, what properties since deleted had cost. */
  properties: { usd: number; withSpend: number; deletedUsd: number; capped: boolean };
  altogetherUsd: number;
  importEstimateUsd: number;
  recordedFrom: number | null;
  /** Absent from a server older than this card. */
  deletedKeptFrom?: number | null;
};

/**
 * Whole cents as a row shows them. Under a cent counts as none, since the row says "under $0.01". The tiny
 * nudge keeps a value stored as 0.33499999… from rounding down.
 */
export function shownCents(usd: number): number {
  return usd < 0.005 ? 0 : Math.round(usd * 100 + 1e-9);
}

/** A row's amount in the same cents the total is added up from, so the lines always add up to the figure. */
const rowText = (usd: number) => (shownCents(usd) === 0 ? spendText(usd) : spendText(shownCents(usd) / 100));

/** One line of the breakdown: what it is and what it cost on one line, the explanation full width under them. */
function Row({ label, usd, counted, children }: { label: string; usd: number; counted: boolean; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-3">
      <dt className="text-sm font-medium">{label}</dt>
      <dd className="text-right text-sm font-medium tabular-nums">{counted ? rowText(usd) : "Nothing yet"}</dd>
      {children ? <dd className="col-span-2 mt-0.5 text-sm leading-6 text-muted-foreground">{children}</dd> : null}
    </div>
  );
}

/** The figures: one for everything, then what it is made of, then what is not in it. */
function SpendDetails({ summary }: { summary: Summary }) {
  const { imports, properties } = summary;
  const anything = summary.altogetherUsd > 0 || imports.allCount > 0 || properties.withSpend > 0 || properties.deletedUsd > 0;
  // The figure is the three rows as shown, added up, so what is on screen always adds up.
  const totalCents = shownCents(properties.usd) + shownCents(imports.allUsd) + shownCents(summary.designUsd);
  // Rows that are each under a cent add nothing; if that is all there is, the figure says so too.
  const total = totalCents > 0 ? spendText(totalCents / 100) : summary.altogetherUsd > 0 ? "under $0.01" : spendText(0);
  return (
    <>
      <div className="mt-5">
        <p className="text-sm font-medium text-muted-foreground">Altogether so far</p>
        <p className={`mt-1 font-display text-3xl${anything ? " tabular-nums" : ""}`}>
          {anything ? total : "Nothing yet"}
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">Not split by month: only listing fills are kept with dates.</p>
      </div>

      <dl className="mt-5 divide-y divide-border border-y border-border">
        <Row label="Photos read, descriptions and social posts" usd={properties.usd} counted={properties.withSpend > 0 || properties.deletedUsd > 0}>
          {properties.withSpend > 0
            ? `On ${plural(properties.withSpend, "property", "properties")}, archived and closed ones included${
                properties.deletedUsd > 0 ? ", and on properties since deleted" : ""
              }. A property's own figure shows under its Photos once it has photos.`
            : `${properties.deletedUsd > 0 ? "On properties since deleted. " : ""}A property's own figure shows under its Photos once it has photos.`}
        </Row>
        <Row label="Filling in Add property from a listing" usd={imports.allUsd} counted={imports.allCount > 0}>
          {imports.allCount > 0
            ? `${listings(imports.allCount)} read. ${
                imports.monthCount > 0
                  ? `This month: ${spendText(imports.monthUsd)} for ${listings(imports.monthCount)}.`
                  : "This month: none yet."
              }`
            : `Each listing the assistant reads costs about ${spendText(summary.importEstimateUsd)}.`}
        </Row>
        <Row
          label="Copying a flyer's layout and matching the look of old posts"
          usd={summary.designUsd}
          counted={summary.designUsd > 0}
        />
      </dl>

      <div className="mt-4 text-sm leading-6 text-muted-foreground">
        <p className="font-medium text-foreground">Not included</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>
            The promo video and messages to its film editor. Their prices show on their buttons and beside the editor&apos;s message
            box.
          </li>
          <li>A try where the assistant stopped part way or gave an answer that could not be used, or posts it was still writing when their property was deleted.</li>
          {summary.recordedFrom !== null ? (
            <li>
              Listings read on Add property before counting began in{" "}
              {monthName(summary.recordedFrom)}.
            </li>
          ) : null}
          {typeof summary.deletedKeptFrom === "number" ? (
            <li>Properties deleted before {PLATFORM_NAME} began keeping what they cost in {monthName(summary.deletedKeptFrom)}.</li>
          ) : null}
          {properties.capped ? (
            <li>Properties older than your 500 newest. There are more than 500, so the real total may be higher.</li>
          ) : null}
        </ul>
      </div>
    </>
  );
}

/** Settings: everything the assistant has cost the workspace that is recorded, in one figure and its parts. */
export function AssistantSpendCard() {
  const titleId = useId();
  // The browser's month, worked out once: a backend query may not read the clock.
  const [month] = useState(() => spendMonth(Date.now()));
  const summary = useAuthedQuery(api.assistantSpend.summary, { month }) as Summary | undefined;

  return (
    <section aria-labelledby={titleId} className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:gap-5">
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold-wash text-gold-deep ring-1 ring-gold/25">
          <Receipt className="h-5 w-5" strokeWidth={1.5} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="font-display text-[1.0625rem] font-normal">
            What the assistant has cost
          </h3>
          <p className="mt-0.5 max-w-2xl text-sm leading-6 text-muted-foreground">
            {`Everything the assistant has cost that ${PLATFORM_NAME} keeps a record of, added up for everyone in this workspace.`}
          </p>

          {summary === undefined ? (
            <p role="status" className="mt-4 text-sm text-muted-foreground">
              Loading what the assistant has cost…
            </p>
          ) : (
            <SpendDetails summary={summary} />
          )}
        </div>
      </div>
    </section>
  );
}
