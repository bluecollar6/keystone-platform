"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCanEdit } from "@/hooks/use-can-edit";
import { ArrowDownUp, ArrowLeft, Plus, Upload, Users } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useContactPages } from "@/hooks/use-contact-pages";
import { CONTACT_COUNT_CEILING, contactSearchText } from "../../../convex/lib/contactPaging";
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
/** The list's search, filters, order and page as the address gives them; anything unknown falls back to the default. */
function fromAddress(params: URLSearchParams) {
  const source = params.get("source");
  const sort = params.get("sort");
  return {
    search: params.get("search") ?? "",
    source: SOURCES.some(([known]) => known === source) ? (source as string) : "all",
    tag: params.get("tag") ?? "all",
    reach: params.get("reach") === "unsubscribed" ? "unsubscribed" : "all",
    sort: (sort === "createdAt" || sort === "lastContactedAt" || (developmentFeaturesEnabled && sort === "behavioralScore")
      ? sort
      : "name") as Sort,
    descending: params.get("order") === "desc",
    page: Math.max(0, Number.parseInt(params.get("page") ?? "0", 10) || 0),
    creating: params.get("new") === "true",
  };
}
/** The address for a list state: only what differs from the defaults, in a fixed order. */
function toAddress(list: { search: string; source: string; tag: string; reach: string; sort: Sort; descending: boolean; page: number }) {
  const query = new URLSearchParams();
  if (list.search) query.set("search", list.search);
  if (list.source !== "all") query.set("source", list.source);
  if (list.tag !== "all") query.set("tag", list.tag);
  if (list.reach !== "all") query.set("reach", list.reach);
  if (list.sort !== "name") query.set("sort", list.sort);
  if (list.descending) query.set("order", "desc");
  if (list.page) query.set("page", String(list.page));
  return query.toString();
}
type Row = ReturnType<typeof useContactPages>["results"][number];
/**
 * What the list last showed, for one workspace, search, filter and order. Opening a person (or coming back) moves
 * to another route, which starts the paged list again from its first page; these rows stay on screen meanwhile
 * instead of the list blanking to "Loading contacts…".
 */
let lastShown: { scope: string; rows: Row[]; exhausted: boolean; overCeiling: boolean } | null = null;
export function ContactWorkspace({
  selectedId,
}: {
  selectedId?: Id<"contacts">;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const [initial] = useState(() => fromAddress(params));
  const [search, setSearch] = useState(initial.search);
  const [source, setSource] = useState(initial.source);
  const [tag, setTag] = useState(initial.tag);
  const [reach, setReach] = useState(initial.reach);
  const [sort, setSort] = useState<Sort>(initial.sort);
  const [descending, setDescending] = useState(initial.descending);
  const [page, setPage] = useState(initial.page);
  // "Last" pressed while more can still load: the list (as it was then) loads to its end, then opens its last page.
  // It remembers whether the list had already gone past 2,000, which stays true while the rest loads.
  const [lastFor, setLastFor] = useState<{ key: string; over: boolean } | null>(null);
  const [creating, setCreating] = useState(initial.creating);
  const writable = useCanEdit();
  // The server searches, filters and sorts everyone; the pages arrive already in order.
  const list = useContactPages({
    sort,
    descending,
    search,
    source: source !== "all" ? source : undefined,
    tag: tag !== "all" ? tag : undefined,
    unsubscribedOnly: reach === "unsubscribed",
    needed: lastFor === null ? (page + 1) * PAGE_SIZE : Number.MAX_SAFE_INTEGER,
  });
  // The address follows the list (with the search that was sent, so not every keystroke), replacing the current
  // history entry: Back then returns to the list as it was. Next keeps useSearchParams in step with these writes.
  const address = toAddress({ search: list.search, source, tag, reach, sort, descending, page });
  // Written once the search box and the sent search agree, so a search still on its way is never written over
  // the entry Back has just returned to.
  const settled = contactSearchText(search) === list.search;
  // A write while a click is still navigating would cancel it (Next handles a write by restoring the current page),
  // so writes wait: for this screen's own navigations until the open person changes (at most 10 seconds), and for a
  // link pressed anywhere else on the page, a moment. A write that had to wait is tried again afterwards.
  const holdUntil = useRef(0);
  const [retry, setRetry] = useState(0);
  const holdForNavigation = () => {
    holdUntil.current = Date.now() + 10_000;
  };
  // A plain click on one of this screen's links (not one opening a new tab).
  const holdForClick = (event: MouseEvent) => {
    if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) holdForNavigation();
  };
  useEffect(() => {
    const press = (event: Event) => {
      if (event.target instanceof Element && event.target.closest("a[href]")) {
        holdUntil.current = Math.max(holdUntil.current, Date.now() + 1000);
      }
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Enter") press(event);
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", key, true);
    };
  }, []);
  // The navigation landed (another person, or back to the list): nothing is pending any more.
  useEffect(() => {
    holdUntil.current = 0;
  }, [selectedId]);
  useEffect(() => {
    if (!settled) return;
    const target = address ? `?${address}` : "";
    if (window.location.search === target) return;
    const wait = holdUntil.current - Date.now();
    if (wait > 0) {
      const timer = setTimeout(() => setRetry((count) => count + 1), Math.min(wait, 1000) + 10);
      return () => clearTimeout(timer);
    }
    window.history.replaceState(null, "", `${window.location.pathname}${target}`);
  }, [address, settled, selectedId, retry]);
  // The address changed and not because of the write above (Back, Forward, the Contacts link in the menu, a link
  // from elsewhere): the list takes its state from the address, as a fresh visit would.
  const seen = params.toString();
  const [lastSeen, setLastSeen] = useState(seen);
  if (seen !== lastSeen) {
    setLastSeen(seen);
    if (seen !== address) {
      const next = fromAddress(params);
      setSearch(next.search);
      setSource(next.source);
      setTag(next.tag);
      setReach(next.reach);
      setSort(next.sort);
      setDescending(next.descending);
      setPage(next.page);
      setCreating(next.creating);
      setLastFor(null);
    }
  }
  // Opening another person, or going Back to the list, closes the add form and drops a Last still loading, as a
  // fresh screen did when the list and the person were separate pages.
  const [shownId, setShownId] = useState(selectedId);
  if (selectedId !== shownId) {
    setShownId(selectedId);
    setCreating(params.get("new") === "true");
    setLastFor(null);
  }
  // Judged on the search actually sent, so emptying the box never shows "No contacts yet." for a moment.
  const filtered =
    Boolean(list.search) || source !== "all" || tag !== "all" || reach !== "all";
  // A new order or filter keeps the previous rows on screen until its first page arrives.
  const firstPage = list.status === "LoadingFirstPage";
  const org = useAuthedQuery(api.organizations.getCurrent, {}) as { _id: string } | undefined;
  const orderKey = JSON.stringify([sort, descending, list.search, source, tag, reach]);
  const scope = org?._id ? `${org._id}|${orderKey}` : null;
  // Just opened (or come back to) with the same list the screen showed a moment ago: show it while it reloads.
  const reused = firstPage && !list.stale && scope !== null && lastShown?.scope === scope ? lastShown : null;
  useEffect(() => {
    if (scope && !firstPage) {
      lastShown = { scope, rows: list.results, exhausted: list.exhausted, overCeiling: list.overCeiling };
    }
  });
  const view = reused
    ? {
        results: reused.rows,
        exhausted: reused.exhausted,
        overCeiling: reused.overCeiling,
        stillLooking: !reused.exhausted && !reused.overCeiling,
        staleEveryone: false,
      }
    : list;
  const loadingFirst = firstPage && !reused;
  // Only for the list it was pressed on: a new search, filter or order drops it.
  const goingLast = lastFor?.key === orderKey;
  const overCeiling = view.overCeiling || (goingLast && Boolean(lastFor?.over));
  const tagList = useAuthedQuery(api.tags.list, {}) as
    | { tags: { name: string; count: number }[]; complete: boolean }
    | undefined;
  const tagOptions = tagList?.tags;
  const sorted = view.results;
  // Until everyone has been looked through, a later page may still be on its way, so it is not cut back. While a
  // new order loads, the page stays where the previous rows put it.
  const safePage = view.exhausted || view.staleEveryone
    ? Math.min(page, Math.max(0, Math.ceil(sorted.length / PAGE_SIZE) - 1))
    : page;
  const lastPage = Math.max(0, Math.ceil(sorted.length / PAGE_SIZE) - 1);
  if (lastFor !== null && (!goingLast || (view.exhausted && !loadingFirst))) {
    // Everyone has been looked through: the last page is known now.
    if (goingLast) setPage(lastPage);
    setLastFor(null);
  }
  const rows = sorted.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  // Nothing to show for this page yet: never an empty message while the first page of an order is on its way.
  const loadingRows = loadingFirst && !rows.length;
  const firstRow = safePage * PAGE_SIZE + 1;
  const lastRow = Math.min((safePage + 1) * PAGE_SIZE, sorted.length);
  // What the numbers can truthfully say: exact once everyone has been looked through, otherwise what is known.
  const number = (n: number) => n.toLocaleString("en-US");
  const ceiling = number(CONTACT_COUNT_CEILING);
  const total = loadingFirst
    ? null
    : view.exhausted
      ? `${number(sorted.length)} ${sorted.length === 1 ? "contact" : "contacts"}`
      : overCeiling
        ? filtered
          ? `${number(sorted.length)} found so far`
          : `More than ${ceiling} contacts`
        : null;
  const shown = `${number(firstRow)}–${number(lastRow)}`;
  const range = loadingFirst
    ? "Loading…"
    : !rows.length
      ? view.exhausted
        ? "0 contacts"
        : ""
      : view.exhausted
        ? `${shown} of ${number(sorted.length)}`
        : overCeiling
          ? filtered
            ? `${shown} of ${number(sorted.length)} found so far`
            : `${shown} of more than ${ceiling}`
          : shown;
  const looking = !loadingFirst && view.stillLooking && (rows.length < PAGE_SIZE || goingLast);
  const active = selectedId ?? rows[0]?._id;
  const linkQuery = toAddress({ search, source, tag, reach, sort, descending, page });
  const queryString = linkQuery ? `?${linkQuery}` : "";
  // The list's search, filters, order and page as they are when the save finishes, not when it was pressed.
  const latestQuery = useRef(queryString);
  useEffect(() => {
    latestQuery.current = queryString;
  });
  // A new order or filter starts at the top of the list box once its first page is in.
  const listBox = useRef<HTMLDivElement>(null);
  const shownOrder = useRef(orderKey);
  useEffect(() => {
    if (loadingFirst || shownOrder.current === orderKey) return;
    shownOrder.current = orderKey;
    if (listBox.current) listBox.current.scrollTop = 0;
  }, [loadingFirst, orderKey]);
  // Only an empty workspace gets the welcome; while loading, or when a search finds nobody, the pane stays empty.
  const noContactsAtAll = !filtered && !loadingFirst && view.exhausted && sorted.length === 0;
  const closeForm = (savedId?: Id<"contacts">) => {
    setCreating(false);
    // Open the person who was just saved, so the next step is right there, keeping the list as it is.
    if (typeof savedId === "string") {
      holdForNavigation();
      router.push(`/dashboard/contacts/${savedId}${latestQuery.current}`);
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
            {total && (
              <span className="text-sm tabular-nums text-muted-foreground">
                {total}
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
              onClick={holdForClick}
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
                    {tagList?.complete ? `${option.name} (${option.count})` : option.name}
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
          <div ref={listBox} className="max-h-[60vh] overflow-y-auto lg:max-h-[calc(100dvh-26rem)] lg:min-h-64">
            {loadingRows ? (
              <p role="status" className="px-5 py-6 text-sm text-muted-foreground">
                Loading contacts…
              </p>
            ) : rows.length || looking ? (
              <>
              {rows.map((contact) => (
                <Link
                  key={contact._id}
                  href={`/dashboard/contacts/${contact._id}${queryString}`}
                  onClick={holdForClick}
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
              ))}
              {looking && (
                <p role="status" className="px-5 py-6 text-sm text-muted-foreground">
                  {filtered ? "Still looking through your contacts…" : "Loading more contacts…"}
                </p>
              )}
              </>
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
                    onClick={holdForClick}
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
            <p className="text-xs tabular-nums text-muted-foreground">
              {range}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={safePage === 0}
                onClick={() => {
                  setLastFor(null);
                  setPage(0);
                }}
              >
                First
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={safePage === 0}
                onClick={() => {
                  setLastFor(null);
                  setPage((value) => Math.max(0, value - 1));
                }}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={loadingFirst || (view.exhausted && (safePage + 1) * PAGE_SIZE >= sorted.length)}
                onClick={() => {
                  setLastFor(null);
                  setPage((value) => value + 1);
                }}
              >
                Next
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={loadingFirst || goingLast || (view.exhausted && safePage >= lastPage)}
                onClick={() => {
                  // Known end: go at once. Otherwise load until everyone has been looked through, then go.
                  if (view.exhausted) setPage(lastPage);
                  else setLastFor({ key: orderKey, over: view.overCeiling });
                }}
              >
                Last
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
              onClick={holdForClick}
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
            // Keyed by the page too, so an open edit or delete question closes on Back, as it did on separate pages.
            <ContactDetails key={`${selectedId ?? ""}:${active}`} contactId={active} />
          ) : noContactsAtAll ? (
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
                    onClick={holdForClick}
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
          ) : null}
        </div>
      </div>
    </div>
  );
}
