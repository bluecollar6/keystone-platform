"use client";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCanEdit } from "@/hooks/use-can-edit";
import { ArrowDownUp, ArrowLeft, Plus, Upload, Users } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { NativeSelect } from "@/components/ui/native-select";
import { developmentFeaturesEnabled } from "@/lib/feature-readiness";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ContactDetails } from "./contact-details";
import { TagBadge } from "@/components/shared/tag-badge";
const ContactForm = dynamic(
  () => import("./contact-form").then((m) => m.ContactForm),
  { loading: () => <p role="status" className="text-sm text-muted-foreground">Loading contact form…</p> },
);
const PAGE_SIZE = 25;
const SOURCES = [
  ["all", "All sources"],
  ["website", "Website"],
  ["openHouse", "Open house"],
  ["referral", "Referral"],
  ["socialMedia", "Social media"],
  ["manual", "I already knew them"],
  ["other", "Other"],
] as const;
type Sort = "name" | "createdAt" | "lastContactedAt" | "behavioralScore";
export function ContactWorkspace({
  selectedId,
}: {
  selectedId?: Id<"contacts">;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [source, setSource] = useState(params.get("source") ?? "all");
  const [tag, setTag] = useState(params.get("tag") ?? "all");
  const [reach, setReach] = useState(params.get("reach") === "unsubscribed" ? "unsubscribed" : "all");
  const [sort, setSort] = useState<Sort>(() => {
    const value = params.get("sort");
    return value === "createdAt" || value === "lastContactedAt" || (developmentFeaturesEnabled && value === "behavioralScore") ? value : "name";
  });
  const [descending, setDescending] = useState(params.get("order") === "desc");
  const [page, setPage] = useState(() => Math.max(0, Number.parseInt(params.get("page") ?? "0", 10) || 0));
  const [creating, setCreating] = useState(params.get("new") === "true");
  const writable = useCanEdit();
  const filtered =
    Boolean(search) || source !== "all" || tag !== "all" || reach !== "all";
  const contacts = useAuthedQuery(api.contacts.list, {
    search: search.trim() || undefined,
    source: source !== "all" ? source : undefined,
    tag: tag !== "all" ? tag : undefined,
  }) as Doc<"contacts">[] | undefined;
  const tagOptions = useAuthedQuery(api.tags.list, {}) as
    | { name: string; count: number }[]
    | undefined;
  const sorted = useMemo(
    () =>
      (contacts ?? [])
        .filter((contact) => reach === "all" || contact.unsubscribed)
        .sort((a, b) => {
        const result =
          sort === "name"
            ? a.primaryName.localeCompare(b.primaryName)
            : (a[sort] ?? 0) - (b[sort] ?? 0);
        return descending ? -result : result;
      }),
    [contacts, sort, descending, reach],
  );
  const safePage = Math.min(
    page,
    Math.max(0, Math.ceil(sorted.length / PAGE_SIZE) - 1),
  );
  const rows = sorted.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const active = selectedId ?? rows[0]?._id;
  const query = new URLSearchParams();
  if (search) query.set("search", search);
  if (source !== "all") query.set("source", source);
  if (tag !== "all") query.set("tag", tag);
  if (reach !== "all") query.set("reach", reach);
  if (sort !== "name") query.set("sort", sort);
  if (descending) query.set("order", "desc");
  if (page) query.set("page", String(page));
  const queryString = query.size ? `?${query.toString()}` : "";
  const closeForm = (savedId?: Id<"contacts">) => {
    setCreating(false);
    // Open the person who was just saved, so the next step is right there.
    if (typeof savedId === "string") {
      router.push(`/dashboard/contacts/${savedId}`);
    } else if (params.get("new") === "true") {
      router.replace(`/dashboard/contacts${queryString}`, { scroll: false });
    }
  };
  return (
    <div className="w-full min-w-0">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-5 sm:mb-10">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 className="text-2xl tracking-tight">Contacts</h1>
            {contacts !== undefined && (
              <span className="text-sm tabular-nums text-muted-foreground">
                {sorted.length} {sorted.length === 1 ? "contact" : "contacts"}
              </span>
            )}
          </div>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Your people, households, and next steps.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {writable ? (
            <Link
              href="/dashboard/contacts/import"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-input bg-paper px-4 text-sm font-medium tracking-[0.01em] transition-colors hover:border-gold/60 hover:bg-secondary-fixed"
            >
              <Upload className="h-4 w-4" strokeWidth={1.5} />
              Import Contacts
            </Link>
          ) : (
            <Button variant="outline" disabled>
              Import Contacts
            </Button>
          )}
          <Button disabled={!writable} onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Add Contact
          </Button>
        </div>
      </div>
      <div className="grid min-w-0 gap-8 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-10 xl:gap-12">
        <aside
          aria-label="Contact index"
          className={`min-w-0 self-start overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-foreground/[0.07] ${selectedId || creating ? "hidden lg:block" : ""}`}
        >
          <div className="space-y-3 border-b p-4 sm:p-5">
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search contacts…"
              aria-label="Search contacts"
            />
            <div className="grid grid-cols-2 gap-2">
              <NativeSelect
                aria-label="Contact source"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  setPage(0);
                }}
                className="w-full text-base sm:text-sm"
              >
                {SOURCES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label="Contact tag"
                value={tag}
                onChange={(e) => {
                  setTag(e.target.value);
                  setPage(0);
                }}
                className="w-full text-base sm:text-sm"
              >
                <option value="all">All tags</option>
                {tag !== "all" && !tagOptions?.some((option) => option.name === tag) && (
                  <option value={tag}>{tag}</option>
                )}
                {(tagOptions ?? []).map((option) => (
                  <option key={option.name} value={option.name}>
                    {option.name} ({option.count})
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label="Email status"
                value={reach}
                onChange={(e) => {
                  setReach(e.target.value);
                  setPage(0);
                }}
                className="w-full text-base sm:text-sm"
              >
                <option value="all">Everyone</option>
                <option value="unsubscribed">Unsubscribed only</option>
              </NativeSelect>
              <NativeSelect
                aria-label="Sort contacts"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as Sort);
                  setPage(0);
                }}
                className="w-full text-base sm:text-sm"
              >
                <option value="name">Name</option>
                <option value="createdAt">Date added</option>
                <option value="lastContactedAt">Last contact</option>
                {developmentFeaturesEnabled && (
                  <option value="behavioralScore">Score</option>
                )}
              </NativeSelect>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
              <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.16em]">All contacts</span>
              <button
                aria-label="Reverse contact sort order"
                className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors hover:text-primary"
                onClick={() => setDescending((value) => !value)}
              >
                <ArrowDownUp className="h-3 w-3" strokeWidth={1.5} />
                {descending ? "Descending" : "Ascending"}
              </button>
            </div>
          </div>
          <div className="max-h-[60vh] overflow-y-auto lg:max-h-[calc(100dvh-26rem)] lg:min-h-64">
            {contacts === undefined ? (
              <p role="status" className="px-5 py-6 text-sm text-muted-foreground">
                Loading contacts…
              </p>
            ) : rows.length ? (
              rows.map((contact) => (
                <Link
                  key={contact._id}
                  href={`/dashboard/contacts/${contact._id}${queryString}`}
                  aria-current={active === contact._id ? "page" : undefined}
                  className="relative block border-b border-border/70 px-5 py-3.5 text-sm transition-colors before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-gold before:opacity-0 last:border-b-0 hover:bg-secondary-fixed aria-[current=page]:bg-muted aria-[current=page]:before:opacity-100"
                >
                  <span className="block break-words font-medium text-foreground">
                    {contact.primaryName}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {contact.spouseName ??
                      contact.primaryEmail ??
                      contact.primaryPhone ??
                      "Contact details"}
                  </span>
                  {contact.unsubscribed || contact.tags?.length ? (
                    <span className="mt-2 flex flex-wrap gap-1">
                      {contact.unsubscribed && (
                        <span className="inline-flex h-5 items-center rounded-md bg-error-container px-2 text-xs font-medium text-error">
                          Unsubscribed
                        </span>
                      )}
                      {(contact.tags ?? []).map((name) => (
                        <TagBadge key={name} name={name} />
                      ))}
                    </span>
                  ) : null}
                </Link>
              ))
            ) : (
              <div className="space-y-3 px-5 py-8 text-sm leading-6 text-muted-foreground">
                <p>
                  {filtered
                    ? "Nobody matches that search or filter."
                    : "No contacts yet."}
                </p>
                {!filtered && writable && (
                  <Link
                    href="/dashboard/contacts/import"
                    className="inline-flex font-medium text-primary underline decoration-gold/60 lg:hidden"
                  >
                    Import my contacts
                  </Link>
                )}
                {filtered && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearch("");
                      setSource("all");
                      setTag("all");
                      setReach("all");
                      setPage(0);
                    }}
                  >
                    Clear search and filters
                  </Button>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-secondary-fixed/60 px-4 py-3 sm:px-5">
            {contacts?.length === 500 && (
              <p role="status" className="w-full rounded-md bg-warning-container px-3 py-2 text-xs leading-5 text-warning">
                Showing the first 500 matches by name. Search or filter to
                find anyone not shown.
              </p>
            )}
            <p className="text-xs tabular-nums text-muted-foreground">
              {sorted.length
                ? `${safePage * PAGE_SIZE + 1}–${Math.min((safePage + 1) * PAGE_SIZE, sorted.length)} of ${sorted.length}`
                : "0 contacts"}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={safePage === 0}
                onClick={() => setPage((value) => Math.max(0, value - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={(safePage + 1) * PAGE_SIZE >= sorted.length}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </aside>
        <div
          className={`min-w-0 ${!selectedId && !creating ? "hidden lg:block" : ""}`}
        >
          {selectedId && (
            <Link
              href={`/dashboard/contacts${queryString}`}
              className="mb-6 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary hover:underline lg:hidden"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
              Back to contacts
            </Link>
          )}
          {creating ? (
            <div className="max-w-3xl rounded-xl bg-card p-5 shadow-soft ring-1 ring-foreground/[0.07] sm:p-8">
              <h2 className="text-2xl">New Contact</h2>
              <span aria-hidden="true" className="gold-rule mb-7 mt-4" />
              {writable ? (
                <ContactForm onSave={closeForm} onCancel={() => closeForm()} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Your role does not allow editing contacts.
                </p>
              )}
            </div>
          ) : active ? (
            <ContactDetails key={active} contactId={active} />
          ) : (
            <div className="flex flex-col items-start px-2 py-10 sm:px-8 sm:py-16">
              <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-gold-wash text-gold-deep ring-1 ring-gold/25">
                <Users className="h-6 w-6" strokeWidth={1.25} />
              </span>
              <h2 className="mt-6 text-2xl">
                Your relationships start here
              </h2>
              <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
                Bring in the list you already have, or add one person to see
                how it works. Each contact keeps their household, addresses,
                notes, and follow-ups in one place.
              </p>
              {writable && (
                <div className="mt-7 flex flex-wrap gap-3">
                  <Link
                    href="/dashboard/contacts/import"
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium tracking-[0.01em] text-primary-foreground shadow-sm transition-all hover:bg-forest-soft hover:shadow-md"
                  >
                    <Upload className="h-4 w-4" strokeWidth={1.5} />
                    Import my contacts
                  </Link>
                  <Button variant="outline" onClick={() => setCreating(true)}>
                    <Plus className="h-4 w-4" strokeWidth={1.5} />
                    Add one person
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
