import { PLATFORM_DOMAIN, isStandInAddress } from "./platformDomain";

/**
 * Whether an agent's own web address can be connected at all: every account behind it is set up, and the platform has
 * its real address. Says nothing about one connected before: that stays in use (the two below) whatever is missing here.
 */
export function connectingReady(env: Record<string, string | undefined> = process.env): boolean {
  const accounts = [env.CLOUDFLARE_API_TOKEN, env.CLOUDFLARE_ZONE_ID, env.CLOUDFLARE_CNAME_TARGET];
  return accounts.every((one) => one?.trim()) && !isStandInAddress(PLATFORM_DOMAIN);
}

export function verifiedWebsite(org: { customDomainVerified?: boolean; domainVerificationSource?: string }) {
  return org.customDomainVerified === true && org.domainVerificationSource === "cloudflare";
}
export function verifiedEmail(org: { resendDomainVerified?: boolean; emailVerificationSource?: string }) {
  return org.resendDomainVerified === true && org.emailVerificationSource === "resend";
}
