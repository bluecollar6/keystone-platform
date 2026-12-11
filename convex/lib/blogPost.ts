import sanitizeHtml from "sanitize-html";
import { ConvexError } from "convex/values";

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
/** Posts a workspace may start in a day. */
export const POSTS_A_DAY = 20;

export const POST_GONE = "This post is no longer here.";
export const POST_CHANGED = "This post was saved somewhere else since you opened it, so this was not saved. Copy your words, then open the post again.";
export const TITLE_MISSING = "Give the post a title first.";
export const TITLE_TOO_LONG = `Keep the title to ${TITLE_MAX} characters or fewer.`;
export const CONTENT_TOO_LONG = "This post is too long to save. Make it shorter, or split it into two posts.";
export const TOO_MUCH_FORMATTING = "This post has too much formatting to save. Paste it in as plain text, or split it into two posts.";
export const CONTENT_MISSING = "Write something in the post before you put it on your website.";
export const SLUG_TAKEN = "Another post already uses that address. Choose a different one.";
export const SLUG_EMPTY = "Use letters or numbers in the address.";
export const SLUG_FIXED = "This post has been on your website, so its address stays the same and links to it keep working.";
export const TOO_MANY_POSTS = `You can start ${POSTS_A_DAY} posts a day. Try again tomorrow.`;
export const STILL_PUBLISHED = "This post is on your website. Take it off your website first, then delete it.";

/**
 * Where a link may go: a website or an email address, written out in full. Null for anything else. Control characters,
 * which browsers pass over inside an address, go before it is judged, so "java\nscript:" is judged as what it is.
 */
function cleanLink(href: string | undefined): string | null {
  const link = (href ?? "").replace(/[\p{Cc}\p{Cf}]/gu, "").trim().replace(/\s/g, "%20");
  return /^https?:\/\/[^/\\?#]/i.test(link) || /^mailto:[^?@]+@[^?@]/i.test(link) ? link : null;
}

/**
 * A post's text as it is kept: only the tags and the one attribute below, whatever was sent. Done as part of the save,
 * so no screen has to be trusted for it. The public page cleans once more, for posts kept before this was here.
 */
export function cleanPost(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "br", "h2", "h3", "h4", "strong", "b", "em", "i", "u", "s", "ul", "ol", "li", "blockquote", "hr", "a", "code", "pre"],
    allowedAttributes: { a: ["href"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    // These go with everything inside them; any other tag goes and its words stay.
    nonTextTags: ["script", "style", "textarea", "option", "noscript", "iframe", "object", "template", "title", "svg", "math"],
    nestingLimit: 20,
    transformTags: {
      // The post's title is the page's main heading.
      h1: "h2",
      a: (tagName, attribs) => {
        const href = cleanLink(attribs.href);
        return { tagName, attribs: href === null ? ({} as sanitizeHtml.Attributes) : { href } };
      },
    },
  });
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

/** Whether there is anything a visitor could see. */
const visible = (text: string) => /[^\s\p{C}\p{Default_Ignorable_Code_Point}]/u.test(text);

/** The title and text as they are kept, or a refusal in plain words. A published post also needs some text. */
export function checkPost(post: { title: string; content: string; published: boolean }): { title: string; content: string } {
  const title = post.title.replace(/[\p{Cc}\u{202A}-\u{202E}\u{2066}-\u{2069}]+/gu, " ").replace(/\s+/g, " ").trim();
  if (!visible(title)) throw new ConvexError(TITLE_MISSING);
  if (title.length > TITLE_MAX) throw new ConvexError(TITLE_TOO_LONG);
  if (post.content.length > RAW_CONTENT_MAX) throw new ConvexError(CONTENT_TOO_LONG);
  // Every "<" counts: a typed one reaches here as "&lt;", so each begins a tag or tries to.
  if (post.content.split("<").length - 1 > TAGS_MAX) throw new ConvexError(TOO_MUCH_FORMATTING);
  const content = cleanPost(post.content);
  if (content.length > CONTENT_MAX) throw new ConvexError(CONTENT_TOO_LONG);
  if (post.published && !visible(plainWords(content))) throw new ConvexError(CONTENT_MISSING);
  return { title, content };
}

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
