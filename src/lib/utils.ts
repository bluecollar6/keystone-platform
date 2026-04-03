import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Build the base URL for an organization's branded site.
 * Uses the verified custom domain if available, otherwise the subdomain.
 */
export function getBaseUrl(org: {
  customDomain?: string | null;
  customDomainVerified?: boolean | null;
  subdomain: string;
}): string {
  if (org.customDomain && org.customDomainVerified) {
    return `https://${org.customDomain}`;
  }
  return `https://${org.subdomain}.realplatform.com`;
}
