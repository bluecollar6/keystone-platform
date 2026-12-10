"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, Building2, Plus } from "lucide-react";
import { useDealPages, type DealRow } from "@/hooks/use-deal-pages";
import { useEditAccess } from "@/hooks/use-edit-access";
import { useLocalToday } from "@/hooks/use-local-today";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { closingWords, dealDate, dealPrice, STATUS_MEANING } from "@/lib/deal-words";
import { DEAL_STATUS_WORDS, DEAL_TYPE_WORDS, type DealStatus } from "../../../../../convex/lib/deals";

const VIEWS = [
  { key: "open", label: "Open" },
  { key: "closed", label: "Closed" },
  { key: "canceled", label: "Canceled" },
] as const;
type View = (typeof VIEWS)[number]["key"];

export default function DealsPage() {
  const access = useEditAccess();
  const today = useLocalToday();
  const [view, setView] = useState<View>("open");
  const [typed, setTyped] = useState("");
  const [sent, setSent] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSent(typed.trim()), typed.trim() ? 300 : 0);
    return () => clearTimeout(timer);
  }, [typed]);
  // Emptying the box shows everything again at once.
  const search = typed.trim() ? sent : "";

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl text-primary">Deals</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Each sale you are working on, with its checklist, its dates and links to its documents.
          </p>
        </div>
        {access ? (
          <Link
            href="/dashboard/transactions/new"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-forest-soft hover:shadow-md"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            New deal
          </Link>
        ) : null}
      </div>
      {access === false ? (
        <p className="text-sm text-muted-foreground">Only people who can edit can start or change a deal.</p>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div role="group" aria-label="Which deals" className="flex flex-wrap gap-x-7 gap-y-1 border-b border-border">
          {VIEWS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => setView(key)}
              className={`-mb-px min-h-10 border-b-2 px-0.5 text-sm font-medium transition-colors ${
                view === key ? "border-gold text-primary" : "border-transparent text-muted-foreground hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="w-full sm:w-72">
          <Label htmlFor="deal-search">Search by address or client</Label>
          <Input
            id="deal-search"
            type="search"
            className="mt-1.5"
            maxLength={200}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
      </div>

      {view === "open" ? (
        <OpenDeals key={`open|${search}`} search={search} today={today} canStart={access === true} />
      ) : (
        <FinishedDeals key={`${view}|${search}`} status={view} search={search} today={today} />
      )}
    </div>
  );
}

type Pages = ReturnType<typeof useDealPages>;

/** Under contract first: those are the ones with dates to keep. */
function OpenDeals({ search, today, canStart }: { search: string; today: string; canStart: boolean }) {
  const pending = useDealPages("pending", search, today);
  const active = useDealPages("active", search, today);
  if (pending.everything && active.everything && pending.rows.length + active.rows.length === 0) {
    return search ? (
      <NothingFound search={search} where="open deals" />
    ) : (
      <Empty title="No open deals">
        {canStart
          ? "Start one with New deal. It comes with a checklist you can change to fit."
          : "None have been started yet, or they are all closed or canceled."}
      </Empty>
    );
  }
  return (
    <div className="space-y-10">
      {search ? <Searched where="open deals" /> : null}
      <DealSection status="pending" pages={pending} today={today} searching={search !== ""} />
      <DealSection status="active" pages={active} today={today} searching={search !== ""} />
    </div>
  );
}

function FinishedDeals({ status, search, today }: { status: "closed" | "canceled"; search: string; today: string }) {
  const pages = useDealPages(status, search, today);
  if (pages.everything && pages.rows.length === 0) {
    return search ? (
      <NothingFound search={search} where={`${status} deals`} />
    ) : (
      <Empty title={`No ${status} deals`}>
        {status === "closed"
          ? "A deal comes here when you close it on its page."
          : "A deal comes here when you cancel it on its page. It keeps its checklist and documents."}
      </Empty>
    );
  }
  return (
    <div className="space-y-10">
      {search ? <Searched where={`${status} deals`} /> : null}
      <DealSection status={status} pages={pages} today={today} searching={search !== ""} />
    </div>
  );
}

/** Which list a search is looking through, said while it has something to show too. */
function Searched({ where }: { where: string }) {
  return <p className="text-sm text-muted-foreground">Searching your {where} only. Choose another list above to search that one.</p>;
}

function DealSection({ status, pages, today, searching }: { status: DealStatus; pages: Pages; today: string; searching: boolean }) {
  const { rows, looking, everything, more, showMore } = pages;
  // An empty half of the open deals is left out rather than shown as a heading over nothing.
  if (everything && rows.length === 0) return null;
  const heading = `deals-${status}`;
  return (
    <section aria-labelledby={heading}>
      <h2 id={heading} className="font-display text-xl font-normal">
        {DEAL_STATUS_WORDS[status]}
        {/* A number only when every one of them is on the screen. */}
        {everything && !searching ? ` (${rows.length})` : ""}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{STATUS_MEANING[status]}</p>
      {rows.length > 0 ? (
        <ul aria-labelledby={heading} className="mt-4 space-y-4">
          {rows.map((deal) => (
            <DealCard key={deal._id} deal={deal} today={today} />
          ))}
        </ul>
      ) : null}
      {looking ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {rows.length > 0 ? "Looking for more…" : "Loading your deals…"}
        </p>
      ) : more ? (
        <Button type="button" variant="outline" className="mt-4" onClick={showMore}>
          Show more {DEAL_STATUS_WORDS[status].toLowerCase()} deals
        </Button>
      ) : null}
    </section>
  );
}

function DealCard({ deal, today }: { deal: DealRow; today: string }) {
  const closing = closingWords(deal, today);
  return (
    <li className="rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:px-6">
      <div className="flex flex-col gap-x-6 gap-y-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="break-words font-display text-lg font-normal">
            <Link href={`/dashboard/transactions/${deal._id}`} className="text-primary hover:underline">
              {deal.propertyAddress}
            </Link>
          </h3>
          <p className="mt-1 break-words text-sm text-muted-foreground">
            {deal.contactName} · {DEAL_TYPE_WORDS[deal.type]}
          </p>
        </div>
        {deal.price === undefined ? null : (
          <p className="shrink-0 font-display text-xl tabular-nums text-primary">{dealPrice(deal.price)}</p>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-3 text-sm text-muted-foreground">
        <span className={closing.passed ? "font-medium text-error" : ""}>{closing.text}</span>
        <span>
          {deal.total === 0 ? "No checklist items" : `${deal.done} of ${deal.total} checklist items done`}
        </span>
        {deal.late > 0 ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-error">
            <AlertCircle className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            {deal.late} late
          </span>
        ) : deal.nextDue !== undefined ? (
          <span>Next date: {dealDate(deal.nextDue)}</span>
        ) : null}
      </div>
    </li>
  );
}

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-16 text-center">
      <div aria-hidden className="mb-5 rounded-full bg-gold-wash p-4 ring-1 ring-gold-bright/50">
        <Building2 className="h-7 w-7 text-gold-deep" strokeWidth={1.25} />
      </div>
      <h2 className="font-display text-xl font-normal">{title}</h2>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

function NothingFound({ search, where }: { search: string; where: string }) {
  return (
    <p role="status" className="break-words py-8 text-sm text-muted-foreground">
      None of your {where} has “{search}” in its address or its client&rsquo;s name. You can look in the other two lists above.
    </p>
  );
}
