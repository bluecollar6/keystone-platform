/**
 * Mock Stripe webhook payloads.
 */

export const MOCK_STRIPE_CHECKOUT_SESSION_COMPLETED = {
  id: "evt_test_checkout_001",
  type: "checkout.session.completed",
  data: {
    object: {
      id: "cs_test_abc123",
      object: "checkout.session",
      customer: "cus_test_001",
      subscription: "sub_test_001",
      mode: "subscription",
      payment_status: "paid",
      status: "complete",
      metadata: {
        clerkOrgId: "org_test_a",
        tier: "solo",
      },
      customer_email: "owner@test-realty-a.com",
    },
  },
  created: Math.floor(Date.now() / 1000),
  livemode: false,
};

export const MOCK_STRIPE_INVOICE_PAID = {
  id: "evt_test_invoice_001",
  type: "invoice.paid",
  data: {
    object: {
      id: "in_test_001",
      object: "invoice",
      customer: "cus_test_001",
      subscription: "sub_test_001",
      status: "paid",
      amount_paid: 4900,
      currency: "usd",
      period_start: Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60,
      period_end: Math.floor(Date.now() / 1000),
      lines: {
        data: [
          {
            description: "Solo Agent (Monthly)",
            amount: 4900,
            price: { id: "price_solo_monthly" },
          },
        ],
      },
    },
  },
  created: Math.floor(Date.now() / 1000),
  livemode: false,
};

export const MOCK_STRIPE_PAYMENT_FAILED = {
  id: "evt_test_payment_failed_001",
  type: "invoice.payment_failed",
  data: {
    object: {
      id: "in_test_002",
      object: "invoice",
      customer: "cus_test_001",
      subscription: "sub_test_001",
      status: "open",
      attempt_count: 1,
      next_payment_attempt: Math.floor(Date.now() / 1000) + 3 * 24 * 60 * 60,
      last_finalization_error: {
        code: "card_declined",
        message: "Your card was declined.",
      },
    },
  },
  created: Math.floor(Date.now() / 1000),
  livemode: false,
};

export const MOCK_STRIPE_SUBSCRIPTION_DELETED = {
  id: "evt_test_sub_deleted_001",
  type: "customer.subscription.deleted",
  data: {
    object: {
      id: "sub_test_001",
      object: "subscription",
      customer: "cus_test_001",
      status: "canceled",
      canceled_at: Math.floor(Date.now() / 1000),
      ended_at: Math.floor(Date.now() / 1000),
      metadata: {
        clerkOrgId: "org_test_a",
      },
    },
  },
  created: Math.floor(Date.now() / 1000),
  livemode: false,
};
