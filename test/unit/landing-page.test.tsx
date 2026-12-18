import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MarketingHome from "@/app/(marketing)/page";

/**
 * The public home page, as visitors get it (not the old one developers see). It keeps its words and its one way in,
 * says only what is finished and switched on (in the Features page's own words), and its pictures of the product are
 * made of plainly pretend data, for the eye only.
 */

vi.mock("@/lib/feature-readiness", async (original) => ({
  ...(await original<typeof import("@/lib/feature-readiness")>()),
  oldPageShown: () => false,
}));
// The old page's scroll animations ask the browser what is on screen; the test browser has no answer, so nothing is.
class NoneOnScreen {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
vi.stubGlobal("IntersectionObserver", NoneOnScreen);
beforeEach(() => void render(<MarketingHome />));
afterEach(cleanup);

/** What a screen reader, or a search engine, reads: the page without what is hidden from them. */
function readWords() {
  const copy = document.body.cloneNode(true) as HTMLElement;
  for (const hidden of copy.querySelectorAll("[aria-hidden='true']")) hidden.remove();
  return copy.textContent ?? "";
}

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
  ["doing things by itself", /automat|auto-|posts? for you|publish|schedul(e|es|ed|ing) posts?/i],
  ["connected services", /Google|Outlook|Gmail|Zapier|Stripe|Zillow/i],
  ["how many use it, or all-in-one claims", /trusted by|thousands|all-in-one|everything you need|replace \d|unlimited|\bbest\b|#1|customers|testimonial|award/i],
  ["a legal promise", /complian|fair housing|guarantee|\blegal/i],
  ["the promo video, the assistant or AI", /\bvideos?\b|\breels?\b|assistant|\bAI\b/i],
];

it.each(BANNED)("says nothing about %s, pictures included", (_, banned) => {
  expect(document.body.textContent ?? "").not.toMatch(banned);
});

it("keeps its headline, its words and its one way in", () => {
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("A clear home for your contacts.");
  expect(readWords()).toContain("Keep people, household details, mailing addresses, and follow-up work together. Bring your existing list and make it your own.");
  const links = screen.getAllByRole("link");
  expect(links.length).toBeGreaterThanOrEqual(1);
  for (const link of links) {
    expect(link).toHaveAttribute("href", "/dashboard/contacts");
    expect(link).toHaveAccessibleName("Open your workspace");
  }
});

it("one idea per band, each with a real heading in order, numbered for the eye only", () => {
  const headings = screen.getAllByRole("heading").map((one) => [one.tagName, one.textContent]);
  expect(headings).toEqual([
    ["H1", "A clear home for your contacts."],
    ["H2", "Contacts"],
    ["H2", "Each listing, one stage at a time"],
    ["H2", "Flyers"],
    ["H2", "Tasks and Today"],
    ["H2", "Bring your existing list and make it your own."],
  ]);
  // Each band says what it is in the Features page's own words.
  for (const line of [
    "The people you know, and what you need to remember about them.",
    "Names, phones, emails and mailing addresses, with a second person in the same household",
    "Bring your list in from a CSV or Excel (.xlsx) file, and choose what happens to people you already have",
    "Win the listing, Prep, Marketing, Live, Under contract, Closed. Each stage has its own short list of steps.",
    "A checklist for the stage the house is in, so you see what is next",
    "A one-page flyer for the house, made from the description you approved.",
    "Download it as a PDF, ready to print",
    "What to do next, without keeping it all in your head.",
    "Today shows the showing agents to get back to and your recent open house visitors",
  ]) {
    expect(readWords()).toContain(line);
  }
  for (const number of ["No. 01", "No. 02", "No. 03", "No. 04"]) expect(screen.getByText(number).closest("[aria-hidden='true']")).not.toBeNull();
});

it("its pictures of the product are pretend, made of markup, and hidden from screen readers", () => {
  const pictures = document.querySelectorAll("[data-illustration]");
  expect(pictures.length).toBeGreaterThanOrEqual(4);
  for (const picture of pictures) {
    expect(picture).toHaveAttribute("aria-hidden", "true");
    expect(within(picture as HTMLElement).queryAllByRole("link")).toEqual([]);
  }
  // The pretend people and the pretend house appear only in the pictures.
  for (const pretend of ["Pat Morgan", "Coral Way"]) {
    expect(document.body.textContent).toContain(pretend);
    expect(readWords()).not.toContain(pretend);
  }
  // No photographs, no emoji: everything is drawn in code.
  expect(document.querySelectorAll("img")).toHaveLength(0);
  expect(document.body.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  // The engraved linework and the watermark, for the eye only.
  for (const ornament of document.querySelectorAll(".engraved, .watermark")) expect(ornament.closest("[aria-hidden='true']")).not.toBeNull();
  expect(document.querySelectorAll(".engraved").length).toBeGreaterThanOrEqual(1);
});
