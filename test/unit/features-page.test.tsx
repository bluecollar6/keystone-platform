import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import FeaturesPage from "@/app/(marketing)/features/page";
import { SWITCHES, isFeatureRouteAvailable } from "@/lib/feature-readiness";

beforeEach(() => void render(<FeaturesPage />));
afterEach(cleanup);
const words = () => document.body.textContent ?? "";

/**
 * What the public page may not say while it is untrue, hidden or not decided, and why. Take a line out only when the
 * thing itself is finished and switched on for agents.
 */
const BANNED: Array<[string, RegExp]> = [
  ["a price or a plan", /\$|\bprices? (start|from)|per month|\/mo\b|\bseats?\b|subscri|discount|\bplans?\b/i],
  ["a trial or a free offer", /\btrial\b|\bfree\b|credit card|cancel any ?time/i],
  ["something still to come", /coming soon|screenshots?|preview|beta|early access|\bsoon\b/i],
  ["texting", /\bSMS\b|text messag|\btexting\b|10DLC|TCPA|Twilio/i],
  ["home search, the MLS or a client login", /\bMLS\b|\bIDX\b|home search|property search|saved search|\bportal\b|client login|listing alerts?/i],
  ["a website, a blog or a domain", /\bwebsites?\b|\bblog\b|\bdomain\b|\bSEO\b/i],
  ["email campaigns or tracking", /campaign|\bdrip\b|newsletter|open rate|click(s|ed)? track|unsubscribe|A\/B/i],
  ["scores, tracking or predictions", /\bscor(e|es|ing)\b|hot leads?|behaviou?ral|intelligence|predict/i],
  ["deals, commission, calendars or reminders", /commission|transaction|\bdeals?\b|calendar|reminder|e-?sign/i],
  ["teams, routing, an API or support levels", /lead routing|\bAPI\b|white-?label|priority support|brokerage-wide|\bteams?\b/i],
  ["posting, or doing things by itself", /automat|auto-|posts? for you|publish|schedul(e|es|ed|ing) posts?|follow-up/i],
  ["connected services", /Google|Outlook|Gmail|Zapier|Stripe|Zillow/i],
  ["how many use it, or all-in-one claims", /trusted by|thousands|all-in-one|everything you need|replace \d|unlimited|\bbest\b|#1/i],
  ["a legal promise", /complian|fair housing|guarantee|\blegal/i],
  ["the promo video, which needs the owner's own computer", /\bvideos?\b|\breels?\b/i],
];

describe("the public Features page", () => {
  it.each(BANNED)("says nothing about %s", (_, banned) => {
    expect(words()).not.toMatch(banned);
  });

  it("covers what is finished, each with at least two true lines", () => {
    expect(screen.getAllByRole("heading", { level: 2 }).slice(0, -1).map((one) => one.textContent)).toEqual([
      "Contacts", "Each listing, one stage at a time", "Photos and the description", "Flyers", "Social and picture posts", "Seller net sheet",
      "Offers, side by side", "Showings and the seller update", "Open house sign-in sheet", "Tasks and Today",
    ]);
    for (const list of screen.getAllByRole("list")) expect(list.children.length).toBeGreaterThan(1);
  });

  it("says plainly that the agent approves the words and posts them", () => {
    expect(words()).toContain("Nothing it writes is used until you have read it, changed what you like and approved it");
    expect(words()).toContain("You copy them and post them yourself.");
  });

  it("links only to screens that are on, and stays behind its own switch", () => {
    for (const link of screen.getAllByRole("link")) expect(isFeatureRouteAvailable(link.getAttribute("href")!, false)).toBe(true);
    expect(SWITCHES.features).toBe(false);
  });
});
