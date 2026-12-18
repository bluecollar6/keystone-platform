import { describe, expect, it } from "vitest";
import { AUTH_APPEARANCE } from "@/lib/clerk-appearance";

/* Found by the public pages' review: Clerk's own defaults fall short here. */
describe("the sign-in and sign-up look, for everyone", () => {
  const elements = AUTH_APPEARANCE.elements as Record<string, string>;

  it("sets the Apple and Google button words in full ink, not Clerk's faded grey (4.34:1 on paper)", () => {
    expect(elements.socialButtonsBlockButtonText).toContain("text-foreground!");
  });

  it("gives Clerk's small links and the show-password eye a 44px tap target (found at 390 wide: 16–32px)", () => {
    // The two links sit inside a sentence: their 44px target is an invisible layer around them, so the words stay
    // on the sentence's line (a taller box pushed "Sign up" 8px down).
    for (const key of ["formFieldAction", "footerActionLink"]) {
      expect([key, elements[key]]).toEqual([key, expect.stringMatching(/(?=.*\brelative!)(?=.*\bafter:absolute!)(?=.*\bafter:-inset-y-3\.5!)/)]);
      expect([key, elements[key]]).not.toEqual([key, expect.stringMatching(/\b(min-h-11|inline-flex)!/)]);
    }
    expect(elements.formFieldInputShowPasswordButton).toMatch(/(?=.*\bmin-h-11!)(?=.*\bmin-w-11!)/);
  });

  it("gives the phone box's country picker a visible focus mark", () => {
    expect(elements.selectButton).toMatch(/focus-visible:outline-2!/);
    expect(elements.selectButton).toMatch(/focus-visible:outline-ring!/);
  });
});
