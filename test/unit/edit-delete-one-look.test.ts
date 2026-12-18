import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * On Email templates and Blog, Edit (a link) and Delete (a button) are a pair: the same outline, border, fill, text
 * colour, corner, padding and icon gap, so neither looks fainter. Delete still says Delete, with its bin.
 */
const OUTLINE = ["border", "border-input", "bg-paper", "text-foreground"];

it.each(["src/app/(dashboard)/dashboard/templates/page.tsx", "src/app/(dashboard)/dashboard/blog/page.tsx"])(
  "%s sets Edit in the same outline as Delete",
  (file) => {
    const source = readFileSync(join(__dirname, "../..", file), "utf8");
    const edit = source.match(/aria-label=\{`(?:Edit|\$\{access \? "Edit" : "Open"\})[^`]*`\}\s*className="([^"]*)"/);
    expect(edit, "the Edit link").not.toBeNull();
    const look = edit![1];
    for (const name of OUTLINE) expect(look.split(" "), name).toContain(name);
    expect(look).toContain("rounded-[min(var(--radius-md),12px)]");
    expect(look).toContain("px-2.5");
    expect(look).toContain("hover:bg-secondary-fixed");
    expect(look).not.toMatch(/border-border|bg-card|text-primary|rounded-md|px-3\b/);
    // The bin's own margin doubled the button's gap; the gap alone now spaces it, as the pencil's does.
    expect(source).toContain('<Trash2 className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />');
    expect(source).not.toContain('<Trash2 className="mr-1.5 h-3 w-3"');
  },
);
