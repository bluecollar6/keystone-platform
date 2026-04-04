/**
 * Mock Twilio API responses and webhook payloads.
 */

export const MOCK_TWILIO_MESSAGE_RESPONSE = {
  sid: "SM_test_abc123def456",
  accountSid: "AC_test_main_account",
  to: "+12395550101",
  from: "+12395559999",
  body: "Hi Alice, new listings matching your search are available!",
  status: "queued" as const,
  dateCreated: new Date().toISOString(),
  dateUpdated: new Date().toISOString(),
  direction: "outbound-api" as const,
  price: null,
  priceUnit: "USD",
  errorCode: null,
  errorMessage: null,
};

export const MOCK_TWILIO_INBOUND_SMS_WEBHOOK = {
  MessageSid: "SM_test_inbound_789",
  AccountSid: "AC_test_sub_account",
  From: "+12395550101",
  To: "+12395559999",
  Body: "Yes, I would like to schedule a showing for the Gulf Shore property.",
  NumMedia: "0",
  NumSegments: "1",
  SmsStatus: "received",
  ApiVersion: "2010-04-01",
};

export const MOCK_TWILIO_STATUS_CALLBACK = {
  MessageSid: "SM_test_abc123def456",
  MessageStatus: "delivered",
  AccountSid: "AC_test_sub_account",
  From: "+12395559999",
  To: "+12395550101",
  ApiVersion: "2010-04-01",
};

/**
 * Factory to create a mock Twilio client for dependency injection.
 */
export function createMockTwilioClient() {
  const sentMessages: Array<{
    to: string;
    from: string;
    body: string;
  }> = [];

  return {
    messages: {
      create: async (params: { to: string; from: string; body: string }) => {
        sentMessages.push(params);
        return {
          ...MOCK_TWILIO_MESSAGE_RESPONSE,
          to: params.to,
          from: params.from,
          body: params.body,
        };
      },
    },
    getSentMessages: () => sentMessages,
    reset: () => {
      sentMessages.length = 0;
    },
  };
}
