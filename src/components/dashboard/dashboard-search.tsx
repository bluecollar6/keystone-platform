"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useConvexAuth } from "convex/react";
import { api as _api } from "../../../convex/_generated/api";
import { Search, User, Home, X } from "lucide-react";
import { Input } from "@/components/ui/input";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

export function DashboardSearch() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);

  // Debounce search input
  useEffect(() => {
    if (!query.trim()) {
      setDebouncedQuery("");
      return;
    }
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Query contacts and listings when debounced query is non-empty
  const { isAuthenticated } = useConvexAuth();
  const shouldQuery = isAuthenticated && !!debouncedQuery;
  const contacts = useQuery(
    api.contacts.list,
    shouldQuery ? { search: debouncedQuery, limit: 5 } : "skip"
  );
  const listings = useQuery(
    api.listings.list,
    shouldQuery ? { search: debouncedQuery } : "skip"
  );

  // Limit listings to 5
  const limitedListings = listings?.slice(0, 5);

  const hasResults = (contacts && contacts.length > 0) || (limitedListings && limitedListings.length > 0);
  const showDropdown = open && debouncedQuery && (hasResults || contacts !== undefined);

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSubmit = () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    router.push(`/dashboard/contacts?search=${encodeURIComponent(trimmed)}`);
    setQuery("");
    setOpen(false);
  };

  const handleSelect = (href: string) => {
    router.push(href);
    setQuery("");
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <Search
        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
        strokeWidth={1.5}
      />
      <Input
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            handleSubmit();
          }
          if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        placeholder="Search contacts, properties, or leads..."
        className="w-80 rounded-full border-none bg-surface-container-low py-2.5 pl-10 pr-10 text-on-surface placeholder:text-on-surface-variant/60 focus:ring-2 focus:ring-primary-gold"
      />
      {query && (
        <button
          type="button"
          onClick={() => { setQuery(""); setOpen(false); }}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant/60 hover:text-on-surface-variant"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      )}

      {/* Results Dropdown */}
      {showDropdown && (
        <div className="absolute left-0 top-full z-50 mt-2 w-96 rounded-xl border border-outline-variant/20 bg-surface-container-lowest shadow-lg overflow-hidden">
          {/* Contacts */}
          {contacts && contacts.length > 0 && (
            <div>
              <div className="px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-on-surface-variant/60">
                Contacts
              </div>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {contacts.map((contact: any) => (
                <button
                  key={contact._id}
                  type="button"
                  onClick={() => handleSelect(`/dashboard/contacts/${contact._id}`)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-container-low"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-container-high text-[10px] font-bold text-on-surface-variant">
                    <User className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-on-surface truncate">{contact.primaryName}</p>
                    <p className="text-xs text-on-surface-variant truncate">
                      {contact.primaryEmail || contact.primaryPhone || "No contact info"}
                    </p>
                  </div>
                  {contact.behavioralScore !== undefined && (
                    <span className="shrink-0 text-xs font-bold text-primary-gold">{contact.behavioralScore}</span>
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Listings */}
          {limitedListings && limitedListings.length > 0 && (
            <div>
              {contacts && contacts.length > 0 && (
                <div className="border-t border-outline-variant/10" />
              )}
              <div className="px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-on-surface-variant/60">
                Listings
              </div>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {limitedListings.map((listing: any) => (
                <button
                  key={listing._id}
                  type="button"
                  onClick={() => handleSelect(`/dashboard/transactions`)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-container-low"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-container-high text-[10px] font-bold text-on-surface-variant">
                    <Home className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-on-surface truncate">{listing.address}</p>
                    <p className="text-xs text-on-surface-variant truncate">
                      {listing.city}, {listing.state} · {listing.mlsStatus ?? "Active"}
                    </p>
                  </div>
                  {listing.price && (
                    <span className="shrink-0 text-xs font-bold text-primary-gold">
                      ${listing.price.toLocaleString()}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {/* No results */}
          {contacts !== undefined && listings !== undefined && !hasResults && (
            <div className="px-4 py-6 text-center text-sm text-on-surface-variant">
              No results for &ldquo;{debouncedQuery}&rdquo;
            </div>
          )}

          {/* Loading */}
          {(contacts === undefined || listings === undefined) && (
            <div className="px-4 py-4 text-center text-xs text-on-surface-variant">
              Searching...
            </div>
          )}

          {/* Footer */}
          <div className="border-t border-outline-variant/10 px-4 py-2">
            <button
              type="button"
              onClick={handleSubmit}
              className="w-full text-center text-xs font-medium text-primary-gold hover:underline"
            >
              Search all contacts for &ldquo;{query}&rdquo; →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
