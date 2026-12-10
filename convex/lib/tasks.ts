/** Task limits and words shared by the server and the Tasks screen. No Convex imports, so the browser may load it. */

/** Unfinished tasks read at most: those with a date first, soonest first, then the newest without one. */
export const TASKS_OPEN_MAX = 500;
/** Finished tasks read at most: those with the latest dates. */
export const TASKS_DONE_MAX = 200;

/** What the Tasks screen says when it holds only some of them, or null when it has them all. */
export function moreTasksLine(more: { open: boolean; done: boolean }): string | null {
  const open = `You have more than ${TASKS_OPEN_MAX} unfinished tasks. This screen lists and searches ${TASKS_OPEN_MAX} of them: those due soonest, then the newest without a date.`;
  const done = `Only ${TASKS_DONE_MAX} finished tasks are listed and searched here: those with the latest due dates.`;
  const lines = [...(more.open ? [open] : []), ...(more.done ? [done] : [])];
  return lines.length > 0 ? lines.join(" ") : null;
}
