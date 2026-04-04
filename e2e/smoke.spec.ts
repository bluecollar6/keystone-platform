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
});
