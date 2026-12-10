import QRCode from "qrcode";
import { PLATFORM_DOMAIN } from "@/lib/constants";

/**
 * Generate a QR code as a data URL (PNG).
 */
export async function generateQRCodeDataUrl(
  url: string,
  options?: { width?: number; margin?: number }
): Promise<string> {
  return QRCode.toDataURL(url, {
    width: options?.width ?? 300,
    margin: options?.margin ?? 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#000000",
      light: "#FFFFFF",
    },
  });
}

/**
 * Generate a QR code as an SVG string.
 */
export async function generateQRCodeSVG(
  url: string,
  options?: { width?: number; margin?: number }
): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    width: options?.width ?? 300,
    margin: options?.margin ?? 2,
    errorCorrectionLevel: "M",
  });
}

/**
 * Get the branded base URL for an org.
 * Never hardcode a domain.
 */
export function getBaseUrl(org: {
  customDomain?: string;
  customDomainVerified?: boolean;
  subdomain: string;
}): string {
  if (org.customDomain && org.customDomainVerified) {
    return `https://${org.customDomain}`;
  }
  return `https://${org.subdomain}.${PLATFORM_DOMAIN}`;
}

/**
 * Build a QR scan URL with the org's branded domain.
 */
export function buildQRScanUrl(
  org: { customDomain?: string; customDomainVerified?: boolean; subdomain: string },
  code: string,
  type: "contact" | "openHouse" | "newConstruction"
): string {
  const base = getBaseUrl(org);
  switch (type) {
    case "openHouse":
      return `${base}/qr/oh/${code}`;
    case "newConstruction":
      return `${base}/qr/nc/${code}`;
    default:
      return `${base}/qr/${code}`;
  }
}

/**
 * Generate a short unique code for QR codes.
 */
export function generateShortCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}
