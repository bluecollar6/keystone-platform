import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * A person's page on letterhead: the name at the page-title size over a short gold rule, and the side
 * column (follow-up, notes, texting, tags, marketing emails, properties) on one quiet linen sheet, its groups split
 * by the hairlines they already had. Look only: the household pins prove the words, roles and labels are unchanged.
 */
const source = readFileSync(join(__dirname, "../../src/components/dashboard/contact-details.tsx"), "utf8");

it("sets the person's name at the page-title size, over a short gold rule drawn by the name block itself", () => {
  // The rule is the name block's own ::after, not an element of its own, so the page's elements are as they were.
  expect(source).toMatch(
    /<div className="min-w-0 after:mt-4 after:block after:h-px after:w-12 after:bg-gold after:content-\['']">\s*<h2 className="break-words text-display-lg">\s*\{contact\.primaryName\}\s*<\/h2>/,
  );
  expect(source).not.toContain('<span aria-hidden="true" className="gold-rule rule-draw mt-6" />');
});

it("puts the side column on one quiet linen sheet", () => {
  expect(source).toMatch(/aria-label="Follow-up and notes"\s*className="min-w-0 self-start rounded-xl bg-linen\/50 p-5 ring-1 ring-foreground\/\[0\.05\] sm:p-6"/);
});
