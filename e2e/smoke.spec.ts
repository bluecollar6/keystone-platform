import { test, expect } from "@playwright/test";

test.describe("Marketing page smoke tests", () => {
  test("marketing page loads at /", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/.*/); // Page loads without error
  });

  test("has a heading about real estate agents", async ({ page }) => {
    await page.goto("/");
    const heading = page.locator("h1");
    await expect(heading).toContainText("Real Estate Agent");
  });

  test("has Start Free Trial link", async ({ page }) => {
    await page.goto("/");
    const cta = page.locator('a:has-text("Start Free Trial")').first();
    await expect(cta).toBeVisible();
  });

  test("has pricing link in navigation or content", async ({ page }) => {
    await page.goto("/");
    const pricingLink = page
      .locator('a[href*="pricing"]')
      .first();
    await expect(pricingLink).toBeVisible();
  });

  test("displays pricing tiers on the page", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("text=Solo Agent")).toBeVisible();
    await expect(page.locator("text=Team")).toBeVisible();
    await expect(page.locator("text=Brokerage")).toBeVisible();
  });

  test("pricing section shows correct prices", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("text=$49")).toBeVisible();
    await expect(page.locator("text=$99")).toBeVisible();
    await expect(page.locator("text=$249")).toBeVisible();
  });

  test("navigation links are present and clickable", async ({ page }) => {
    await page.goto("/");

    // Check that common navigation links exist
    const navLinks = page.locator("nav a");
    const count = await navLinks.count();
    expect(count).toBeGreaterThan(0);

    // Features link should be present
    const featuresLink = page.locator('a[href*="features"], a:has-text("Features")').first();
    await expect(featuresLink).toBeVisible();
  });
});

test.describe("Portal page smoke tests", () => {
  test("portal root loads without error", async ({ page }) => {
    const response = await page.goto("/portal");
    // Accept 200 or redirect (302/307) — both indicate the page is handled
    expect(response?.status()).toBeLessThan(500);
  });

  test("portal search page loads without error", async ({ page }) => {
    const response = await page.goto("/portal/search");
    expect(response?.status()).toBeLessThan(500);
  });

  test("portal contact page loads without error", async ({ page }) => {
    const response = await page.goto("/portal/contact");
    expect(response?.status()).toBeLessThan(500);
  });
});

test.describe("Dashboard pages (auth required)", () => {
  // Dashboard routes require Clerk authentication.
  // These tests verify the routes respond without 500 errors.
  // Full dashboard testing requires auth setup (Clerk test tokens).

  test.skip("dashboard loads or redirects to login", async ({ page }) => {
    // Skip: requires Clerk auth session to test fully.
    // When auth is set up, this should verify the dashboard layout renders.
    const response = await page.goto("/dashboard");
    expect(response?.status()).toBeLessThan(500);
  });

  test.skip("dashboard contacts page loads or redirects", async ({ page }) => {
    // Skip: requires Clerk auth session.
    const response = await page.goto("/dashboard/contacts");
    expect(response?.status()).toBeLessThan(500);
  });
});

test.describe("Admin pages (auth required)", () => {
  test.skip("admin page loads or redirects to login", async ({ page }) => {
    // Skip: requires platform admin Clerk auth session.
    const response = await page.goto("/admin");
    expect(response?.status()).toBeLessThan(500);
  });
});
