import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import NotFound from "@/app/not-found";
import { PLATFORM_NAME } from "@/lib/constants";

beforeEach(() => void render(<NotFound />));
afterEach(cleanup);

/* The redesign may change how the missing-page screen looks, never what it says or where it leads. */
describe("the page-not-found screen", () => {
  it("says the same words and leads home", () => {
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getAllByRole("heading").map((one) => `${one.tagName} ${one.textContent}`)).toEqual(["H1 This page is not here."]);
    expect(screen.getByText("Page not found")).toBeInTheDocument();
    expect(screen.getByText("The link may be old, or the page may have moved.")).toBeInTheDocument();
    // The logo is a link home too, named for screen readers.
    expect(screen.getAllByRole("link").map((one) => [one.getAttribute("aria-label") ?? one.textContent, one.getAttribute("href")])).toEqual([
      [`${PLATFORM_NAME} home`, "/"],
      ["Go to the home page", "/"],
    ]);
  });

  it("wears the engraved look, kept away from screen readers", () => {
    const ornament = [...document.body.querySelectorAll(".engraved, .watermark")];
    expect(ornament.length).toBeGreaterThan(0);
    for (const one of ornament) expect(one.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});
