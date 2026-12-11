import sanitizeHtml from "sanitize-html";
import { ConvexError } from "convex/values";
import {
  CONTENT_MAX,
  CONTENT_MISSING,
  CONTENT_TOO_LONG,
  RAW_CONTENT_MAX,
  TAGS_MAX,
  TITLE_MAX,
  TITLE_MISSING,
  TITLE_TOO_LONG,
  TOO_MUCH_FORMATTING,
  cleanLink,
  plainWords,
  tidyTitle,
  visible,
} from "./blogWords";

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

/** The title and text as they are kept, or a refusal in plain words. A published post also needs some text. */
export function checkPost(post: { title: string; content: string; published: boolean }): { title: string; content: string } {
  const title = tidyTitle(post.title);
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
