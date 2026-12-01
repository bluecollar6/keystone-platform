import { expect, it } from "vitest";
import { checkoutSelection, tierForPrice } from "../../convex/lib/billingCatalog";
const environment = { STRIPE_PRICE_SOLO_MONTHLY: "solo-month", STRIPE_PRICE_TEAM_ANNUAL: "team-year", STRIPE_PRICE_TEAM_SEAT_ANNUAL: "seat-year" };
it("derives tier and seat charges only from the approved server catalog", () => {
  expect(checkoutSelection({ tier: "team", isAnnual: true, seatCount: 3 }, environment)).toEqual({ tier: "team", seats: 3, lineItems: [{ price: "team-year", quantity: 1 }, { price: "seat-year", quantity: 2 }] });
  expect(tierForPrice("team-year", environment)).toBe("team");
  expect(() => checkoutSelection({ priceId: "attacker-price" }, environment)).toThrow("supported");
  expect(() => checkoutSelection({ tier: "solo", priceId: "attacker-price" }, environment)).toThrow("Invalid");
  expect(() => checkoutSelection({ tier: "solo", seatCount: 2 }, environment)).toThrow("seat count");
});
it("fails visibly when plan or seat configuration is missing", () => {
  expect(() => checkoutSelection({ tier: "brokerage" }, environment)).toThrow("not configured");
  expect(() => checkoutSelection({ tier: "team", isAnnual: true, seatCount: 2 }, { STRIPE_PRICE_TEAM_ANNUAL: "team" })).toThrow("Seat billing");
});
