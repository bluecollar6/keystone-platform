export function verifiedWebsite(org: { customDomainVerified?: boolean; domainVerificationSource?: string }) {
  return org.customDomainVerified === true && org.domainVerificationSource === "cloudflare";
}
export function verifiedEmail(org: { resendDomainVerified?: boolean; emailVerificationSource?: string }) {
  return org.resendDomainVerified === true && org.emailVerificationSource === "resend";
}
