/**
 * The blog's limits, its words and the small rules the editor and the server share. It imports nothing, so a screen can
 * use it: the cleaning itself, which needs a large library, is on the server only (lib/blogPost.ts).
 */

/** The most a title, an address and a cleaned post may hold. */
export const TITLE_MAX = 150;
export const SLUG_MAX = 80;
export const CONTENT_MAX = 50_000;
/**
 * The most that is cleaned at all, in characters and in tags, opening and closing ones. Cleaning takes its time by the
 * tag, and a save has about a second: a long post of 500 paragraphs has 1,000.
 */
export const RAW_CONTENT_MAX = 100_000;
export const TAGS_MAX = 4_000;
/**
 * Whether agent websites are open to the public. While false, the public blog readers answer as for a workspace with
 * no posts, so a post marked ready cannot be read by anyone. Switch it together with the `agentWebsite` screen switch
 * in src/lib/feature-readiness.ts (test/unit/agent-websites-open.test.ts fails if they differ). An object, so a test
 * can open them.
 */
export const AGENT_WEBSITES = { open: false };

/** Posts a workspace may start in a day. */
export const POSTS_A_DAY = 20;

export const POST_GONE = "This post is no longer here.";
export const POST_CHANGED = "This post was saved somewhere else since you opened it, so this was not saved. Copy your words, then open the post again.";
export const TITLE_MISSING = "Give the post a title first.";
export const TITLE_TOO_LONG = `Keep the title to ${TITLE_MAX} characters or fewer.`;
export const CONTENT_TOO_LONG = "This post is too long to save. Make it shorter, or split it into two posts.";
export const TOO_MUCH_FORMATTING = "This post has too much formatting to save. Paste it in as plain text, or split it into two posts.";
// A published post is on the website only once that is open, so nothing here says that it is on it.
export const CONTENT_MISSING = "Write something in the post first.";
export const SLUG_TAKEN = "Another post already uses that address. Choose a different one.";
export const SLUG_EMPTY = "Use letters or numbers in the address.";
export const SLUG_FIXED = "This post's address stays the same now, so links to it keep working.";
export const TOO_MANY_POSTS = `You can start ${POSTS_A_DAY} posts a day. Try again tomorrow.`;
export const STILL_PUBLISHED = "Only a draft can be deleted. Open this post and make it a draft again first.";

/**
 * Where a link may go: a website or an email address, written out in full. Null for anything else. Control characters,
 * which browsers pass over inside an address, go before it is judged, so "java\nscript:" is judged as what it is.
 */
export function cleanLink(href: string | undefined): string | null {
  const link = (href ?? "").replace(/[\p{Cc}\p{Cf}]/gu, "").trim().replace(/\s/g, "%20");
  return /^https?:\/\/[^/\\?#]/i.test(link) || /^mailto:[^?@]+@[^?@]/i.test(link) ? link : null;
}

const BLOCK = "(?:p|h[1-6]|ul|ol|li|blockquote|pre|hr|div|table|tr|td|th)";
const BETWEEN_BLOCKS = new RegExp(`</${BLOCK}\\s*>(?=\\s*<${BLOCK}\\b)|<(?:br|hr)\\b[^<>]*>`, "gi");
const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " ", "&amp;": "&" };

/** A post's words without its formatting, to be shown as plain text. A tag cut off at the end is dropped too. */
export function plainWords(html: string): string {
  return html
    .replace(BETWEEN_BLOCKS, " ")
    .replace(/<[^<>]*(>|$)/g, "")
    .replace(/&(?:lt|gt|quot|#39|apos|nbsp|amp);/g, (entity) => ENTITIES[entity])
    .replace(/\s+/g, " ")
    .trim();
}

/** Whether there is anything in some plain text that a visitor could see. */
export const visible = (text: string) => /[^\s\p{C}\p{Default_Ignorable_Code_Point}]/u.test(text);

/** A title as it is kept: on one line, without the characters that turn text around. */
export const tidyTitle = (title: string) => title.replace(/[\p{Cc}\u{202A}-\u{202E}\u{2066}-\u{2069}]+/gu, " ").replace(/\s+/g, " ").trim();

/** Words as the last part of a web address: "Café & Co." is "cafe-co". Empty when nothing is left. */
export function slugFrom(words: string, max = SLUG_MAX): string {
  return words
    .normalize("NFKD")
    .replace(/[\p{M}'’]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, max + 1)
    .replace(/^-+/, "")
    .slice(0, max)
    .replace(/-+$/, "");
}
