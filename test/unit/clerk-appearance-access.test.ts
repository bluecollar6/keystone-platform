import { describe, expect, it } from "vitest";
import { AUTH_APPEARANCE } from "@/lib/clerk-appearance";

/* Found by the public pages' review: Clerk's own defaults fall short here. */
describe("the sign-in and sign-up look, for everyone", () => {
  const elements = AUTH_APPEARANCE.elements as Record<string, string>;

  it("sets the Apple and Google button words in full ink, not Clerk's faded grey (4.34:1 on paper)", () => {
    expect(elements.socialButtonsBlockButtonText).toContain("text-foreground!");
  });

  it("gives the phone box's country picker a visible focus mark", () => {
    expect(elements.selectButton).toMatch(/focus-visible:outline-2!/);
    expect(elements.selectButton).toMatch(/focus-visible:outline-ring!/);
  });
});
