/**
 * Client-safe Twilio utilities (no Node.js SDK dependency).
 */

/**
 * Estimate SMS segment count.
 * GSM-7: 160 chars per segment, Unicode: 70 chars per segment.
 */
export function estimateSegments(message: string): {
  segments: number;
  encoding: "GSM-7" | "Unicode";
  charsRemaining: number;
} {
  const isGsm = /^[\x20-\x7E\n\r]*$/.test(message);
  const limit = isGsm ? 160 : 70;
  const multiLimit = isGsm ? 153 : 67;

  if (message.length === 0) {
    return { segments: 0, encoding: "GSM-7", charsRemaining: limit };
  }

  if (message.length <= limit) {
    return {
      segments: 1,
      encoding: isGsm ? "GSM-7" : "Unicode",
      charsRemaining: limit - message.length,
    };
  }

  return {
    segments: Math.ceil(message.length / multiLimit),
    encoding: isGsm ? "GSM-7" : "Unicode",
    charsRemaining: multiLimit - (message.length % multiLimit),
  };
}
