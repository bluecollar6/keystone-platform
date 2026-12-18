import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The new/edit pages start at the layout's left edge (the logo's), like every page in the page shell: none centres
 * itself, each keeps its reading width, and each page title uses the shell's title size.
 */
const root = join(__dirname, "../..");
const FILES = [
  "src/components/dashboard/template-form.tsx",
  "src/components/dashboard/blog-form.tsx",
  "src/components/dashboard/newsletter-form.tsx",
  "src/components/dashboard/campaign-form.tsx",
  "src/components/dashboard/newsletter-standing.tsx",
  "src/app/(dashboard)/dashboard/campaigns/new/page.tsx",
  "src/app/(dashboard)/dashboard/campaigns/[id]/page.tsx",
  "src/app/(dashboard)/dashboard/templates/new/page.tsx",
  "src/app/(dashboard)/dashboard/templates/[id]/page.tsx",
  "src/app/(dashboard)/dashboard/newsletters/new/page.tsx",
  "src/app/(dashboard)/dashboard/newsletters/[id]/page.tsx",
  "src/app/(dashboard)/dashboard/blog/new/page.tsx",
  "src/app/(dashboard)/dashboard/blog/[id]/page.tsx",
  "src/app/(dashboard)/dashboard/transactions/new/page.tsx",
];

describe.each(FILES)("%s", (file) => {
  const source = readFileSync(join(root, file), "utf8");

  it("never centres a page-wide box", () => {
    expect(source).not.toMatch(/mx-auto (w-full )?(min-w-0 )?max-w-/);
  });

  it("sets each page title in the shell's title size", () => {
    for (const [tag] of source.matchAll(/<h1\b[^>]*>/g)) {
      expect(tag).toContain("text-display-lg");
      expect(tag).not.toMatch(/text-2xl|text-primary/);
    }
  });
});

describe("the deal page and the house page", () => {
  const deal = readFileSync(join(root, "src/app/(dashboard)/dashboard/transactions/[id]/page.tsx"), "utf8");
  const house = readFileSync(join(root, "src/components/dashboard/property-workspace.tsx"), "utf8");

  it("start at the left edge, at their own widths", () => {
    for (const source of [deal, house]) expect(source).not.toMatch(/mx-auto (w-full )?(min-w-0 )?max-w-/);
  });

  it("set the deal's address as the page title with a gold rule that draws once, like the house page", () => {
    expect(deal).toMatch(/<h1 className="break-words text-display-lg">\{deal\.propertyAddress\}<\/h1>\s*<span aria-hidden="true" className="gold-rule rule-draw" \/>/);
    expect(house).toContain('<span aria-hidden="true" className="gold-rule rule-draw mt-5" />');
  });

  it("keeps the deal's in-card title (Change the details) at card size, in ink", () => {
    expect(deal).toContain('<h1 id="deal-edit" className="text-2xl">');
  });
});

it("the old Today page, when it is switched back on, starts at the left edge too", () => {
  const old = readFileSync(join(root, "src/app/(dashboard)/dashboard/page.tsx"), "utf8");
  expect(old).not.toMatch(/mx-auto (w-full )?(min-w-0 )?max-w-/);
});
