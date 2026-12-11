import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { cleanPost } from "../../convex/lib/blogPost";
import { BlogNotes, deadLinks, deadLinksLine } from "@/components/dashboard/blog-notes";

afterEach(cleanup);

it("names exactly the links the server drops", () => {
  const html =
    '<p><a href="https://example.com/?a=1&amp;b=2">good</a> <a href="mailto:pat@example.com">mail</a> <a href="tel:2395550100">call us</a> <a href="/contact">our office</a> <a href="">nowhere</a> <a href="#top"> </a></p>';
  expect(deadLinks(html)).toEqual(["call us", "our office", "nowhere"]);
  const kept = cleanPost(html);
  expect(kept).toContain('<a href="https://example.com/?a=1&amp;b=2">good</a>');
  expect(kept).toContain("<a>our office</a>");
  expect(kept.match(/href=/g)).toHaveLength(2);
});

it("says it in one line, however many there are", () => {
  expect(deadLinksLine([])).toBeNull();
  expect(deadLinksLine(["our office"])).toBe("This link will not work, so only its words are kept: “our office”.");
  expect(deadLinksLine(["a", "b"])).toBe("These links will not work, so only their words are kept: “a”, “b”.");
  expect(deadLinksLine(["a", "b", "c", "d", "e"])).toBe("These links will not work, so only their words are kept: “a”, “b”, “c” and 2 more.");
});

it("points at words fair housing guidance warns about, in the title and across formatting, and nothing else", () => {
  render(<BlogNotes title="Perfect for young families" content="<p>A <strong>safe</strong> neighborhood.</p>" />);
  const said = screen.getByRole("status").textContent ?? "";
  // Once, above them all.
  expect(said).toMatch(/^Wording to look at again\. These are suggestions, and they never stop you saving\.Look at/);
  expect(said.match(/Wording to look at again/g)).toHaveLength(1);
  expect(said).toContain("Look at “Perfect for young families”.");
  expect(said).toContain("Look at “safe neighborhood”.");
  expect(said).not.toContain("brokerage");
  cleanup();
  render(<BlogNotes title="Spring market" content="<p>Prices rose by 4%.</p>" />);
  expect(screen.getByRole("status").textContent).toBe("");
  cleanup();
  // A link that will not work is not a suggestion about wording.
  render(<BlogNotes title="Spring market" content='<p><a href="/contact">our office</a></p>' />);
  expect(screen.getByRole("status").textContent).toBe("This link will not work, so only its words are kept: “our office”.");
});
