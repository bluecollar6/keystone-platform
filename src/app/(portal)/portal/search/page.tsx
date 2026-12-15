"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useMutation } from "convex/react";
import { useAuth } from "@clerk/nextjs";
import { api as _api } from "../../../../../convex/_generated/api";
import type { Doc } from "../../../../../convex/_generated/dataModel";
import { callPublic } from "@/lib/public-endpoint";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

/** What the search route returns (convex/listings portalSearch). */
type SearchResults = { listings: Doc<"listings">[]; total: number; page: number; pageSize: number };

/** A search runs this long after the last change, not on every keystroke (searches are limited per address). */
const SEARCH_DEBOUNCE_MS = 400;

const PROPERTY_TYPES = [
  { value: "singleFamily", label: "Single Family" },
  { value: "condo", label: "Condo" },
  { value: "townhome", label: "Townhome" },
  { value: "multiFamily", label: "Multi-Family" },
  { value: "land", label: "Land" },
];

const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "sqft", label: "Largest" },
];

const PAGE_SIZE = 20;

export default function SearchPage() {
  // Filter state
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minBeds, setMinBeds] = useState("any");
  const [minBaths, setMinBaths] = useState("any");
  const [minSqft, setMinSqft] = useState("");
  const [maxSqft, setMaxSqft] = useState("");
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [keywords, setKeywords] = useState("");
  const [isNewConstruction, setIsNewConstruction] = useState(false);
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(0);
  const [showFilters, setShowFilters] = useState(false);

  // Build query args
  const searchArgs = useMemo(
    () => ({
      minPrice: minPrice ? Number(minPrice) : undefined,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      minBeds: minBeds !== "any" ? Number(minBeds) : undefined,
      minBaths: minBaths !== "any" ? Number(minBaths) : undefined,
      minSqft: minSqft ? Number(minSqft) : undefined,
      maxSqft: maxSqft ? Number(maxSqft) : undefined,
      propertyTypes: selectedTypes.length > 0 ? selectedTypes : undefined,
      keywords: keywords || undefined,
      isNewConstruction: isNewConstruction || undefined,
      sort,
      page,
      pageSize: PAGE_SIZE,
    }),
    [minPrice, maxPrice, minBeds, minBaths, minSqft, maxSqft, selectedTypes, keywords, isNewConstruction, sort, page]
  );

  // Through the search route (per-address limit, CLAUDE.md rule 5). A signed-in portal client's token goes with
  // it, so their agent's listings come back as before. At the limit the last results stay and a line says so.
  const { getToken } = useAuth();
  // Held in a ref: a search runs when the filters change, not when the sign-in helper does.
  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);
  const [results, setResults] = useState<SearchResults | undefined>(undefined);
  const [searchProblem, setSearchProblem] = useState("");
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const token = await getTokenRef.current({ template: "convex" }).catch(() => null);
      const answer = await callPublic<SearchResults>("/public/search", searchArgs, token);
      if (!current) return;
      if (answer.ok && answer.results) {
        setResults(answer.results);
        setSearchProblem("");
      } else if (!answer.ok) {
        setSearchProblem(answer.message);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [searchArgs]);

  // Log search activity
  const logActivity = useMutation(api.contactActivity.logPortalActivity);

  const handleSearch = useCallback(() => {
    setPage(0);
    logActivity({
      activityType: "search",
      metadata: { criteria: searchArgs, resultCount: results?.total ?? 0 },
    }).catch(() => {});
  }, [logActivity, searchArgs, results?.total]);

  const resetFilters = () => {
    setMinPrice("");
    setMaxPrice("");
    setMinBeds("any");
    setMinBaths("any");
    setMinSqft("");
    setMaxSqft("");
    setSelectedTypes([]);
    setKeywords("");
    setIsNewConstruction(false);
    setSort("newest");
    setPage(0);
  };

  const togglePropertyType = (type: string) => {
    setSelectedTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(price);

  const totalPages = results ? Math.ceil(results.total / PAGE_SIZE) : 0;

  return (
    <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
      {/* MLS Coming Soon Banner */}
      <div className="mb-10 rounded-md border border-info/20 bg-info-container p-4 text-center">
        <p className="font-medium text-info">
          Live MLS Data Coming Soon
        </p>
        <p className="mt-1 text-sm text-info/90">
          We&apos;re connecting to the Florida Gulf Coast MLS (FGCMLS). Browse
          sample listings below to preview the experience.
        </p>
      </div>

      <span aria-hidden className="gold-rule mb-5" />
      <h1 className="text-display-lg">Property Search</h1>

      {/* Mobile filter toggle */}
      <div className="mt-6 lg:hidden">
        <Button variant="outline" onClick={() => setShowFilters(!showFilters)}>
          {showFilters ? "Hide Filters" : "Show Filters"}
        </Button>
      </div>

      <div className="mt-6 flex flex-col gap-8 lg:mt-10 lg:flex-row">
        {/* Filter panel */}
        <aside
          className={`w-full shrink-0 space-y-4 lg:block lg:w-64 ${
            showFilters ? "block" : "hidden"
          }`}
        >
          <Card className="p-5">
            <h2 className="eyebrow mb-4">Filters</h2>

            {/* Price range */}
            <div className="mb-4">
              <Label className="mb-1.5">Price Range</Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  aria-label="Lowest price"
                  aria-describedby="search-price-help"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  className="px-2"
                />
                <span className="self-center text-sm text-muted-foreground">-</span>
                <Input
                  type="number"
                  aria-label="Highest price"
                  aria-describedby="search-price-help"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  className="px-2"
                />
              </div>
              <p id="search-price-help" className="mt-1.5 text-xs text-muted-foreground">
                Lowest, then highest, in dollars. Leave one empty for no limit.
              </p>
            </div>

            {/* Bedrooms */}
            <div className="mb-4">
              <Label htmlFor="search-beds" className="mb-1.5">Bedrooms</Label>
              <Select value={minBeds} onValueChange={(v) => v !== null && setMinBeds(v)}>
                <SelectTrigger id="search-beds" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any</SelectItem>
                  <SelectItem value="1">1+</SelectItem>
                  <SelectItem value="2">2+</SelectItem>
                  <SelectItem value="3">3+</SelectItem>
                  <SelectItem value="4">4+</SelectItem>
                  <SelectItem value="5">5+</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Bathrooms */}
            <div className="mb-4">
              <Label htmlFor="search-baths" className="mb-1.5">Bathrooms</Label>
              <Select value={minBaths} onValueChange={(v) => v !== null && setMinBaths(v)}>
                <SelectTrigger id="search-baths" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any</SelectItem>
                  <SelectItem value="1">1+</SelectItem>
                  <SelectItem value="2">2+</SelectItem>
                  <SelectItem value="3">3+</SelectItem>
                  <SelectItem value="4">4+</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Square footage */}
            <div className="mb-4">
              <Label className="mb-1.5">Square Feet</Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  aria-label="Smallest, in square feet"
                  aria-describedby="search-sqft-help"
                  value={minSqft}
                  onChange={(e) => setMinSqft(e.target.value)}
                  className="px-2"
                />
                <span className="self-center text-sm text-muted-foreground">-</span>
                <Input
                  type="number"
                  aria-label="Largest, in square feet"
                  aria-describedby="search-sqft-help"
                  value={maxSqft}
                  onChange={(e) => setMaxSqft(e.target.value)}
                  className="px-2"
                />
              </div>
              <p id="search-sqft-help" className="mt-1.5 text-xs text-muted-foreground">
                Smallest, then largest. Leave one empty for no limit.
              </p>
            </div>

            {/* Property type */}
            <div className="mb-4">
              <Label className="mb-1.5">Property Type</Label>
              <div className="space-y-2">
                {PROPERTY_TYPES.map((type) => (
                  <div key={type.value} className="flex items-center gap-2">
                    <Checkbox
                      id={`type-${type.value}`}
                      checked={selectedTypes.includes(type.value)}
                      onCheckedChange={() => togglePropertyType(type.value)}
                    />
                    <Label htmlFor={`type-${type.value}`} className="text-sm">{type.label}</Label>
                  </div>
                ))}
              </div>
            </div>

            {/* Keywords */}
            <div className="mb-4">
              <Label htmlFor="search-keywords" className="mb-1.5">Keywords</Label>
              <Input
                id="search-keywords"
                type="text"
                aria-describedby="search-keywords-help"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                className="px-2"
              />
              <p id="search-keywords-help" className="mt-1.5 text-xs text-muted-foreground">
                Words to look for in the home’s description, such as pool or lanai.
              </p>
            </div>

            {/* New construction toggle */}
            <div className="mb-5 flex items-center gap-2 border-t border-border pt-4">
              <Checkbox
                id="newConstruction"
                checked={isNewConstruction}
                onCheckedChange={(checked) => setIsNewConstruction(checked === true)}
              />
              <Label htmlFor="newConstruction" className="text-sm">New Construction Only</Label>
            </div>

            <div className="flex gap-2">
              <Button size="sm" onClick={handleSearch}>
                Search
              </Button>
              <Button variant="link" size="sm" onClick={resetFilters} className="text-muted-foreground">
                Reset
              </Button>
            </div>
          </Card>
        </aside>

        {/* Results */}
        <div className="min-w-0 flex-1">
          {/* Results header */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div>
              <p className="text-sm text-muted-foreground">
                {results ? `${results.total} listing${results.total !== 1 ? "s" : ""} found` : "Loading..."}
              </p>
              <p role="status" className="text-sm">
                {searchProblem}
              </p>
            </div>
            <Select value={sort} onValueChange={(v) => { if (v === null) return; setSort(v); setPage(0); }}>
              <SelectTrigger aria-label="Sort by">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Listings. There is no map view: the map feature was removed on 3 December 2026. */}
          <>
              {/* List view */}
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {results?.listings.map((listing: any) => (
                  <a
                    key={listing._id}
                    href={`/portal/listings/${listing._id}`}
                    className="group overflow-hidden rounded-md bg-card shadow-soft ring-1 ring-foreground/[0.07] transition-shadow hover:shadow-md"
                  >
                    <div className="aspect-[4/3] bg-muted relative">
                      {listing.photoUrls?.[0] ? (
                        <div className="flex h-full items-center justify-center bg-muted text-sm text-muted-foreground">
                          Photo placeholder
                        </div>
                      ) : (
                        <div className="flex h-full items-center justify-center bg-muted text-sm text-muted-foreground">
                          No photo
                        </div>
                      )}
                      {listing.isNewConstruction && (
                        <span className="absolute left-3 top-3 inline-flex h-5 items-center rounded-sm bg-success-container px-2 text-xs font-medium text-success">
                          New Construction
                        </span>
                      )}
                      {listing.openHouses?.length > 0 && (
                        <span className="absolute right-3 top-3 inline-flex h-5 items-center rounded-sm bg-info-container px-2 text-xs font-medium text-info">
                          Open House
                        </span>
                      )}
                    </div>
                    <div className="p-5">
                      <p className="font-display text-2xl tabular-nums text-primary">{formatPrice(listing.price)}</p>
                      <p className="mt-1.5 text-sm font-medium">{listing.address}</p>
                      <p className="text-xs text-muted-foreground">
                        {listing.city}, {listing.state} {listing.zip}
                      </p>
                      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-xs tabular-nums text-muted-foreground">
                        {listing.beds !== undefined && <span>{listing.beds} bed{listing.beds !== 1 ? "s" : ""}</span>}
                        {listing.baths !== undefined && <span>{listing.baths} bath{listing.baths !== 1 ? "s" : ""}</span>}
                        {listing.sqft !== undefined && listing.sqft > 0 && (
                          <span>{listing.sqft.toLocaleString()} sqft</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs capitalize text-muted-foreground">
                        {listing.propertyType?.replace(/([A-Z])/g, " $1").trim()}
                      </p>
                    </div>
                  </a>
                ))}
              </div>

              {results?.listings.length === 0 && (
                <p className="py-16 text-center text-sm text-muted-foreground">
                  No listings match your search criteria. Try adjusting your filters.
                </p>
              )}
          </>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
              <span className="text-sm text-muted-foreground">
                Page {page + 1} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page === 0}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages - 1}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
