// What the assistant has cost a workspace for work done before a property
// exists. No Convex imports, so the browser can use these too.

/** The month a moment falls in, in UTC, as "2026-12" (the server's usage months are UTC too). */
export function spendMonth(ms: number): string {
  return new Date(ms).toISOString().slice(0, 7);
}

export const SPEND_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Listing imports before this day were never recorded, so totals start here. */
export const SPEND_RECORDED_FROM = Date.UTC(2026, 11, 8);

/** Bounds on what one summary reads: months of history, and members' style rows. */
export const MAX_SPEND_MONTHS = 600;
export const MAX_STYLE_ROWS = 200;

/** Dollars kept to five decimal places, so many small charges add up without drift. */
export function roundUsd(value: number): number {
  return Number(value.toFixed(5));
}
