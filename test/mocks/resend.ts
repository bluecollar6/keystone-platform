/**
 * Mock Resend API responses and webhook payloads.
 */

export const MOCK_RESEND_SEND_RESPONSE = {
  id: "resend_msg_test_abc123",
  from: "agent@test-realty-a.realplatform.com",
  to: ["alice@example.com"],
  created_at: new Date().toISOString(),
};

export const MOCK_RESEND_BATCH_RESPONSE = {
  data: [
    { id: "resend_msg_test_001" },
    { id: "resend_msg_test_002" },
    { id: "resend_msg_test_003" },
  ],
};

export const MOCK_RESEND_WEBHOOK_DELIVERED = {
  type: "email.delivered",
  created_at: new Date().toISOString(),
  data: {
    email_id: "resend_msg_test_abc123",
    from: "agent@test-realty-a.realplatform.com",
    to: ["alice@example.com"],
    subject: "New Listings in Naples",
    created_at: new Date().toISOString(),
  },
};

export const MOCK_RESEND_WEBHOOK_OPENED = {
  type: "email.opened",
  created_at: new Date().toISOString(),
  data: {
    email_id: "resend_msg_test_abc123",
    from: "agent@test-realty-a.realplatform.com",
    to: ["alice@example.com"],
    subject: "New Listings in Naples",
    created_at: new Date().toISOString(),
  },
};

export const MOCK_RESEND_WEBHOOK_BOUNCED = {
  type: "email.bounced",
  created_at: new Date().toISOString(),
  data: {
    email_id: "resend_msg_test_abc123",
    from: "agent@test-realty-a.realplatform.com",
    to: ["invalid@example.com"],
    subject: "New Listings in Naples",
    bounce: {
      message: "550 5.1.1 The email account does not exist",
    },
    created_at: new Date().toISOString(),
  },
};

/**
 * Factory to create a mock Resend client for dependency injection.
 */
export function createMockResendClient() {
  const sentEmails: Array<{
    from: string;
    to: string[];
    subject: string;
    html: string;
  }> = [];

  return {
    emails: {
      send: async (params: {
        from: string;
        to: string | string[];
        subject: string;
        html: string;
      }) => {
        const to = Array.isArray(params.to) ? params.to : [params.to];
        sentEmails.push({ ...params, to });
        return { ...MOCK_RESEND_SEND_RESPONSE, to };
      },
    },
    getSentEmails: () => sentEmails,
    reset: () => {
      sentEmails.length = 0;
    },
  };
}
