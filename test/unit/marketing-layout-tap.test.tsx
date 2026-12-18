import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import MarketingLayout from "@/app/(marketing)/layout";
import { PLATFORM_DOMAIN, PLATFORM_NAME } from "@/lib/constants";

beforeEach(() => void render(<MarketingLayout><p>The page</p></MarketingLayout>));
afterEach(cleanup);

/* Found at 390 wide: the public header's and footer's links were 20–40px tall. A finger needs 44. */
it("gives every link in the public header and footer a 44px target, except the support address the owner is deciding on", () => {
  const links = screen.getAllByRole("link");
  const support = links.find((one) => one.getAttribute("href") === `mailto:support@${PLATFORM_DOMAIN}`);
  expect(support).toBeTruthy();
  for (const one of links) {
    if (one === support) continue;
    expect([one.getAttribute("aria-label") ?? one.textContent, one.className]).toEqual([
      one.getAttribute("aria-label") ?? one.textContent,
      expect.stringMatching(/\bmin-h-11\b/),
    ]);
  }
  expect(links.filter((one) => one.getAttribute("aria-label") === `${PLATFORM_NAME} home`)).toHaveLength(2);
});
