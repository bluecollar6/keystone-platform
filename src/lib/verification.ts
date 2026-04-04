/**
 * Email/Phone Verification Utilities
 *
 * ZeroBounce: email verification (valid, invalid, catch-all, unknown, spamtrap)
 * Numverify: phone verification (valid, line_type, carrier)
 *
 * The actual API calls live in convex/verificationActions.ts (Node.js actions).
 * This file provides client-side helpers and types.
 */

export type EmailVerificationStatus =
  | "valid"
  | "invalid"
  | "catch_all"
  | "unknown"
  | "spamtrap"
  | "pending";

export type PhoneLineType = "mobile" | "landline" | "voip" | "unknown";

export type VerificationField =
  | "primaryEmail"
  | "spouseEmail"
  | "primaryPhone"
  | "spousePhone";

export interface VerificationResult {
  _id: string;
  contactId: string;
  field: VerificationField;
  value: string;
  provider: "zerobounce" | "numverify" | "mock";
  status: EmailVerificationStatus;
  lineType?: PhoneLineType;
  carrier?: string;
  verifiedAt: number;
}

/**
 * Get display color for verification status.
 */
export function getVerificationColor(
  status: EmailVerificationStatus
): "green" | "red" | "yellow" | "gray" {
  switch (status) {
    case "valid":
      return "green";
    case "invalid":
    case "spamtrap":
      return "red";
    case "catch_all":
    case "unknown":
      return "yellow";
    case "pending":
      return "gray";
  }
}

/**
 * Get display label for verification status.
 */
export function getVerificationLabel(status: EmailVerificationStatus): string {
  switch (status) {
    case "valid":
      return "Verified";
    case "invalid":
      return "Invalid";
    case "catch_all":
      return "Catch-All";
    case "unknown":
      return "Unknown";
    case "spamtrap":
      return "Spam Trap";
    case "pending":
      return "Verifying...";
  }
}

/**
 * Check if a phone line type supports SMS.
 */
export function canReceiveSms(lineType?: PhoneLineType): boolean {
  if (!lineType) return true; // Assume yes if unknown
  return lineType === "mobile" || lineType === "voip";
}

/**
 * Get a human-readable label for phone line type.
 */
export function getLineTypeLabel(lineType?: PhoneLineType): string {
  switch (lineType) {
    case "mobile":
      return "Mobile";
    case "landline":
      return "Landline";
    case "voip":
      return "VoIP";
    default:
      return "Unknown";
  }
}
