import { Resend } from "resend";
// Relative, not "@/": the backend imports this file and has no "@/" paths.
import { PLATFORM_DOMAIN } from "../../convex/lib/platformDomain";

let resendClient: Resend | null = null;

export function getResendClient(): Resend {
  if (!resendClient) {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      throw new Error("RESEND_API_KEY is not set");
    }
    resendClient = new Resend(apiKey);
  }
  return resendClient;
}

/**
 * Build the "from" email address for an organization.
 * Uses the org's verified domain if available, otherwise the platform domain.
 */
export function getFromAddress(org: {
  name: string;
  resendDomainVerified?: boolean | null;
  emailVerificationSource?: string;
  customDomain?: string | null;
  subdomain: string;
}): string {
  if (org.resendDomainVerified && org.emailVerificationSource === "resend" && org.customDomain) {
    return `${org.name} <noreply@${org.customDomain}>`;
  }
  return `${org.name} <${org.subdomain}@mail.${PLATFORM_DOMAIN}>`;
}
