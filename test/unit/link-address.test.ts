import { expect, it } from "vitest";
import { cleanPost } from "../../convex/lib/blogPost";
import { linkAddress } from "@/lib/link-address";

it.each([
  ["yourname.com", "https://yourname.com/"],
  ["  www.yourname.com/homes?beds=3#map ", "https://www.yourname.com/homes?beds=3#map"],
  ["http://yourname.com", "http://yourname.com/"],
  ["HTTPS://yourname.com", "https://yourname.com/"],
  ["yourname.com:8080/a", "https://yourname.com:8080/a"],
  ["pat@example.com", "mailto:pat@example.com"],
  ["mailto:pat@example.com", "mailto:pat@example.com"],
])("%s is written out as %s, and a post keeps that link", (typed, href) => {
  expect(linkAddress(typed)).toBe(href);
  expect(cleanPost(`<p><a href="${href}">here</a></p>`)).toBe(`<p><a href="${href}">here</a></p>`);
});

it.each(["", "   ", "my website", "website", "javascript:alert(1)", "tel:2395550100", "ftp://yourname.com", "https://", "https://you:secret@yourname.com", "/contact", "yourname..com"])(
  "%j is not an address",
  (typed) => {
    expect(linkAddress(typed)).toBeNull();
  },
);
