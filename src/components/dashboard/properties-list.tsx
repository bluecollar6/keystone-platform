"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { Home, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  const createProperty = useMutation(api.properties.create);
  const canEdit = useCanEdit();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [saving, setSaving] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!address.trim()) {
      toast.error("Enter the property address.");
      return;
    }
    setSaving(true);
    try {
      const id = await createProperty({ address, city: city.trim() || undefined });
      toast.success("Property added.");
      router.push(`/dashboard/properties/${id}`);
    } catch {
      toast.error("The property could not be added. Try again.");
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Properties</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Each property shows its stage and the one thing to do next.
          </p>
        </div>
        {canEdit && !adding && (
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add property
          </Button>
        )}
      </div>

      {adding && (
        <form onSubmit={add} className="mt-6 rounded-xl border p-4" aria-label="Add a property">
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <div>
              <Label htmlFor="new-address">Street address</Label>
              <Input
                id="new-address"
                className="mt-1.5"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                maxLength={300}
                autoFocus
                required
              />
            </div>
            <div>
              <Label htmlFor="new-city">City</Label>
              <Input
                id="new-city"
                className="mt-1.5"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                maxLength={120}
              />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? "Adding…" : "Add property"}
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {properties === undefined ? (
        <p role="status" className="mt-8 border-y px-2 py-6 text-sm text-muted-foreground">
          Loading your properties…
        </p>
      ) : properties.length === 0 ? (
        <p className="mt-8 border-y px-2 py-6 text-sm text-muted-foreground">
          No properties yet. Add the first one you are working on, even if the
          listing is not signed.
        </p>
      ) : (
        <ul className="mt-8 border-y">
          {properties.map((property) => {
            const facts = formatFacts(property);
            const price = formatPrice(property.listPrice);
            return (
              <li key={property._id} className="border-b last:border-0">
                <Link
                  href={`/dashboard/properties/${property._id}`}
                  className="flex items-center gap-4 px-2 py-4 hover:bg-accent/50"
                >
                  {property.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={property.coverUrl}
                      alt=""
                      className="h-16 w-24 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <span className="flex h-16 w-24 shrink-0 items-center justify-center rounded-md bg-muted">
                      <Home aria-hidden="true" className="h-6 w-6 text-muted-foreground" strokeWidth={1.5} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold">
                      {property.address}
                      {property.archivedAt ? (
                        <span className="ml-2 rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground">
                          Archived
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-muted-foreground">
                      {[property.city, price, facts].filter(Boolean).join(" · ") || "No details yet"}
                    </span>
                    <span className="mt-1 block truncate text-sm">
                      <span className="font-medium">{STAGE_LABELS[property.stage]}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {property.progress.done} of {property.progress.total} done
                        {property.nextStep ? ` · Next: ${property.nextStep.label}` : " · Ready for the next stage"}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <label className="mt-4 flex w-fit items-center gap-2 text-sm text-muted-foreground">
        <Checkbox
          checked={showArchived}
          onCheckedChange={(checked) => setShowArchived(checked === true)}
        />
        Show archived properties
      </label>
    </div>
  );
}
