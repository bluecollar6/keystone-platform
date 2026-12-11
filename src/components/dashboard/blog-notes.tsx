"use client";

import { useDeferredValue, useMemo } from "react";
import { checkAd } from "../../../convex/lib/adCheck";
import { cleanLink, plainWords, visible } from "../../../convex/lib/blogWords";

/** Links named in the line before the rest are only counted. */
const LINKS_NAMED = 3;

/** The words of each link in a post that goes nowhere a post may link to: saving keeps the words and drops the link. */
export function deadLinks(html: string): string[] {
  if (!html.includes("<a ")) return [];
  const links = [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("a")];
  return links.filter((link) => cleanLink(link.getAttribute("href") ?? "") === null).map((link) => (link.textContent ?? "").trim()).filter(visible);
}

const quoted = (words: string) => `“${words}”`;
export function deadLinksLine(words: string[]): string | null {
  if (words.length === 0) return null;
  if (words.length === 1) return `This link will not work, so only its words are kept: ${quoted(words[0])}.`;
  const named = words.slice(0, LINKS_NAMED).map(quoted).join(", ");
  const more = words.length - LINKS_NAMED;
  return `These links will not work, so only their words are kept: ${named}${more > 0 ? ` and ${more} more` : ""}.`;
}

/** Said under the post as it is written: links that will not work, and words fair housing guidance warns about. Nothing is stopped. */
export function BlogNotes({ title, content }: { title: string; content: string }) {
  // Looked at when there is a moment, so a long post does not slow the typing.
  const heading = useDeferredValue(title);
  const html = useDeferredValue(content);
  const links = useMemo(() => deadLinksLine(deadLinks(html)), [html]);
  const flags = useMemo(
    () =>
      checkAd({ texts: [heading, plainWords(html)], facts: {}, brokerageName: "not checked here" }).filter((flag) => flag.kind === "fair_housing"),
    [heading, html],
  );
  return (
    <div role="status" className="space-y-1.5 text-xs leading-5">
      {links ? <p className="break-words">{links}</p> : null}
      {flags.length > 0 ? <p>Wording to look at again. These are suggestions, and they never stop you saving.</p> : null}
      {flags.map((flag) => (
        <p key={flag.found}>
          <span className="font-medium">Look at &ldquo;{flag.found}&rdquo;.</span> {flag.why}
        </p>
      ))}
    </div>
  );
}
