import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DashboardPage } from "@/components/dashboard/page-shell";

/**
 * The bar and the page share one right edge: the bar's rows end where the page's content (capped at 1280) ends, while
 * the forest still runs the full window. The page's action sits at one spot on every page, level with the title at
 * the top right; on a phone it stays under the words. The account button keeps its place before Clerk draws it, and
 * shows the same gold focus outline as the bar's links.
 */
const read = (file: string) => readFileSync(join(__dirname, "../..", file), "utf8");

afterEach(cleanup);

it("ends the bar's rows where the page's 1280 content ends, from sm up", () => {
  const bar = read("src/components/dashboard/top-bar.tsx");
  // 1312 = the main's 2rem left padding + the page's 1280; past 1600 the main is centred at 1600, as the rows are.
  expect(bar).toContain('const ROW_CONTAINER = "mx-auto flex max-w-[1600px] px-4 sm:px-8 sm:pr-[max(2rem,calc(min(100%,1600px)-1312px))]";');
  expect(read("src/components/dashboard/page-shell.tsx")).toContain('<div className="w-full min-w-0 max-w-[1280px]">');
  expect(read("src/app/(dashboard)/layout.tsx")).toContain('className="mx-auto w-full min-w-0 max-w-[1600px] px-4 py-6 sm:px-8 sm:py-10"');
});

const TITLE_LINE = "sm:min-h-[calc(1.15*clamp(1.875rem,3.4vw,2.75rem))]";

it("keeps the action level with the title at the top right from sm up, whatever the description's length", () => {
  render(
    <DashboardPage area="people" title="Campaigns" description={<p>One.</p>} action={<button type="button">New campaign</button>}>
      <p>Body</p>
    </DashboardPage>,
  );
  const action = screen.getByRole("button", { name: "New campaign" }).parentElement!;
  const header = action.parentElement!;
  expect(header).toHaveClass("sm:flex-nowrap", "sm:items-start");
  // Past the eyebrow (1rem line and 0.75rem gap), then centred on the title's own line.
  expect(action).toHaveClass("sm:mt-7", "sm:items-center", TITLE_LINE);
  // On a phone, under the words as before.
  expect(action).toHaveClass("w-full", "sm:w-auto");
});

it("with no eyebrow, the action starts at the title's own line", () => {
  render(<DashboardPage title="Personalize" action={<button type="button">Save</button>} />);
  const action = screen.getByRole("button", { name: "Save" }).parentElement!;
  expect(action).not.toHaveClass("sm:mt-7");
  expect(action).toHaveClass(TITLE_LINE);
});

it("measures the title's line from the same numbers as the title style", () => {
  const css = read("src/app/globals.css");
  expect(css).toContain(".text-display-lg { font-family: var(--font-marcellus), Georgia, serif; font-size: clamp(1.875rem, 3.4vw, 2.75rem); line-height: 1.15;");
  expect(css).toContain(".eyebrow { font-size: 0.6875rem; line-height: 1rem;");
});

it("holds the account button's place before it loads, with the bar's gold focus outline", () => {
  const layout = read("src/app/(dashboard)/layout.tsx");
  expect(layout).toMatch(
    /<span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full has-\[:focus-visible\]:outline-2 has-\[:focus-visible\]:outline-ring has-\[:focus-visible\]:outline-offset-\[5px\]">\s*<UserButton/,
  );
  // Clerk's own faint ring gives way to that outline; what the button does is untouched.
  expect(layout).toContain('userButtonTrigger: "focus:shadow-none! focus-visible:outline-none!"');
});
