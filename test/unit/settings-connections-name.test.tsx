import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SettingsNav } from "@/components/dashboard/settings-nav";

/**
 * The Settings tab once called Integrations is called Connections everywhere a person reads it: the tab, and the card
 * on the full Settings overview. Its address stays /dashboard/settings/integrations, so links and switches keep working.
 */

const state = vi.hoisted(() => ({ path: "/dashboard/settings/integrations" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.path }));
afterEach(cleanup);

it("the Settings tab reads Connections and still opens …/settings/integrations", () => {
  render(<SettingsNav />);
  const tab = screen.getByRole("link", { name: "Connections" });
  expect(tab).toHaveAttribute("href", "/dashboard/settings/integrations");
  expect(tab).toHaveAttribute("aria-current", "page");
  expect(screen.queryByText("Integrations")).toBeNull();
});

it("the full Settings overview's card for that address is titled Connections too, so the two names match", () => {
  const source = readFileSync(join(process.cwd(), "src/app/(dashboard)/dashboard/settings/page.tsx"), "utf8");
  expect(source).toMatch(/title: "Connections",\s*\n\s*description: "[^"]*",\s*\n\s*href: "\/dashboard\/settings\/integrations"/);
  expect(source).not.toMatch(/"Integrations"/);
});
