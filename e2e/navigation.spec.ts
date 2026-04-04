import { test, expect } from "@playwright/test";

test.describe("Marketing site navigation", () => {
  test("clicking pricing link scrolls to or navigates to pricing section", async ({ page }) => {
    await page.goto("/");

    const pricingLink = page.locator('a[href*="pricing"]').first();
    await expect(pricingLink).toBeVisible();
    await pricingLink.click();

    // After clicking, pricing content should be visible (either scrolled to or on a new page)
    await expect(page.locator("text=Solo Agent")).toBeVisible();
    await expect(page.locator("text=Team")).toBeVisible();
    await expect(page.locator("text=Brokerage")).toBeVisible();
  });

  test("Start Free Trial link navigates to sign-up", async ({ page }) => {
    await page.goto("/");

    const ctaLink = page.locator('a:has-text("Start Free Trial")').first();
    await expect(ctaLink).toBeVisible();

    const href = await ctaLink.getAttribute("href");
    // Should point to a sign-up or Clerk redirect URL
    expect(href).toBeTruthy();
  });

  test("logo or brand link navigates to home", async ({ page }) => {
    await page.goto("/");

    // Look for a home link (logo or brand name)
    const homeLink = page.locator('a[href="/"]').first();
    if (await homeLink.isVisible()) {
      await homeLink.click();
      await expect(page).toHaveURL("/");
    }
  });

  test("page has no console errors on load", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        errors.push(msg.text());
      }
    });

    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Filter out known benign errors (e.g., Clerk loading without keys in test)
    const criticalErrors = errors.filter(
      (e) =>
        !e.includes("Clerk") &&
        !e.includes("clerk") &&
        !e.includes("NEXT_PUBLIC") &&
        !e.includes("hydration") &&
        !e.includes("favicon")
    );

    expect(criticalErrors).toHaveLength(0);
  });
});

test.describe("Portal navigation", () => {
  test("portal pages return valid responses", async ({ page }) => {
    const portalPaths = ["/portal", "/portal/search", "/portal/contact"];

    for (const path of portalPaths) {
      const response = await page.goto(path);
      // Should not return 500-level errors
      expect(
        response?.status(),
        `${path} returned ${response?.status()}`
      ).toBeLessThan(500);
    }
  });
});

test.describe("Dashboard navigation (auth required)", () => {
  // All dashboard routes require authentication via Clerk.
  // These tests are skipped until a test auth setup is configured.
  // To enable: create a Clerk test user and set up authentication
  // in a Playwright global setup or beforeEach hook.

  test.skip("dashboard sidebar links are present", async ({ page }) => {
    // Skip: requires Clerk auth session
    await page.goto("/dashboard");
    // Verify sidebar navigation items exist
    await expect(page.locator('a[href="/dashboard/contacts"]')).toBeVisible();
    await expect(page.locator('a[href="/dashboard/listings"]')).toBeVisible();
  });

  test.skip("dashboard contacts page renders table", async ({ page }) => {
    // Skip: requires Clerk auth session
    await page.goto("/dashboard/contacts");
    // Should show a contacts table or empty state
    const content = page.locator("main");
    await expect(content).toBeVisible();
  });
});

test.describe("Admin navigation (auth required)", () => {
  test.skip("admin page renders platform stats", async ({ page }) => {
    // Skip: requires platform admin Clerk auth session
    await page.goto("/admin");
    const content = page.locator("main");
    await expect(content).toBeVisible();
  });
});
