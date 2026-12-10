export type BillingTier = "solo" | "team" | "brokerage";
const TIERS: BillingTier[] = ["solo", "team", "brokerage"];
type CatalogEnvironment = Record<string, string | undefined>;
/** Whether anyone can pay here: the server has a Stripe key. Until then nothing may ask for money or depend on it. */
export const billingSetUp = (environment: CatalogEnvironment = process.env): boolean => Boolean(environment.STRIPE_SECRET_KEY?.trim());
export function tierForPrice(priceId: string, environment: CatalogEnvironment = process.env): BillingTier | undefined {
  return TIERS.find((tier) => ["MONTHLY", "ANNUAL"].some((interval) => environment[`STRIPE_PRICE_${tier.toUpperCase()}_${interval}`] === priceId));
}
export function checkoutSelection(input: { tier?: BillingTier; priceId?: string; isAnnual?: boolean; seatCount?: number }, environment: CatalogEnvironment = process.env) {
  const tier = input.tier ?? (input.priceId ? tierForPrice(input.priceId, environment) : undefined);
  if (!tier) throw new Error("Select a supported subscription plan");
  const interval = input.isAnnual ? "ANNUAL" : "MONTHLY";
  const price = environment[`STRIPE_PRICE_${tier.toUpperCase()}_${interval}`];
  if (!price) throw new Error(`Billing for this plan is not configured (${tier.toUpperCase()}_${interval})`);
  if (input.priceId && input.priceId !== price) throw new Error("Invalid subscription price");
  const seats = input.seatCount ?? 1;
  if (!Number.isSafeInteger(seats) || seats < 1 || seats > 1000 || (tier === "solo" && seats !== 1)) throw new Error("Invalid seat count");
  const lineItems: { price: string; quantity: number }[] = [{ price, quantity: 1 }];
  if (seats > 1) {
    const seatPrice = environment[`STRIPE_PRICE_${tier.toUpperCase()}_SEAT_${interval}`];
    if (!seatPrice) throw new Error("Seat billing is not configured for this plan");
    lineItems.push({ price: seatPrice, quantity: seats - 1 });
  }
  return { tier, seats, lineItems };
}
