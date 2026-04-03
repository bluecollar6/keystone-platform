import twilio from "twilio";

let twilioClient: twilio.Twilio | null = null;

export function getTwilioClient(): twilio.Twilio {
  if (!twilioClient) {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!accountSid || !authToken) {
      throw new Error("TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are required");
    }
    twilioClient = twilio(accountSid, authToken);
  }
  return twilioClient;
}

/**
 * Get a Twilio client scoped to an org's sub-account.
 */
export function getSubAccountClient(subAccountSid: string): twilio.Twilio {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    throw new Error("TWILIO_AUTH_TOKEN is required");
  }
  return twilio(subAccountSid, authToken);
}

/**
 * Estimate SMS segment count.
 * GSM-7: 160 chars per segment, Unicode: 70 chars per segment.
 */
export function estimateSegments(message: string): {
  segments: number;
  encoding: "GSM-7" | "Unicode";
  charsRemaining: number;
} {
  const isGsm = /^[\x20-\x7E\n\r]+$/.test(message);
  const limit = isGsm ? 160 : 70;
  const multiLimit = isGsm ? 153 : 67; // Multi-segment overhead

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

/**
 * Verify Twilio webhook signature.
 */
export function verifyTwilioSignature(
  authToken: string,
  signature: string,
  url: string,
  params: Record<string, string>
): boolean {
  return twilio.validateRequest(authToken, signature, url, params);
}
