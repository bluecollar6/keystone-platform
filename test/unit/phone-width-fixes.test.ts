import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { TODAY_SHEET_HEAD } from "@/components/dashboard/today-look";

/**
 * What the 390-wide pictures showed, fixed by look alone: nothing at phone width is cut off, squeezed onto a line of
 * its own, or too small to press.
 */
const read = (file: string) => readFileSync(join(__dirname, "../..", file), "utf8");

it("keeps a Today sheet's link (All tasks, All properties) on one line beside its heading", () => {
  expect(TODAY_SHEET_HEAD).toContain("[&>a]:shrink-0");
  expect(TODAY_SHEET_HEAD).toContain("[&>a]:whitespace-nowrap");
});

it("sets the deal page's four tabs two by two on a phone, not three and one", () => {
  const source = read("src/app/(dashboard)/dashboard/transactions/[id]/page.tsx");
  expect(source).toContain('<TabsList className="grid w-full grid-cols-2 flex-wrap group-data-horizontal/tabs:h-auto sm:flex sm:w-fit sm:justify-start">');
});

it("gives the deal checklist's move and remove buttons full-size targets", () => {
  const source = read("src/components/dashboard/deal-checklist.tsx");
  // Move up, move down and remove: each sized just before its spoken name.
  expect(source.match(/size="sm"\s+className="min-h-11 min-w-11"\s+aria-label=\{/g)?.length).toBe(3);
});

it("sets the import steps three across on a phone, each label free to wrap in its own column", () => {
  const source = read("src/app/(dashboard)/dashboard/contacts/import/page.tsx");
  expect(source).toContain('<ol aria-label="Import progress" className="grid grid-cols-3 gap-x-3 border-b text-sm [counter-reset:step] sm:flex sm:flex-wrap sm:gap-x-8 sm:gap-y-1">');
});

it("keeps a tag's Rename and Delete on its own line, full size, with the count wrapping under the tag instead", () => {
  const source = read("src/app/(dashboard)/dashboard/settings/tags/page.tsx");
  expect(source).toContain('<div className="flex min-w-32 flex-1 flex-wrap items-center gap-x-3 gap-y-1">');
  for (const word of ["Rename", "Delete"]) {
    expect(source, word).toMatch(new RegExp(`size="sm"\\s+variant="ghost"\\s+className="min-h-11"[\\s\\S]{0,300}>\\s*${word}\\s*</Button>`));
  }
});

it("sets Personalize's two fill-in links flush left, one under the other", () => {
  const source = read("src/components/dashboard/personalize-form.tsx");
  expect(source).toContain('className="mt-4 block text-left text-sm font-medium text-primary hover:underline"');
  expect(source).toContain('className="mt-2 block text-left text-sm font-medium text-primary hover:underline"');
});

it("puts the assistant cost card's mark above its words on a phone, so the figures get the full width", () => {
  const source = read("src/components/dashboard/assistant-spend-card.tsx");
  expect(source).toContain('<div className="flex flex-col items-start gap-3 sm:flex-row sm:gap-5">');
});

it("lets a house's address and facts wrap on a phone rather than end in an ellipsis", () => {
  const list = read("src/components/dashboard/properties-list.tsx");
  expect(list).toContain('className="block break-words font-display text-xl leading-7 text-foreground sm:truncate sm:text-2xl sm:leading-8"');
  expect(list).toContain('className="mt-1 block break-words text-sm tabular-nums text-muted-foreground sm:truncate"');
  const content = read("src/components/dashboard/content-list.tsx");
  expect(content).toContain('<h2 className="break-words text-xl sm:truncate">');
  expect(content).toContain('<p className="mt-1 break-words text-sm text-muted-foreground sm:truncate">');
});
