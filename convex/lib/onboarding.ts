import { v } from "convex/values";

export const ONBOARDING_STEP_KEYS = [
  "welcome",
  "plan",
  "subdomain",
  "branding",
  "mls",
  "email",
  "sms",
  "import",
  "website",
] as const;

export type OnboardingStepKey = (typeof ONBOARDING_STEP_KEYS)[number];

export const onboardingStepValidator = v.union(
  v.literal("welcome"),
  v.literal("plan"),
  v.literal("subdomain"),
  v.literal("branding"),
  v.literal("mls"),
  v.literal("email"),
  v.literal("sms"),
  v.literal("import"),
  v.literal("website")
);
