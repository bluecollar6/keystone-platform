/**
 * The open house sign-in limits, apart from the rate limiter so the public sign-in page can use the same numbers
 * and words (lib/publicForms re-exports them for the server).
 *
 * Sign-ins a minute from one IP address, for one open house of one workspace: the owner's number (2026-12-08,
 * A18), because at an open house twenty people may sign in on the agent's one tablet (one address), a family
 * arrives together, and visitors on one phone network can share an address. Across all of a workspace's open
 * houses one address is held to OPEN_HOUSE_SIGN_INS_ACROSS_PER_MINUTE. CLAUDE.md rule 5 still says 5 until the
 * owner changes that line.
 */
export const OPEN_HOUSE_SIGN_INS_PER_MINUTE = 20;
export const OPEN_HOUSE_SIGN_INS_ACROSS_PER_MINUTE = 60;

/** What the sign-in page says at the limit, from the server or its own count; what was typed stays on the page. */
export const OPEN_HOUSE_LIMIT_MESSAGE = "A lot of people just signed in from this device. Please wait a minute and try again.";
