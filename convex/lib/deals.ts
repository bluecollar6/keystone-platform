import { ConvexError } from "convex/values";
import { utcDay } from "./openHouseVisits";

/**
 * The rules of a deal that the server and the screens share (nothing here reads or writes): what may be typed, what its
 * words are, and when a checklist item is late. Refusals are ConvexErrors, on the server too: the words of any other
 * error never reach the screen of a live backend (src/lib/server-message.ts). Dates on a deal are calendar days, stored as midnight UTC of that day.
 * Nothing here works out a date or says what a contract or the law requires: the agent enters every date.
 */

export type DealType = "buyer" | "seller" | "dual";
export type DealStatus = "active" | "pending" | "closed" | "canceled";

export const DEAL_TYPE_WORDS: Record<DealType, string> = { buyer: "Buyer", seller: "Seller", dual: "Both sides" };
export const DEAL_STATUS_WORDS: Record<DealStatus, string> = {
  active: "Active",
  pending: "Pending",
  closed: "Closed",
  canceled: "Canceled",
};

export const DEAL_LIMITS = { address: 300, notes: 10_000, item: 300, documentName: 200, link: 2000 } as const;
/** The most checklist items and documents one deal holds. */
export const CHECKLIST_MAX = 200;
export const DOCUMENTS_MAX = 200;
/** The largest file kept as a deal document, and the kinds: ones every browser opens by itself. */
export const DOCUMENT_FILE_MB = 20;
const DOCUMENT_FILES: Record<string, readonly string[]> = {
  "application/pdf": ["pdf"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
};
/** For the file box: what it offers to choose. */
export const DOCUMENT_FILE_ACCEPT = Object.entries(DOCUMENT_FILES).flatMap(([type, ends]) => [type, ...ends.map((end) => `.${end}`)]).join(",");
/** The highest price that can be typed, in dollars (the same as a property's asking price). */
export const DEAL_PRICE_MAX = 999_999_999;
/** The furthest the open dates can be moved at once, in days. */
export const SHIFT_DAYS_MAX = 730;
/** The most deals one page of the list reads. */
export const DEAL_PAGE_ROWS = 50;
/** Open deals offered when linking a task, from each of Active and Pending. */
export const DEAL_PICK_MAX = 100;

export const DEAL_MESSAGES = {
  notFound: "Deal not found. It may have been deleted.",
  notFullyDeleted: (address: string) =>
    `The deal “${address}” was deleted and is off your lists, but after a day of trying some of its records are still stored.`,
  contactGone: "That person is no longer in your contacts. Choose someone else.",
  addressMissing: "Enter the property address.",
  addressLong: `Keep the address to ${DEAL_LIMITS.address} characters.`,
  notesLong: `Keep the notes to ${DEAL_LIMITS.notes.toLocaleString("en-US")} characters.`,
  price: `Enter a price above $0 and up to $${DEAL_PRICE_MAX.toLocaleString("en-US")}, like 412,345, or leave it empty.`,
  date: "Pick a real date.",
  itemMissing: "Enter what needs doing.",
  itemLong: `Keep a checklist item to ${DEAL_LIMITS.item} characters.`,
  checklistFull: `A deal's checklist holds ${CHECKLIST_MAX} items at most. Delete one you do not need first.`,
  documentNameMissing: "Enter a name for the document.",
  documentNameLong: `Keep the name to ${DEAL_LIMITS.documentName} characters.`,
  documentsFull: `A deal holds ${DOCUMENTS_MAX} documents at most. Delete one you do not need first.`,
  link: "That is not a web address that can be opened. Copy the document's link and paste it here.",
  fileMissing: "Choose a file.",
  fileType: "Only PDF, JPG and PNG files can be kept here. Save a Word file as a PDF first, or add a link to it.",
  fileLarge: `That file is larger than ${DOCUMENT_FILE_MB} MB. Make it smaller, or add a link to it instead.`,
  fileEmpty: "That file is empty. Choose another one.",
  fileNotThere: "The file did not upload. Check your connection and try again.",
  fileNotKept: "The file could not be kept. Try again in a minute.",
  fileInUse: "That file is already in use. Choose it again.",
  video: "A video cannot be kept as a deal document. Add a link to it instead.",
  shift: `Enter a whole number of days, up to ${SHIFT_DAYS_MAX} either way.`,
  shiftTooFar: "That would move a date outside the years 2000 to 2100. Use fewer days.",
  closeFromPending: "Move this deal to Pending before you close it.",
} as const;

/** Trimmed text that has to be there and fit; throws the plain refusal. */
function required(text: string, max: number, missing: string, long: string): string {
  const clean = text.trim();
  if (!clean) throw new ConvexError(missing);
  if (clean.length > max) throw new ConvexError(long);
  return clean;
}

export const cleanAddress = (text: string) =>
  required(text, DEAL_LIMITS.address, DEAL_MESSAGES.addressMissing, DEAL_MESSAGES.addressLong);
export const cleanItemTitle = (text: string) =>
  required(text, DEAL_LIMITS.item, DEAL_MESSAGES.itemMissing, DEAL_MESSAGES.itemLong);
export const cleanDocumentName = (text: string) =>
  required(text, DEAL_LIMITS.documentName, DEAL_MESSAGES.documentNameMissing, DEAL_MESSAGES.documentNameLong);

/** The notes as typed, or undefined when there is nothing in them. */
export function cleanNotes(text: string): string | undefined {
  if (text.length > DEAL_LIMITS.notes) throw new ConvexError(DEAL_MESSAGES.notesLong);
  return text.trim() ? text : undefined;
}

/** A price in dollars, kept to the cent. */
export function cleanPrice(price: number): number {
  const clean = Math.round(price * 100) / 100;
  if (!Number.isFinite(clean) || clean <= 0 || clean > DEAL_PRICE_MAX) throw new ConvexError(DEAL_MESSAGES.price);
  return clean;
}

/** A price as typed ("412,345", "$412,345.50") in dollars, or the plain refusal. Commas only between thousands. */
export function parseDealPrice(text: string): { price: number } | { problem: string } {
  const typed = text.trim().replace(/^\$/, "").trim();
  const price = /^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(typed) ? Number(typed.replace(/,/g, "")) : 0;
  return price > 0 && price <= DEAL_PRICE_MAX ? { price } : { problem: DEAL_MESSAGES.price };
}

const inRange = (at: number) => {
  const year = Number.isFinite(at) && Math.abs(at) < 8.64e15 ? new Date(at).getUTCFullYear() : 0;
  return year >= 2000 && year <= 2100;
};

/** A date as the calendar day it falls on, between 2000 and 2100: midnight UTC. */
export function cleanDay(at: number): number {
  if (!inRange(at)) throw new ConvexError(DEAL_MESSAGES.date);
  return Date.parse(utcDay(at));
}

/** A date moved by whole days. */
export const movedDay = (at: number, days: number) => at + days * 24 * 60 * 60 * 1000;

/** Why the open dates of a checklist cannot be moved by this many days, or null when they can. */
export function shiftProblem(items: { completed: boolean; dueDate?: number }[], days: number): string | null {
  if (!Number.isInteger(days) || days === 0 || Math.abs(days) > SHIFT_DAYS_MAX) return DEAL_MESSAGES.shift;
  const fits = items.every((item) => item.completed || item.dueDate === undefined || inRange(movedDay(item.dueDate, days)));
  return fits ? null : DEAL_MESSAGES.shiftTooFar;
}

/**
 * A web address that is safe to open as a link, as the browser itself writes it, or null. Only http and https: a link
 * can never run anything. An address typed without its start ("drive.google.com/x") gets https://.
 */
export function dealLink(text: string): string | null {
  const typed = text.trim();
  if (!typed || typed.length > DEAL_LIMITS.link || /[\s\p{Cc}]/u.test(typed)) return null;
  const bare = /^[^/:?#@]+\.[^/:?#@]+(:\d+)?([/?#]|$)/.test(typed);
  if (!bare && !/^https?:\/\//i.test(typed)) return null;
  try {
    const url = new URL(bare ? `https://${typed}` : typed);
    const real = url.hostname.includes(".") && !url.username && !url.password;
    return real && url.href.length <= DEAL_LIMITS.link ? url.href : null;
  } catch {
    return null;
  }
}

export function cleanLink(text: string): string {
  const link = dealLink(text);
  if (!link) throw new ConvexError(DEAL_MESSAGES.link);
  return link;
}

/** What kind of file it is: what the browser says when that is a kind kept here, or by its name (some call a PDF "application/x-pdf"). */
export function documentFileType(name: string, type: string): string {
  if (Object.keys(DOCUMENT_FILES).includes(type)) return type;
  const end = name.toLowerCase().split(".").pop() ?? "";
  return Object.keys(DOCUMENT_FILES).find((known) => DOCUMENT_FILES[known].includes(end)) ?? type;
}

/** Why a file cannot be kept as a deal document, or null when it can. The same check before it is uploaded and after. */
export function documentFileProblem(type: string, bytes: number): string | null {
  if (type.startsWith("video/")) return DEAL_MESSAGES.video;
  if (!Object.keys(DOCUMENT_FILES).includes(type)) return DEAL_MESSAGES.fileType;
  if (bytes === 0) return DEAL_MESSAGES.fileEmpty;
  return bytes > DOCUMENT_FILE_MB * 1024 * 1024 ? DEAL_MESSAGES.fileLarge : null;
}

/**
 * The header that opens a stored file in the browser under its saved name. The name was typed, so whatever could end
 * the header, name a folder or hide the file's real kind is taken out, and the ending is the one of its kind.
 */
export function documentDisposition(name: string, type: string): string {
  // By its own names only: "constructor" is on every object.
  const ends = Object.keys(DOCUMENT_FILES).includes(type) ? DOCUMENT_FILES[type] : [];
  const clean = name.replace(/[\p{C}"\\/:*?<>|;%]/gu, " ").replace(/\s+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "") || "document";
  const full = ends.length === 0 || ends.some((end) => clean.toLowerCase().endsWith(`.${end}`)) ? clean : `${clean}.${ends[0]}`;
  const encoded = encodeURIComponent(full).replace(/['()*!]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`);
  // A kind not kept any more (one from before they were checked) is saved, never shown.
  return `${ends.length === 0 ? "attachment" : "inline"}; filename="${full.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encoded}`;
}

/** Closed and canceled deals are finished: nothing on them is late. */
export const isOpenDeal = (status: DealStatus) => status === "active" || status === "pending";

/** Late only once its whole day is over where the agent is: `today` is their own date, "YYYY-MM-DD". */
export function isLate(item: { completed: boolean; dueDate?: number }, today: string): boolean {
  return !item.completed && item.dueDate !== undefined && utcDay(item.dueDate) < today;
}

export type DealProgress = { done: number; total: number; late: number; nextDue?: number };

/** How far along a deal is, worked out from its items each time it is read, so nothing goes out of date by itself. */
export function dealProgress(
  status: DealStatus,
  items: { completed: boolean; dueDate?: number }[],
  today: string,
): DealProgress {
  const open = isOpenDeal(status);
  const due = open ? items.flatMap((item) => (!item.completed && item.dueDate !== undefined ? [item.dueDate] : [])) : [];
  return {
    done: items.filter((item) => item.completed).length,
    total: items.length,
    late: open ? items.filter((item) => isLate(item, today)).length : 0,
    ...(due.length > 0 ? { nextDue: Math.min(...due) } : {}),
  };
}

/** Why a deal cannot go from one status to another, or null when it can. A closed or canceled deal can be reopened. */
export function statusProblem(from: DealStatus, to: DealStatus): string | null {
  return to === "closed" && from !== "pending" && from !== "closed" ? DEAL_MESSAGES.closeFromPending : null;
}

/** The line a change of status leaves in the deal's timeline. */
export function statusChangeLine(from: DealStatus, to: DealStatus): string {
  const reopened = !isOpenDeal(from) && isOpenDeal(to);
  return reopened ? `Reopened: changed from ${from} to ${to}` : `Status changed from ${from} to ${to}`;
}
