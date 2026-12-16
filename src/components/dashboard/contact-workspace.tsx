"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { useCanEdit } from "@/hooks/use-can-edit";
import { ArrowDownUp, ArrowLeft, Plus, Upload, Users } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { useContactPages } from "@/hooks/use-contact-pages";
import { CONTACT_COUNT_CEILING, contactSearchText } from "../../../convex/lib/contactPaging";
import { ACTIVITY_MEANING } from "../../../convex/lib/recentActivity";
import { NativeSelect } from "@/components/ui/native-select";
import { featureOn } from "@/lib/feature-readiness";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ContactDetails } from "./contact-details";
import { TagBadge } from "@/components/shared/tag-badge";
import {
  CONTACT_SOURCES as SOURCES,
  type ContactListState,
  type ContactSort as Sort,
  arrivalSettled,
  arrivedByBackForwardOrReload,
  contactListFromAddress,
  contactListToAddress,
  entryToRestore,
  forgetContactLists,
  isContactsScreenPath,
  navigationApi,
  recallContactList,
  rememberContactList,
  sameContactList,
  TAB_LIST,
} from "@/lib/contact-list-memory";
const ContactForm = dynamic(
  () => import("./contact-form").then((m) => m.ContactForm),
  { loading: () => <p role="status" className="text-sm text-muted-foreground">Loading contact form…</p> },
);
const PAGE_SIZE = 25;
/**
 * Back, Forward and a reload return to the list as it was: page, search, sort and filters. This screen never
 * writes to the browser's address or history to do it (no history.replaceState or pushState at all). Next's
 * router rewrites the current entry from its own record of the address whenever its state changes, and a write
 * from the page turns into a "restore" that can cancel a click still loading (next 16.4.6, app-router.js).
 * Instead the list is remembered per history entry (src/lib/contact-list-memory.ts), keyed by the browser's own
 * key for the entry, and the address stays the plain one Next shows. Person links still carry the list in their
 * address, so a person opened in a new tab shows the same list.
 */
function startingList(params: URLSearchParams, user: string | null): ContactListState {
  // With the Navigation API, the list remembered for the entry the screen opens on (Back, Forward, a reload; a
  // link from another page always starts from its address). Without it, the tab's one list, on Back, Forward or a
  // reload only.
  const key = navigationApi() ? entryToRestore() : arrivedByBackForwardOrReload() ? TAB_LIST : null;
  return (key ? recallContactList(user, key) : null) ?? contactListFromAddress(params);
}
/** How long a clicked row stays open on the right while the address has not yet caught up with it. */
const PIN_HOLD_MS = 2000;
const toAddress = contactListToAddress;
/** True when this render may read the browser; false only while a page rendered on the server is being hydrated. */
const subscribeNothing = () => () => {};
type Row = ReturnType<typeof useContactPages>["results"][number];
/**
 * What the list last showed, for one workspace, search, filter and order. Opening a person (or coming back) moves
 * to another route, which starts the paged list again from its first page; these rows stay on screen meanwhile
 * instead of the list blanking to "Loading contacts…".
 */
let lastShown: { scope: string; rows: Row[]; exhausted: boolean; overCeiling: boolean } | null = null;
/**
 * The line under a name in the list: the first household member, and how many more there are (lib/household); with
 * none, the email, the phone, or "Contact details", as it always was. Found through a household member while
 * searching (the server says who), that person.
 */
export function householdLine(contact: {
  spouseName?: string;
  moreHouseholdNames?: string[];
  matchedHousehold?: string;
  primaryEmail?: string;
  primaryPhone?: string;
}): string {
  // Only for a household of more than two: with one member the line already names them, as it always did.
  if (contact.matchedHousehold !== undefined && contact.moreHouseholdNames?.length) return `${contact.matchedHousehold} (household)`;
  const names = [...(contact.spouseName !== undefined ? [contact.spouseName] : []), ...(contact.moreHouseholdNames ?? [])];
  if (names.length > 1) return `${names[0]} and ${names.length - 1} more`;
  return names[0] ?? contact.primaryEmail ?? contact.primaryPhone ?? "Contact details";
}

export function ContactWorkspace({
  selectedId,
}: {
  selectedId?: Id<"contacts">;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const { user, isLoaded: userLoaded, isSignedIn } = useUser();
  const userId = user?.id ?? null;
  // Storage is read only after hydration and once the person is known, so the first render matches the server's.
  const clientReady = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const canDecide = clientReady && userLoaded !== false;
  const [initial] = useState(() => (canDecide ? startingList(params, userId) : contactListFromAddress(params)));
  const [decided, setDecided] = useState(canDecide);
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
  const [creating, setCreating] = useState(params.get("new") === "true");
  // Set while a whole list is put back at once (Back, Forward, a reload): the controls and the rows keep showing
  // this one until the new list's first page has arrived, so the two always change together.
  const [showing, setShowing] = useState<ContactListState | null>(null);
  // Changed each time a whole list is put back, so its search is sent at once rather than after the typing pause.
  const [instant, setInstant] = useState(0);
  // The row just clicked stays open on the right while that person's page loads, whatever the list does meanwhile.
  const [pinned, setPinned] = useState<string | null>(null);
  // The person just added, shown at once while their page is on the way (never the one open before the add form).
  const [justAdded, setJustAdded] = useState<Id<"contacts"> | null>(null);
  const writable = useCanEdit();
  const current: ContactListState = { search, source, tag, reach, sort, descending, page };
  const latest = useRef(current);
  useEffect(() => {
    latest.current = current;
  });
  // The server searches, filters and sorts everyone; the pages arrive already in order.
  const list = useContactPages({
    sort,
    descending,
    search,
    source: source !== "all" ? source : undefined,
    tag: tag !== "all" ? tag : undefined,
    unsubscribedOnly: reach === "unsubscribed",
    needed: lastFor === null ? (page + 1) * PAGE_SIZE : Number.MAX_SAFE_INTEGER,
    instant,
  });
  // The list takes a whole remembered list at once (Back, Forward, a reload, the menu's Contacts).
  const adopt = useCallback((next: ContactListState) => {
    const now = latest.current;
    if (sameContactList(now, next)) return;
    setShowing((held) => held ?? now);
    setSearch(next.search);
    setSource(next.source);
    setTag(next.tag);
    setReach(next.reach);
    setSort(next.sort);
    setDescending(next.descending);
    setPage(next.page);
    setLastFor(null);
    setInstant((count) => count + 1);
    latest.current = next;
  }, []);
  // The history entry the list is remembered under.
  const listKey = useRef<string | null>(null);
  // A server-rendered page (a reload): once hydrated, the remembered list for this entry is put back. Worked out
  // once, so running this twice (React's development checks do) gives the same list.
  const hydratedStart = useRef<ContactListState | null>(null);
  useEffect(() => {
    if (decided || !canDecide) return;
    hydratedStart.current ??= startingList(params, userId);
    // Reads the browser's storage, which the server could not: the one moment the list is set from outside React.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDecided(true);
    adopt(hydratedStart.current);
  }, [decided, canDecide, adopt, params, userId]);
  // The screen has opened: a Back, Forward or reload it may have come by is used up.
  useEffect(() => {
    if (decided) arrivalSettled();
  }, [decided]);
  // Every change is remembered for this entry.
  useEffect(() => {
    if (!decided) return;
    listKey.current ??= navigationApi() ? entryToRestore() : TAB_LIST;
    if (listKey.current) rememberContactList(userId, listKey.current, { search, source, tag, reach, sort, descending, page });
  }, [decided, userId, search, source, tag, reach, sort, descending, page]);
  // Signing out forgets the remembered lists (they hold the search text typed).
  useEffect(() => {
    if (isSignedIn === false) forgetContactLists();
  }, [isSignedIn]);
  const screen = useRef<HTMLDivElement>(null);
  // The menu's Contacts, clicked while another entry is on its way: that new entry starts with this list.
  const freshNext = useRef<ContactListState | null>(null);
  useEffect(() => {
    const navigation = navigationApi();
    let alive = true;
    // Back, Forward, or a link that added an entry (opening a person, Return to contacts, after a delete): an
    // entry with a remembered list gets it back; a new one keeps the list as it is (or the menu's fresh one).
    const entryChanged = (key: string, url: string | null) => {
      let path = "";
      let opensForm = false;
      try {
        path = url ? new URL(url).pathname : "";
        opensForm = url ? new URL(url).searchParams.get("new") === "true" : false;
      } catch {
        path = "";
      }
      // Leaving the screen (Tasks, Today, the import): nothing to remember for that page.
      if (!alive || !isContactsScreenPath(path) || key === listKey.current) return;
      listKey.current = key;
      const fresh = freshNext.current;
      freshNext.current = null;
      const next = recallContactList(userId, key) ?? (fresh && path === "/dashboard/contacts" ? fresh : latest.current);
      rememberContactList(userId, key, next);
      setPinned(null);
      setJustAdded(null);
      // The add form belongs to the entry it was opened on: another entry shows it only if its address asks.
      setCreating(opensForm);
      adopt(next);
    };
    // The browser announces a new entry while Next is still drawing the page (its history write runs inside a
    // React insertion effect, where nothing may be changed), so the entry is read now and acted on just after.
    const entryChanging = () => {
      const entry = navigation?.currentEntry;
      if (!entry) return;
      const { key, url } = entry;
      queueMicrotask(() => entryChanged(key, url));
    };
    // A link outside this screen to the Contacts list (the menu's Contacts) starts the list fresh.
    const click = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || screen.current?.contains(link)) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== "/dashboard/contacts") return;
      const fresh = contactListFromAddress(url.searchParams);
      setPinned(null);
      setJustAdded(null);
      // Starting fresh closes an open add form too.
      setCreating(url.searchParams.get("new") === "true");
      if (navigation && url.pathname + url.search !== window.location.pathname + window.location.search) {
        // A new entry is on its way: this one keeps its list for Back, and the new one starts fresh.
        freshNext.current = fresh;
      } else {
        // The same address (Next replaces the entry), or no way to tell entries apart: fresh at once.
        adopt(fresh);
      }
    };
    navigation?.addEventListener("currententrychange", entryChanging);
    document.addEventListener("click", click, true);
    return () => {
      alive = false;
      navigation?.removeEventListener("currententrychange", entryChanging);
      document.removeEventListener("click", click, true);
    };
  }, [adopt, userId]);
  // A clicked row is shown only while its page is on the way: if the address has not named that person within
  // a moment (the visit was slow, cancelled by Back, or never began), the right side goes back to what it names.
  useEffect(() => {
    if (!pinned || pinned === selectedId) return;
    const timer = setTimeout(() => setPinned(null), PIN_HOLD_MS);
    return () => clearTimeout(timer);
  }, [pinned, selectedId]);
  // A link that opens the add form (?new=true), or leaving it.
  const wantsNew = params.get("new") === "true";
  const [sawNew, setSawNew] = useState(wantsNew);
  if (wantsNew !== sawNew) {
    setSawNew(wantsNew);
    setCreating(wantsNew);
  }
  // Opening another person, or going Back to the list, closes the add form and drops a Last still loading, as a
  // fresh screen did when the list and the person were separate pages.
  const [shownId, setShownId] = useState(selectedId);
  if (selectedId !== shownId) {
    setShownId(selectedId);
    setCreating(params.get("new") === "true");
    setLastFor(null);
    setPinned(null);
    setJustAdded(null);
  }
  // What the controls and rows show: the list being put back is shown only once its rows are here.
  const at = showing ?? current;
  // Any change made by hand shows at once.
  const touch = () => setShowing(null);
  // Judged on the search actually sent, so emptying the box never shows "No contacts yet." for a moment.
  const shownSearch = showing ? contactSearchText(showing.search) : list.search;
  const filtered =
    Boolean(shownSearch) || at.source !== "all" || at.tag !== "all" || at.reach !== "all";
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
  // The rows for the list being put back are here (or remembered): the controls and rows change together now.
  if (showing && contactSearchText(search) === list.search && (!firstPage || reused)) setShowing(null);
  const loadingFirst = (firstPage && !reused) || !decided;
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
    ? Math.min(at.page, Math.max(0, Math.ceil(sorted.length / PAGE_SIZE) - 1))
    : at.page;
  const lastPage = Math.max(0, Math.ceil(sorted.length / PAGE_SIZE) - 1);
  if (lastFor !== null && (!goingLast || (view.exhausted && !loadingFirst))) {
    // Everyone has been looked through: the last page is known now.
    if (goingLast) setPage(lastPage);
    setLastFor(null);
  }
  const rows = sorted.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  // Nothing to show for this page yet: never an empty message while the first page of an order is on its way.
  const loadingRows = (loadingFirst && !rows.length) || !decided;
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
  const active = justAdded ?? selectedId ?? (pinned as Id<"contacts"> | null) ?? rows[0]?._id;
  const linkQuery = toAddress({ ...at, page: safePage });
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
      setJustAdded(savedId);
      router.push(`/dashboard/contacts/${savedId}${latestQuery.current}`);
    } else if (params.get("new") === "true") {
      router.replace(`/dashboard/contacts${queryString}`, { scroll: false });
    }
  };
  return (
    <div ref={screen} className="w-full min-w-0">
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
              value={at.search}
              onChange={(e) => {
                touch();
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search contacts…"
              aria-label="Search contacts"
            />
            <div className="grid grid-cols-2 gap-2">
              <NativeSelect
                aria-label="Contact source"
                value={at.source}
                onChange={(e) => {
                  touch();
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
                value={at.tag}
                onChange={(e) => {
                  touch();
                  setTag(e.target.value);
                  setPage(0);
                }}
                className="w-full text-base sm:text-sm"
              >
                <option value="all">All tags</option>
                {at.tag !== "all" && !tagOptions?.some((option) => option.name === at.tag) && (
                  <option value={at.tag}>{at.tag}</option>
                )}
                {(tagOptions ?? []).map((option) => (
                  <option key={option.name} value={option.name}>
                    {tagList?.complete ? `${option.name} (${option.count})` : option.name}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label="Email status"
                value={at.reach}
                onChange={(e) => {
                  touch();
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
                value={at.sort}
                onChange={(e) => {
                  touch();
                  const next = e.target.value as Sort;
                  setSort(next);
                  // "Most active" means those first; any other order starts from its own beginning again after it.
                  if ((next === "behavioralScore") !== (at.sort === "behavioralScore")) setDescending(next === "behavioralScore");
                  setPage(0);
                }}
                className="w-full text-base sm:text-sm"
              >
                <option value="name">Name</option>
                <option value="createdAt">Date added</option>
                <option value="lastContactedAt">Last contact</option>
                {featureOn("behaviouralScore") && (
                  <option value="behavioralScore">Most active lately</option>
                )}
              </NativeSelect>
            </div>
            {featureOn("behaviouralScore") && at.sort === "behavioralScore" ?<p className="text-xs leading-5 text-muted-foreground">{ACTIVITY_MEANING}</p> : null}
            <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
              <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.16em]">All contacts</span>
              <button
                aria-label="Reverse contact sort order"
                className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors hover:text-primary"
                onClick={() => {
                  touch();
                  setDescending((value) => !value);
                }}
              >
                <ArrowDownUp className="h-3 w-3" strokeWidth={1.5} />
                {at.descending ? "Descending" : "Ascending"}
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
                  onClick={(event) => {
                    if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) setPinned(contact._id);
                  }}
                  aria-current={active === contact._id ? "page" : undefined}
                  className="relative block border-b border-border/70 px-5 py-3.5 text-sm transition-colors before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-gold before:opacity-0 last:border-b-0 hover:bg-secondary-fixed aria-[current=page]:bg-muted aria-[current=page]:before:opacity-100"
                >
                  <span className="block break-words font-medium text-foreground">
                    {contact.primaryName}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {householdLine(contact)}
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
                      touch();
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
                  touch();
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
                  touch();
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
                  touch();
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
                  touch();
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
            <ContactDetails
              key={`${selectedId ?? ""}:${active}`}
              contactId={active}
              onDeals={active === selectedId && params.get("show") === "deals"}
              show={active === selectedId ? params.get("show") : null}
            />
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
