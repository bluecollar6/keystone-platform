import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/providers/convex-client-provider", () => ({
  ConvexClientProvider: ({ children }: { children: React.ReactNode }) => children,
}));
import UnsubscribeLayout from "@/app/unsubscribe/layout";
import { PLATFORM_NAME } from "@/lib/constants";

beforeEach(() => void render(<UnsubscribeLayout><h1>The page itself</h1></UnsubscribeLayout>));
afterEach(cleanup);

/* Only the frame around the email-preference pages is restyled; the pages and their words are pinned elsewhere. */
describe("the email-preferences frame", () => {
  it("holds the page as its one heading, with the same line beneath", () => {
    expect(screen.getAllByRole("heading").map((one) => one.textContent)).toEqual(["The page itself"]);
    expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading"));
    expect(screen.getByText(`Email preferences, managed by ${PLATFORM_NAME}.`)).toBeInTheDocument();
  });

  it("carries the small logo above the page, and its rule only for the eye", () => {
    expect(screen.getAllByRole("link").map((one) => [one.getAttribute("aria-label"), one.getAttribute("href")])).toEqual([[`${PLATFORM_NAME} home`, "/"]]);
    const rule = document.body.querySelector(".gold-rule");
    expect(rule).not.toBeNull();
    expect(rule!.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it("makes the logo link a 44px tap target (found at 390 wide: 28px)", () => {
    expect(screen.getByRole("link", { name: `${PLATFORM_NAME} home` }).className).toMatch(/\bmin-h-11\b/);
  });
});
