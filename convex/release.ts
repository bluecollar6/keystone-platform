import { v } from "convex/values";
import { query, internalQuery } from "./_generated/server";
import { linkSecretReady } from "./lib/unsubscribeToken";

/** Public compatibility metadata only; never include secrets or tenant data. */
export const status = query({
  args: {},
  returns: v.object({ version: v.literal("0.2.0"), contactAddressImport: v.literal(true), enforcedWriteRoles: v.literal(true), verifiedPublicForms: v.literal(true), explicitFieldClearing: v.literal(true) }),
  handler: () => ({ version: "0.2.0", contactAddressImport: true, enforcedWriteRoles: true, verifiedPublicForms: true, explicitFieldClearing: true } as const),
});

/** Operator-only readiness check: return names, never credential values. */
export const readiness = internalQuery({
  args: {},
  handler: () => {
    const required = [
      "CLERK_JWT_ISSUER_DOMAIN", "CLERK_WEBHOOK_SECRET", "NEXT_PUBLIC_APP_URL", "CONVEX_SITE_URL",
      "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_SOLO_MONTHLY", "STRIPE_PRICE_SOLO_ANNUAL",
      "STRIPE_PRICE_TEAM_MONTHLY", "STRIPE_PRICE_TEAM_ANNUAL", "STRIPE_PRICE_TEAM_SEAT_MONTHLY", "STRIPE_PRICE_TEAM_SEAT_ANNUAL",
      "STRIPE_PRICE_BROKERAGE_MONTHLY", "STRIPE_PRICE_BROKERAGE_ANNUAL", "STRIPE_PRICE_BROKERAGE_SEAT_MONTHLY", "STRIPE_PRICE_BROKERAGE_SEAT_ANNUAL",
      "RESEND_API_KEY", "RESEND_WEBHOOK_SECRET", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ZONE_ID", "CLOUDFLARE_CNAME_TARGET", "TURNSTILE_SECRET_KEY",
      "UNSUBSCRIBE_LINK_SECRET",
    ];
    return {
      missing: required.filter((key) => !process.env[key]?.trim()),
      // The unsubscribe link's signing secret: every marketing email needs it, so nothing marketing is sent without
      // it. Base64 of at least 32 random bytes (docs/deployment-guide.md).
      unsubscribeLink: linkSecretReady() ? "ready" : process.env.UNSUBSCRIBE_LINK_SECRET?.trim() ? "too_short" : "missing",
      unsafeDemoFlags: ["ENABLE_DEMO_TOOLS", "STRIPE_BYPASS_MODE"].filter((key) => process.env[key] === "true"),
    };
  },
});
