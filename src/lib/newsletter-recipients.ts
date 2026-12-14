/** A count from the server in words: "1 person", "12 people", or "4,000+ people" when there were more than it reads. */
export function peopleLabel({ count, more }: { count: number; more: boolean }): string {
  if (more) return `${count.toLocaleString("en-US")}+ people`;
  return count === 1 ? "1 person" : `${count.toLocaleString("en-US")} people`;
}

/** Said beside a count when some of those chosen have the same address as someone counted; "" when none do. */
export function sharingLine(sharing: number | undefined): string {
  if (!sharing) return "";
  return sharing === 1
    ? "1 more shares an address with someone already counted, so that address gets one copy."
    : `${sharing.toLocaleString("en-US")} more share an address with someone already counted, so each address gets one copy.`;
}

/**
 * Where a draft's name waits, in this tab only, between being deleted and the list it goes back to saying so. Not in
 * the address, so no link can make the list say it.
 */
export const NEWSLETTER_DELETED = "newsletter-deleted";

/** A day and time as this device shows them: "Thu, Dec 10, 2026, 9:00 AM". */
export const whenLabel = (at: number) =>
  new Date(at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
