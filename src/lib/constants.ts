export const PLATFORM_NAME = "Estate Vision";
/** The platform's own web address, kept in one place with the backend's copy. */
export { PLATFORM_DOMAIN } from "../../convex/lib/platformDomain";

export const SUBSCRIPTION_TIERS = {
  solo: {
    name: "Solo Agent",
    price: 49,
    annualPrice: 490,
    smsLimit: 500,
    emailLimit: 5000,
  },
  team: {
    name: "Team",
    basePrice: 99,
    seatPrice: 29,
    smsLimit: 1500,
    emailLimit: 15000,
  },
  brokerage: {
    name: "Brokerage",
    basePrice: 249,
    seatPrice: 19,
    smsLimit: 5000,
    emailLimit: 50000,
  },
} as const;

// Stripe bypass mode — set to false when Stripe products/prices are created
// and legal/accounting is ready. When true, billing actions show a confirmation
// dialog instead of redirecting to Stripe Checkout.
export const STRIPE_BYPASS_MODE = process.env.NEXT_PUBLIC_STRIPE_BYPASS_MODE === "true";

// Stripe Price IDs — set these after creating products in Stripe Dashboard
// These are ignored when STRIPE_BYPASS_MODE is true.
export const STRIPE_PRICES = {
  solo_monthly: "",
  solo_annual: "",
  team_monthly: "",
  team_seat: "",
  brokerage_monthly: "",
  brokerage_seat: "",
  custom_domain_addon: "",
} as const;
