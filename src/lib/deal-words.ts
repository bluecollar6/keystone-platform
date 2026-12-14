import { isOpenDeal, type DealStatus } from "../../convex/lib/deals";
import { centsOf, formatPriceCents } from "../../convex/lib/priceChange";

/** How a deal's dates, price and history are put in words. Dates are calendar days, read in no time zone. */

const DAY = 24 * 60 * 60 * 1000;

/** "YYYY-MM-DD" of a date kept on a deal, for a date box. */
export const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** Whole days from one calendar day ("YYYY-MM-DD") to a date kept on a deal; below zero when it has passed. */
export const daysUntil = (today: string, at: number) => Math.round((Date.parse(dayOf(at)) - Date.parse(today)) / DAY);

/** "Dec 20, 2026". */
export const dealDate = (at: number) =>
  new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export const dealPrice = (price: number) => formatPriceCents(centsOf(price));

const days = (count: number) => `${count} day${count === 1 ? "" : "s"}`;

/**
 * When a deal closes. `passed` is a closing date gone by on a deal still open: the date or the status needs changing.
 * A closed deal says the day it was closed, where the agent is, when that is known (`closedAt`, from its timeline).
 */
export function closingWords(
  deal: { closingDate?: number; status: DealStatus; closedAt?: number },
  today: string,
): { text: string; passed: boolean } {
  if (deal.status === "closed" && deal.closedAt !== undefined) {
    return { text: `Closed on ${new Date(deal.closedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`, passed: false };
  }
  if (deal.closingDate === undefined) return { text: "No closing date yet", passed: false };
  const date = dealDate(deal.closingDate);
  if (!isOpenDeal(deal.status)) return { text: `Closing date: ${date}`, passed: false };
  const left = daysUntil(today, deal.closingDate);
  if (left < 0) return { text: `The closing date, ${date}, has passed`, passed: true };
  return { text: `Closing ${date} (${left === 0 ? "today" : left === 1 ? "tomorrow" : `in ${days(left)}`})`, passed: false };
}

/** Said when the closing date was changed somewhere else while it was being changed on its checklist line. */
export const CLOSING_CROSSED =
  "The closing date was changed somewhere else meanwhile, so yours was not saved. The date it has now is at the top of the page; yours is still in the box, to save again or let go.";

/** Why an open date is late, or null: late only once its whole day is over where the agent is. */
export function lateWords({ day, closing }: { day: string; closing: boolean }, today: string): string | null {
  if (day >= today) return null;
  const at = Date.parse(day);
  return closing ? `The closing date, ${dealDate(at)}, has passed` : `Late: was due ${dealDate(at)} (${days(-daysUntil(today, at))} ago)`;
}

/** A change that was refused without a reason the live service lets through: trying again helps only sometimes. */
export const notDone = (what: string) =>
  `${what} Try once more. If it still does not work, reload the page: someone else may have changed or deleted this.`;

/**
 * On every answer of the address below that is its own. One without it was given before it was reached: by the sign-in
 * check, which tells a page's script "not found" when the sign-in has ended, or by the host.
 */
export const OWN_ANSWER = "X-Deal-File";

/** An id as the database writes one. Anything else is put in no address. */
export const isPlainId = (id: string) => /^[a-z0-9]{1,64}$/i.test(id);

/**
 * Where a document opens: an uploaded file through our own address, which lets in only the workspace's people. Empty
 * when there is nowhere to go.
 */
export const documentAddress = (doc: { _id: string; uploaded: boolean; url: string }) =>
  doc.uploaded ? (isPlainId(doc._id) ? `/dashboard/transactions/files/${doc._id}` : "") : doc.url;

/** What each status means, so an agent knows which one to choose. */
export const STATUS_MEANING: Record<DealStatus, string> = {
  active: "You are working on it, and it is not under contract yet.",
  pending: "Under contract, waiting to close.",
  closed: "The sale is finished.",
  canceled: "It did not go through.",
};

/** A line of the deal's timeline, in words. Older lines were written by earlier versions and are shown as kept. */
export function timelineLine(event: { action: string; details?: string }): string {
  if (event.action === "created") return event.details === "Deal created, already under contract" ? "Deal started, already under contract" : "Deal started";
  if (event.action === "item_completed") return `Ticked: ${event.details ?? "a checklist item"}`;
  if (event.action === "item_uncompleted") return `Unticked: ${event.details ?? "a checklist item"}`;
  // Kept before the stage was called "Under contract" on the screens.
  if (event.action === "status_change") return (event.details ?? "Status changed").replace(/\bpending\b/g, "under contract");
  return event.details ?? "Changed";
}
