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
  // The owner's own word for the stage; the stored value stays "pending".
  pending: "Under contract",
  closed: "Closed",
  canceled: "Canceled",
};

export const DEAL_LIMITS = {
  address: 300,
  notes: 10_000,
  item: 300,
  documentName: 200,
  link: 2000,
  personName: 120,
  personCompany: 120,
  personRoleWords: 60,
  personPhone: 40,
  personEmail: 254,
} as const;
/** The most checklist items and documents one deal holds. */
export const CHECKLIST_MAX = 200;
export const DOCUMENTS_MAX = 200;
/** The most other people (co-buyer, lender…) one deal holds. */
export const PEOPLE_MAX = 12;
/** The fewest digits a phone number has: 7 without the area code. */
const PHONE_DIGITS_MIN = 7;
/** With the area code, at least this many: 8 or 9 digits is a number cut short. */
const PHONE_DIGITS_WITH_AREA = 10;

/**
 * Where a deal document stands, set by the agent: nothing here reads the document to decide it, and "Sent for
 * signature" sends nothing. A document never given one has none, and reads as NO_DOCUMENT_STATUS.
 */
export const DOCUMENT_STATUSES = ["draft", "sent_for_signature", "signed", "final"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export const DOCUMENT_STATUS_WORDS: Record<DocumentStatus, string> = {
  draft: "Draft",
  sent_for_signature: "Sent for signature",
  signed: "Signed",
  final: "Final",
};
export const NO_DOCUMENT_STATUS = "No status";
/** The newest removed documents a deal's documents tab lists; and the most history lines read in one page. */
export const REMOVED_DOCUMENTS_SHOWN = 50;
export const HISTORY_PAGE_MAX = 100;

/** What another person on a deal is: a short fixed list, and Other in their own words. */
export const PERSON_ROLES = ["co_buyer", "co_seller", "lender", "title", "other_agent", "attorney", "inspector", "other"] as const;
export type PersonRole = (typeof PERSON_ROLES)[number];
export const PERSON_ROLE_WORDS: Record<PersonRole, string> = {
  co_buyer: "Co-buyer",
  co_seller: "Co-seller",
  lender: "Lender",
  title: "Title company",
  other_agent: "Other side's agent",
  attorney: "Attorney",
  inspector: "Inspector",
  other: "Other",
};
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
/** Open deals offered when linking a task, from each of Active and Under contract. */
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
  closeFromPending: "Mark this deal as under contract before you close it.",
  // Starting a deal from a house's page (transactions.create with propertyId).
  houseGone: "That house is no longer in your properties.",
  houseNotUnderContract: "Only a house that is under contract starts its deal from its page. Move it to Under contract first.",
  houseArchived: "That house is archived. Restore it before you start its deal.",
  houseHasDeal: "This house already has a deal. Open it from the house's page.",
  peopleFull: `A deal holds ${PEOPLE_MAX} people at most. Remove one you do not need first.`,
  personNameMissing: "Enter their name.",
  personNameLong: `Keep the name to ${DEAL_LIMITS.personName} characters.`,
  personNameLine: "Keep the name on one line.",
  personCompanyLong: `Keep the company to ${DEAL_LIMITS.personCompany} characters.`,
  personCompanyLine: "Keep the company on one line.",
  personRoleWordsMissing: "Say what they are, for example Appraiser.",
  personRoleWordsLong: `Keep what they are to ${DEAL_LIMITS.personRoleWords} characters.`,
  personRoleWordsLine: "Keep what they are on one line.",
  personPhone: `Enter a phone number of ${PHONE_DIGITS_MIN} digits, or ${PHONE_DIGITS_WITH_AREA} or more with the area code, like (239) 555-0142, or leave it empty.`,
  personEmail: "Enter one email address like name@example.com, or leave it empty.",
  personNotFound: "That person is no longer on this deal. They may have been removed.",
  personCrossed: "Someone changed this person meanwhile, so yours was not saved. What they saved is shown now: change it again if you need to.",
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

/** A house's address on one line, as a deal started from it is first filled in: "12 Palm Way, Cape Coral, FL 33904". */
export const houseAddressLine = (house: { address: string; city?: string; state?: string; zip?: string }) =>
  [house.address, house.city, [house.state, house.zip].filter(Boolean).join(" ")].map((part) => part?.trim()).filter(Boolean).join(", ");
export const cleanItemTitle = (text: string) =>
  required(text, DEAL_LIMITS.item, DEAL_MESSAGES.itemMissing, DEAL_MESSAGES.itemLong);
export const cleanDocumentName = (text: string) =>
  required(text, DEAL_LIMITS.documentName, DEAL_MESSAGES.documentNameMissing, DEAL_MESSAGES.documentNameLong);

/** Words on one line: they go into the deal's timeline. Any spacing but a plain space (line breaks, tabs) is refused. */
function oneLine(text: string, line: string): string {
  if (/[^\S ]/.test(text.trim())) throw new ConvexError(line);
  return text;
}
export const cleanPersonName = (text: string) =>
  required(oneLine(text, DEAL_MESSAGES.personNameLine), DEAL_LIMITS.personName, DEAL_MESSAGES.personNameMissing, DEAL_MESSAGES.personNameLong);
export const cleanPersonRoleWords = (text: string) =>
  required(
    oneLine(text, DEAL_MESSAGES.personRoleWordsLine),
    DEAL_LIMITS.personRoleWords,
    DEAL_MESSAGES.personRoleWordsMissing,
    DEAL_MESSAGES.personRoleWordsLong,
  );

/**
 * A phone number as typed, trimmed, or undefined when empty: digits, plain spaces and + - ( ) . only, with 7 digits, or
 * 10 and more. Nothing else, so a tap to call holds only the number, and never one cut short.
 */
export function cleanPersonPhone(text: string): string | undefined {
  const clean = text.trim();
  if (!clean) return undefined;
  const digits = clean.replace(/\D/g, "").length;
  const counted = digits === PHONE_DIGITS_MIN || digits >= PHONE_DIGITS_WITH_AREA;
  if (clean.length > DEAL_LIMITS.personPhone || /[^\d +\-().]/.test(clean) || !counted) {
    throw new ConvexError(DEAL_MESSAGES.personPhone);
  }
  return clean;
}

/** A company, trimmed and on one line, or undefined when empty. */
export function cleanPersonCompany(text: string): string | undefined {
  const clean = oneLine(text, DEAL_MESSAGES.personCompanyLine).trim();
  if (!clean) return undefined;
  if (clean.length > DEAL_LIMITS.personCompany) throw new ConvexError(DEAL_MESSAGES.personCompanyLong);
  return clean;
}

/**
 * One email address, trimmed, or undefined when empty: the shape the public forms take, and none of ? & % # , ; which
 * would add a second address, a subject or a body to a tap to write.
 */
export function cleanPersonEmail(text: string): string | undefined {
  const clean = text.trim();
  if (!clean) return undefined;
  if (clean.length > DEAL_LIMITS.personEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) || /[?&%#,;]/.test(clean)) {
    throw new ConvexError(DEAL_MESSAGES.personEmail);
  }
  return clean;
}

/** What a person on a deal is, in words: Other in their own. */
export const personRoleText = (person: { role: PersonRole; roleWords?: string }) =>
  person.role === "other" && person.roleWords ? person.roleWords : PERSON_ROLE_WORDS[person.role];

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

/** How a kind's files end; none for one not kept here. By the list's own names only: "constructor" is on every object. */
const endsOf = (type: string) => (Object.keys(DOCUMENT_FILES).includes(type) ? DOCUMENT_FILES[type] : []);

/** A name on a disk may be 255 bytes. Some are kept free for the " (12)" that the ZIP or the browser may add. */
const FILE_NAME_BYTES = 240;
/** Names Windows keeps for itself, with any ending: a file of one cannot be opened there. */
const WINDOWS_OWN = /^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])(\.|$)/i;
/** Without what could end a header, name a folder or hide the file's real kind. */
const cleanFileName = (text: string) =>
  text.replace(/[\p{C}"\\/:*?<>|;%]/gu, " ").replace(/\s+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "");

/** Typed words as a file's name with this ending, which every system takes: the words are cut to fit, never the ending. */
export function safeFileName(words: string, end: string): string {
  const room = FILE_NAME_BYTES - new TextEncoder().encode(end).length;
  let bytes = 0;
  let cut = "";
  // By whole characters, so none is cut in half.
  for (const sign of cleanFileName(words) || "document") {
    bytes += new TextEncoder().encode(sign).length;
    if (bytes > room) break;
    cut += sign;
  }
  const name = `${cut.replace(/[\s.]+$/, "")}${end}`;
  return WINDOWS_OWN.test(name) ? `_${name}` : name;
}

/** The name a stored file is saved under: the one that was typed, made safe, with the ending of its kind. */
export function documentFileName(name: string, type: string): string {
  const clean = cleanFileName(name);
  const ends = endsOf(type);
  const own = ends.find((end) => clean.toLowerCase().endsWith(`.${end}`));
  if (own) return safeFileName(clean.slice(0, -own.length - 1), clean.slice(-own.length - 1));
  return safeFileName(clean, ends.length > 0 ? `.${ends[0]}` : "");
}

/** The header that opens a stored file in the browser under its saved name. */
export function documentDisposition(name: string, type: string): string {
  const full = documentFileName(name, type);
  const encoded = encodeURIComponent(full).replace(/['()*!]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`);
  // A kind not kept any more (one from before they were checked) is saved, never shown.
  return `${endsOf(type).length === 0 ? "attachment" : "inline"}; filename="${full.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encoded}`;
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

/** The line a change of status leaves in the deal's timeline, in the words the screens use. */
export function statusChangeLine(from: DealStatus, to: DealStatus): string {
  const reopened = !isOpenDeal(from) && isOpenDeal(to);
  const [was, now] = [from, to].map((status) => DEAL_STATUS_WORDS[status].toLowerCase());
  return reopened ? `Reopened: changed from ${was} to ${now}` : `Status changed from ${was} to ${now}`;
}

/** The checklist line a new deal starts with for its closing. */
export const CLOSING_ITEM_TITLE = "Attend closing";

type MaybeClosing = { title: string; closing?: boolean; order: number };

/** Whether a line could be a deal's closing line; which one is, is for `closingLine` to say. */
export function mayBeClosingLine(item: { title: string; closing?: boolean }): boolean {
  return item.closing === true || (item.closing === undefined && item.title === CLOSING_ITEM_TITLE);
}

/**
 * Which checklist line stands for the deal's closing, and so shows and changes the deal's closing date: the one marked
 * `closing`. A deal made before lines were marked has none marked true (lines added to it since are marked false): its
 * first unmarked line titled exactly "Attend closing", by the checklist's own order. The one rule, everywhere.
 */
export function closingLine<T extends MaybeClosing>(items: T[]): T | undefined {
  const inOrder = items.filter(mayBeClosingLine).sort((a, b) => a.order - b.order);
  return inOrder.find((item) => item.closing === true) ?? inOrder[0];
}

/**
 * A deal's checklist as its page shows it: where the deal has a closing date, the closing line's date is that one, and a
 * date of its own that an older deal may have is not used. With no closing date, the line's own date is the only date
 * there is, and counts. So nothing calls late a date the page does not show.
 */
export function withClosingDate<T extends MaybeClosing & { dueDate?: number }>(items: T[], closingDate: number | undefined): T[] {
  const line = closingDate === undefined ? undefined : closingLine(items);
  return items.map((item) => (item === line ? { ...item, dueDate: closingDate } : item));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Jan 18, 2027": a date kept on a deal (midnight UTC of its day), in words. */
export function dayWords(at: number): string {
  const day = new Date(at);
  return `${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()}, ${day.getUTCFullYear()}`;
}

/** The timeline's line for a date set, changed or removed; null when it is the same day. */
export function dateChangeLine(what: string, from: number | undefined, to: number | undefined): string | null {
  const [was, now] = [from, to].map((at) => (at === undefined ? undefined : dayWords(at)));
  if (was === now) return null;
  if (was === undefined) return `${what} set: ${now}`;
  if (now === undefined) return `${what} removed (it was ${was})`;
  return `${what} changed from ${was} to ${now}`;
}
