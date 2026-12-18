import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import FeaturesPage from "@/app/(marketing)/features/page";

beforeEach(() => void render(<FeaturesPage />));
afterEach(cleanup);

/* What the page says, and where it links, are pinned by features-page.test.tsx. This pins how it may look. */
describe("the Features page's look", () => {
  it("numbers each part for the eye only, from No. 01 to No. 10", () => {
    const numbers = [...document.body.querySelectorAll("[data-number]")];
    expect(numbers.map((one) => one.textContent)).toEqual(Array.from({ length: 10 }, (_, at) => `No. ${String(at + 1).padStart(2, "0")}`));
    for (const one of numbers) expect(one.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it("shows the product in pretend pictures, hidden from screen readers and with nothing to press", () => {
    const pictures = [...document.body.querySelectorAll("[data-illustration]")];
    expect(pictures.length).toBeGreaterThanOrEqual(4);
    for (const one of pictures) {
      expect(one.getAttribute("aria-hidden")).toBe("true");
      expect(one.querySelector("a, button, input")).toBeNull();
    }
    expect(document.body.querySelector("img")).toBeNull();
    expect(document.body.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("keeps the engraved ornament hidden, and the one heading at the top", () => {
    for (const one of document.body.querySelectorAll(".engraved, .watermark")) expect(one.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 }).map((one) => one.textContent)).toEqual(["Features"]);
    expect(screen.getByText(/The everyday work of selling a home/)).toBeTruthy();
  });
});
