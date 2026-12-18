import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * The dashboard's own screens use the Heritage tokens only (foreground, muted-foreground, linen, sand, card), not the
 * older surface names they replaced. plan-selection.tsx (Billing) is left as it is.
 */
const root = join(__dirname, "../..");
const FILES = [
  "src/app/(dashboard)/dashboard/audiences/page.tsx",
  "src/app/(dashboard)/dashboard/newsletters/page.tsx",
  "src/app/(dashboard)/dashboard/tasks/page.tsx",
  "src/app/(dashboard)/dashboard/qrcodes/page.tsx",
  "src/components/dashboard/qr-notification-prompt.tsx",
  "src/components/dashboard/activation-card.tsx",
  "src/components/dashboard/merge-field-hints.tsx",
];

it.each(FILES)("%s uses no older surface token", (file) => {
  const source = readFileSync(join(root, file), "utf8");
  expect(source).not.toMatch(/on-surface|surface-container/);
});
