"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { FunctionReturnType } from "convex/server";
import { Home, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PropertyAddForm } from "@/components/dashboard/property-add-form";
import { PropertyDeleteButton } from "@/components/dashboard/property-delete";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useCanEdit } from "@/hooks/use-can-edit";
import { api } from "../../../convex/_generated/api";
import { STAGE_LABELS } from "../../../convex/lib/propertyStages";

type PropertyRow = FunctionReturnType<typeof api.properties.list>[number];

export function formatPrice(value: number | undefined): string | null {
  return typeof value === "number" ? `$${value.toLocaleString("en-US")}` : null;
}

/** "3 bd · 2 ba · 1,850 sq ft", leaving out whatever is not filled in yet. */
export function formatFacts(p: { beds?: number; baths?: number; sqft?: number }): string {
  return [
    p.beds ? `${p.beds} bd` : null,
    p.baths ? `${p.baths} ba` : null,
    p.sqft ? `${p.sqft.toLocaleString("en-US")} sq ft` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Every property the agent is working, each with the one thing to do next. */
export function PropertiesList() {
  const [showArchived, setShowArchived] = useState(false);
  const properties = useAuthedQuery(api.properties.list, { includeArchived: showArchived }) as
    | PropertyRow[]
    | undefined;
  const canEdit = useCanEdit();
  // "?new=true" (Today's "Add a property") opens the form straight away, for those who may add. Read through Next, not
  // window.location: arriving by a link, the address bar changes only after this page has first drawn.
  const params = useSearchParams();
  const [adding, setAdding] = useState(() => params.get("new") === "true");
  // It is taken out of the address at once, so neither Cancel, nor Back from the house just added, nor a reload
  // opens the form again.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("new") !== "true") return;
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
  const showForm = adding && canEdit;
  // Closed sales have their own list, so the working list stays short.
  const [list, setList] = useState<"active" | "closed">("active");
  const closedCount = properties?.filter((property) => property.stage === "closed").length ?? 0;
  const activeCount = (properties?.length ?? 0) - closedCount;
  const shown = properties?.filter((property) => (property.stage === "closed") === (list === "closed"));

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
        <div>
          <h1 className="text-display-lg">Properties</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Each property shows its stage and the one thing to do next.
          </p>
        </div>
        {canEdit && !showForm && (
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
            Add property
          </Button>
        )}
      </div>

      {showForm && <PropertyAddForm onCancel={() => setAdding(false)} />}

      {properties && properties.length > 0 ? (
        <div role="group" aria-label="Which properties to show" className="mt-10 flex gap-8 border-b">
          {([["active", `Active (${activeCount})`], ["closed", `Closed (${closedCount})`]] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={list === value}
              onClick={() => setList(value)}
              className={`-mb-px border-b-2 pb-3 text-sm font-medium tabular-nums transition-colors ${
                list === value ? "border-gold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {properties === undefined || shown === undefined ? (
        <p role="status" className="mt-10 border-y px-2 py-16 text-center text-sm text-muted-foreground">
          Loading your properties…
        </p>
      ) : properties.length === 0 ? (
        <p className="mx-auto mt-10 border-y px-6 py-16 text-center font-display text-xl leading-8 text-foreground [text-wrap:balance] sm:px-24">
          <span aria-hidden="true" className="mx-auto mb-6 flex size-14 items-center justify-center rounded-full bg-gold-wash text-gold-deep">
            <Home className="size-6" strokeWidth={1.25} />
          </span>
          No properties yet. Add the first one you are working on, even if the
          listing is not signed.
        </p>
      ) : shown.length === 0 ? (
        <p className="border-b px-2 py-14 text-center text-sm text-muted-foreground">
          {list === "closed"
            ? "No closed sales yet. A property moves here when you set its stage to Closed."
            : "No active properties. Your closed sales are under Closed."}
        </p>
      ) : (
        <ul className="border-b">
          {shown.map((property) => {
            const facts = formatFacts(property);
            const price = formatPrice(property.listPrice);
            return (
              <li key={property._id} className="flex items-center border-b last:border-0">
                <Link
                  href={`/dashboard/properties/${property._id}`}
                  className="flex min-w-0 flex-1 items-center gap-4 px-2 py-6 transition-colors hover:bg-card sm:gap-6 sm:px-4"
                >
                  {property.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={property.coverUrl}
                      alt=""
                      className="h-16 w-24 shrink-0 rounded-md object-cover ring-1 ring-foreground/10 sm:h-20 sm:w-28"
                    />
                  ) : (
                    <span className="flex h-16 w-24 shrink-0 items-center justify-center rounded-md bg-gold-wash/70 sm:h-20 sm:w-28">
                      <Home aria-hidden="true" className="h-6 w-6 text-gold-deep" strokeWidth={1.25} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-xl leading-7 sm:text-2xl sm:leading-8">
                      {property.address}
                      {property.archivedAt ? (
                        <span className="ml-3 inline-flex h-5 items-center rounded-[14px] bg-muted px-2 align-middle text-[11px] font-medium text-muted-foreground font-sans">
                          Archived
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-1 block truncate text-sm tabular-nums text-muted-foreground">
                      {[property.city, price, facts].filter(Boolean).join(" · ") || "No details yet"}
                    </span>
                    <span className="mt-2.5 block text-sm leading-6 sm:truncate">
                      <span className="mr-1 inline-flex h-5 items-center rounded-[14px] bg-primary-container px-2 align-middle text-[11px] font-medium text-primary">{STAGE_LABELS[property.stage]}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {" "}
                        · {property.progress.done} of {property.progress.total} done
                        {/* Only on a Live house, and only offers still standing. */}
                        {property.openOffers ? ` · ${property.openOffers === 1 ? "1 offer" : `${property.openOffers} offers`}` : ""}
                        {property.nextStep ? ` · Next: ${property.nextStep.label}` : " · Ready for the next stage"}
                      </span>
                    </span>
                  </span>
                </Link>
                {canEdit ? <PropertyDeleteButton compact id={property._id} address={property.address} /> : null}
              </li>
            );
          })}
        </ul>
      )}

      <label className="mt-6 flex w-fit items-center gap-2.5 text-sm text-muted-foreground">
        <Checkbox
          checked={showArchived}
          onCheckedChange={(checked) => setShowArchived(checked === true)}
        />
        Show archived properties
      </label>
    </div>
  );
}
