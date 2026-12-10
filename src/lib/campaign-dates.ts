import { sendAtOrAfter, sendDelay, type PersonRow } from "../../convex/lib/campaignText";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A morning's send as its Eastern date: "Tue, Dec 15", with the year when it is not this one. */
function morningDate(send: number, now: number): string {
  const eastern = { timeZone: "America/New_York" } as const;
  const year = (at: number) => new Date(at).toLocaleDateString("en-US", { ...eastern, year: "numeric" });
  return new Date(send).toLocaleDateString("en-US", {
    ...eastern, weekday: "short", month: "short", day: "numeric", ...(year(send) === year(now) ? {} : { year: "numeric" }),
  });
}

/**
 * The morning (Eastern) an email due at `due` goes: the first daily send at or after it, or after now when that has
 * passed.
 */
export const sendMorning = (due: number, now: number = Date.now()): string => morningDate(sendAtOrAfter(Math.max(due, now)), now);

type Step = { delayDays: number; templateId: string; channel: string };

/**
 * The date of each email this person still gets, as the daily send works them out: the next one at the first send it
 * is due for, each later one its wait in mornings after the one before. Empty when no date would be true: the campaign
 * is off, something stops their emails, or an email already started is not confirmed. Stops before the first email
 * that would wait instead of going (`goes` is false: its template is gone or uses a field that cannot be filled in).
 */
export function emailDates(
  row: PersonRow,
  steps: readonly Step[],
  campaignOn: boolean,
  goes: (step: Step) => boolean,
  now: number = Date.now(),
): Array<{ email: number; date: string }> {
  const held = row.heldUntil !== null && row.heldUntil > now;
  if (!campaignOn || row.state !== "in" || row.problem || row.unsettled || row.nextActionAt === null || held) return [];
  const dates = [];
  let send = sendAtOrAfter(Math.max(row.nextActionAt, now));
  for (let at = row.emailNumber - 1; at < steps.length; at++) {
    if (steps[at].channel !== "email" || !goes(steps[at])) break;
    if (at > row.emailNumber - 1) send += sendDelay(steps[at].delayDays, at) * DAY_MS;
    dates.push({ email: at + 1, date: morningDate(send, now) });
  }
  return dates;
}
