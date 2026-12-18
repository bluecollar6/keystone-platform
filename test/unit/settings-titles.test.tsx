import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SettingsLayout from "@/app/(dashboard)/dashboard/settings/layout";

/**
 * Settings reads top-down: on a tab, "Settings" (an h2, as before) is a small label over the tab's own h1, which is
 * set as large as every page title; on the overview, which has no h1 of its own, "Settings" stays large.
 */
const where = vi.hoisted(() => ({ path: "/dashboard/settings/tags" }));
vi.mock("next/navigation", () => ({ usePathname: () => where.path }));

afterEach(() => {
  cleanup();
  where.path = "/dashboard/settings/tags";
});

it("on a tab, Settings is a small label and the tab's h1 is the large title", () => {
  render(
    <SettingsLayout>
      <h1 className="text-display-lg">Tags</h1>
    </SettingsLayout>,
  );
  const settings = screen.getByRole("heading", { level: 2, name: "Settings" });
  expect(settings).toHaveClass("eyebrow");
  expect(settings).not.toHaveClass("text-display-lg");
  // A small label has no gold rule under it, which would sit there on its own.
  expect(settings.closest("header")!.querySelector(".gold-rule")).toBeNull();
});

it("on the overview, which has no h1 of its own, Settings stays large", () => {
  where.path = "/dashboard/settings";
  render(
    <SettingsLayout>
      <p>Overview</p>
    </SettingsLayout>,
  );
  const settings = screen.getByRole("heading", { level: 2, name: "Settings" });
  expect(settings).toHaveClass("text-display-lg");
  expect(settings.closest("header")!.querySelector(".gold-rule.rule-draw")).not.toBeNull();
});

it("sets every tab's h1 as large as every page title", () => {
  const root = join(__dirname, "../..");
  for (const tab of ["texting", "tags", "website", "billing", "integrations", "domain"]) {
    const source = readFileSync(join(root, `src/app/(dashboard)/dashboard/settings/${tab}/page.tsx`), "utf8");
    const titles = [...source.matchAll(/<h1\b[^>]*>/g)].map(([tag]) => tag);
    expect(titles.length, tab).toBeGreaterThan(0);
    for (const tag of titles) {
      expect(tag, tab).toContain("text-display-lg");
      expect(tag, tab).not.toMatch(/text-xl/);
    }
  }
});
