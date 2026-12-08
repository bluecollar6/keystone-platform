import { CONTACT_SEARCH_MAX } from "../../convex/lib/contactPaging";
import { developmentFeaturesEnabled } from "@/lib/feature-readiness";

/**
 * Where the Contacts list keeps its search, filters, order and page, so Back,
 * Forward and a reload return to the list as it was, WITHOUT the screen ever
 * writing to the browser's address or history. (Next's router rewrites the
 * current entry from its own record whenever its state changes, and a history
 * write from the page can cancel a click that is still loading; see
 * docs in contact-workspace.tsx.)
 *
 * Each history entry is told apart by the browser's own key for it,
 * `navigation.currentEntry.key` (the Navigation API): read only, the same for
 * as long as the entry exists (Next's own rewrites and a reload keep it), and a
 * new one for every link that adds an entry. Where the browser has no Navigation
 * API, one list is kept for the tab, and it is used only when the screen is
 * reached by Back or Forward, or by reloading it.
 *
 * Kept in memory, and mirrored to sessionStorage (this tab only) so a reload
 * finds it. A browser that refuses sessionStorage (private mode, full) keeps it
 * in memory only. Only the list's own settings are stored, the search text the
 * agent typed being the only words, and it belongs to the person signed in:
 * anyone else signing in on the tab starts with nothing. Signing out on any
 * dashboard page forgets it (DashboardGuard). It is kept per person, not per
 * workspace: after switching workspace, Back can bring back the other
 * workspace's search or tag.
 */

export type ContactSort = "name" | "createdAt" | "lastContactedAt" | "behavioralScore";
export type ContactListState = {
  search: string;
  source: string;
  tag: string;
  reach: string;
  sort: ContactSort;
  descending: boolean;
  page: number;
};

export const CONTACT_SOURCES = [
  ["all", "All sources"],
  ["website", "Website"],
  ["openHouse", "Open house"],
  ["referral", "Referral"],
  ["socialMedia", "Social media"],
  ["manual", "I already knew them"],
  ["other", "Other"],
] as const;

export const DEFAULT_CONTACT_LIST: ContactListState = {
  search: "",
  source: "all",
  tag: "all",
  reach: "all",
  sort: "name",
  descending: false,
  page: 0,
};

/** Past this page (25,000 contacts in) a page number is taken as not real and the list starts at the top. */
const MAX_PAGE = 1000;
/** A tag name longer than this is not one the agent made. */
const MAX_TAG = 100;
/** Entries remembered at most; the oldest go first. */
export const REMEMBERED_LISTS = 30;
const STORE = "realplatform.contactList.v1";
/** The one list kept for the tab where the browser has no Navigation API. */
export const TAB_LIST = "tab";

/**
 * A list's settings from anywhere (the address, storage, an old or tampered
 * entry): anything unknown or out of range falls back to the default, and a
 * search is cut to 200 characters by whole characters.
 */
export function cleanContactList(raw: unknown): ContactListState {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (field: unknown) => (typeof field === "string" ? field : "");
  const source = text(value.source);
  const tag = text(value.tag);
  const sort = text(value.sort);
  const page = typeof value.page === "number" ? value.page : Number.NaN;
  return {
    search: Array.from(text(value.search)).slice(0, CONTACT_SEARCH_MAX).join(""),
    source: CONTACT_SOURCES.some(([known]) => known === source) ? source : "all",
    tag: tag && tag.length <= MAX_TAG ? tag : "all",
    reach: value.reach === "unsubscribed" ? "unsubscribed" : "all",
    sort: (sort === "createdAt" || sort === "lastContactedAt" || (developmentFeaturesEnabled && sort === "behavioralScore")
      ? sort
      : "name") as ContactSort,
    descending: value.descending === true,
    page: Number.isInteger(page) && page >= 0 && page <= MAX_PAGE ? page : 0,
  };
}

/** The list's settings as an address gives them (a person's link, an old bookmark), checked the same way. */
export function contactListFromAddress(params: URLSearchParams): ContactListState {
  const page = params.get("page");
  return cleanContactList({
    search: params.get("search") ?? "",
    source: params.get("source"),
    tag: params.get("tag"),
    reach: params.get("reach"),
    sort: params.get("sort"),
    descending: params.get("order") === "desc",
    page: page === null ? 0 : /^\d+$/.test(page) ? Number(page) : Number.NaN,
  });
}

/** The address for a list state (person links carry it): only what differs from the defaults, in a fixed order. */
export function contactListToAddress(list: ContactListState): string {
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

export function sameContactList(a: ContactListState, b: ContactListState): boolean {
  return (
    a.search === b.search &&
    a.source === b.source &&
    a.tag === b.tag &&
    a.reach === b.reach &&
    a.sort === b.sort &&
    a.descending === b.descending &&
    a.page === b.page
  );
}

type NavigationLike = {
  currentEntry: { key: string; url: string | null } | null;
  addEventListener(type: "currententrychange", listener: () => void): void;
  removeEventListener(type: "currententrychange", listener: () => void): void;
};

/** The browser's Navigation API, when it has one (checked each time, never assumed from the browser's version). */
export function navigationApi(): NavigationLike | null {
  if (typeof window === "undefined" || !("navigation" in window)) return null;
  const navigation = (window as unknown as { navigation?: NavigationLike }).navigation;
  return navigation?.currentEntry && typeof navigation.currentEntry.key === "string" ? navigation : null;
}

/** The current history entry's key, or the tab's one list where the browser cannot tell entries apart. */
export function currentListKey(): string {
  return navigationApi()?.currentEntry?.key ?? TAB_LIST;
}

/** The addresses this screen shows: the list and an open person (the import has a page of its own). */
export function isContactsScreenPath(pathname: string): boolean {
  return pathname === "/dashboard/contacts" || (pathname.startsWith("/dashboard/contacts/") && !pathname.startsWith("/dashboard/contacts/import"));
}

function screenAddress(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    return isContactsScreenPath(new URL(url).pathname);
  } catch {
    return false;
  }
}

/**
 * The key of the entry the screen is opening on, when that entry may have a list to give back: Back, Forward or
 * a reload. A link from another page is still on its way while the screen first draws (Next adds the new entry
 * only once it shows the new page), so the current entry is then the page being left, never one on this screen,
 * and the list starts from its address. Null without the Navigation API.
 */
export function entryToRestore(): string | null {
  const entry = navigationApi()?.currentEntry;
  return entry && screenAddress(entry.url) ? entry.key : null;
}

// ─── Where the browser has no Navigation API: was the screen reached by Back, Forward or a reload? ───

// The address Back or Forward last landed on. Kept until the screen next opens (however long that takes) or a
// link is followed, never timed out: a slow page still counts as reached by Back.
//
// Why two signs and not one: Next handles Back inside a React transition, and React 19 draws a transition begun
// during a popstate event at once, in the microtask straight after Next's own popstate listener returns. Next's
// listener is added when the app starts, this one only when the Contacts screen's code first loads, so when the
// page Back returns to is already in Next's cache, the screen draws BEFORE this listener has run (the walk saw
// this: 0 of 11 restored). While that happens the browser's current event (window.event) is still the popstate,
// which is the sign React itself reads for this case. When the page is not cached, Next fetches it first and the
// screen draws later, after every listener, and the mark below is the sign. Listening in the capture phase also
// puts this listener ahead of Next's in browsers that run capture listeners first at the target.
let traversedTo: string | null = null;
if (typeof window !== "undefined") {
  window.addEventListener(
    "popstate",
    () => {
      traversedTo = window.location.href;
    },
    true,
  );
  // A link followed after Back is a normal visit: it starts fresh.
  document.addEventListener(
    "click",
    (event) => {
      if (event.target instanceof Element && event.target.closest("a[href]")) traversedTo = null;
    },
    true,
  );
}
let documentLoadUsed = false;

/** True while the browser is still handling a Back or Forward (the screen is being drawn inside that event). */
function duringBackOrForward(): boolean {
  return (window as unknown as { event?: Event }).event?.type === "popstate";
}

/**
 * Without the Navigation API, whether the screen is opening by Back or Forward, or on a reload. True when the
 * browser is at a Contacts address and:
 *   1. it is drawing the screen while still handling the popstate of a Back or Forward, or
 *   2. a Back or Forward landed on exactly this address, and no link has been clicked and the screen has not
 *      opened since (a link would still be on the page being left while the screen first draws), or
 *   3. this is the first Contacts screen of a document that was reloaded on a Contacts address (or reached by
 *      Back from another site).
 * Read only; arrivalSettled() uses it up once the screen has opened.
 */
export function arrivedByBackForwardOrReload(): boolean {
  if (typeof window === "undefined" || !isContactsScreenPath(window.location.pathname)) return false;
  if (duringBackOrForward()) return true;
  if (traversedTo !== null && traversedTo === window.location.href) return true;
  if (documentLoadUsed || typeof performance === "undefined" || typeof performance.getEntriesByType !== "function") return false;
  const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return !!entry && (entry.type === "reload" || entry.type === "back_forward") && screenAddress(entry.name);
}

/** The screen has opened: a Back, Forward or reload seen so far has been used. */
export function arrivalSettled(): void {
  traversedTo = null;
  documentLoadUsed = true;
}

// ─── The remembered lists ───

type Remembered = { user: string | null; lists: Map<string, unknown> };
let remembered: Remembered | null = null;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** The remembered lists for this person, read from storage once; anyone else's are dropped. */
function listsFor(user: string | null): Map<string, unknown> {
  if (remembered && remembered.user === user) return remembered.lists;
  const lists = new Map<string, unknown>();
  try {
    const raw = storage()?.getItem(STORE);
    const stored = raw ? (JSON.parse(raw) as { user?: unknown; lists?: unknown }) : null;
    if (stored && user !== null && stored.user === user && Array.isArray(stored.lists)) {
      for (const entry of stored.lists.slice(-REMEMBERED_LISTS)) {
        if (Array.isArray(entry) && typeof entry[0] === "string") lists.set(entry[0], entry[1]);
      }
    } else if (stored) {
      storage()?.removeItem(STORE);
    }
  } catch {
    // Unreadable or refused: start with nothing.
  }
  remembered = { user, lists };
  return lists;
}

/** The list remembered for this history entry, checked like an address, or null. */
export function recallContactList(user: string | null, key: string): ContactListState | null {
  const lists = listsFor(user);
  return lists.has(key) ? cleanContactList(lists.get(key)) : null;
}

/** Remember the list for this history entry (the 30 most recent entries are kept). */
export function rememberContactList(user: string | null, key: string, list: ContactListState): void {
  const lists = listsFor(user);
  lists.delete(key);
  lists.set(key, list);
  while (lists.size > REMEMBERED_LISTS) lists.delete(lists.keys().next().value as string);
  if (user === null) return;
  try {
    storage()?.setItem(STORE, JSON.stringify({ user, lists: [...lists] }));
  } catch {
    // Refused or full: memory only.
  }
}

/** Forget every remembered list (signing out). */
export function forgetContactLists(): void {
  remembered = null;
  try {
    storage()?.removeItem(STORE);
  } catch {
    // Nothing to forget.
  }
}
