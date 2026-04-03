# Phase 3: Billing & Subscriptions (Stripe)

**Priority:** P0
**Estimated effort:** 1 week
**Dependencies:** Phase 1 complete. Phase 2 helpful for usage tracking but not required.

## Objective

Platform accepts payments via Stripe, enforces tier-based access, tracks usage against limits, and provides full subscription lifecycle management (trial → paid → upgrade → downgrade → cancel).

## Tasks

### 3A: Stripe Integration
- [ ] Create Stripe Products and Prices (via API or Dashboard):
  - Solo: $49/mo monthly, $490/yr annual
  - Team: $99/mo base + $29/mo per seat
  - Brokerage: $249/mo base + $19/mo per seat
  - Custom domain add-on for Solo: $10/mo
  - Store Price IDs in `constants.ts`
- [ ] Stripe Checkout session creation:
  - Pass `organizationId` in metadata for webhook correlation
  - Handle success and cancel URLs
- [ ] Stripe webhook handler (`POST /stripe-webhook` in Convex):
  - Verify webhook signature
  - `checkout.session.completed`: set stripeCustomerId, subscriptionId, tier, status = "active"
  - `invoice.paid`: confirm active status
  - `invoice.payment_failed`: set status = "past_due", create system alert
  - `customer.subscription.updated`: sync tier changes (upgrade/downgrade)
  - `customer.subscription.deleted`: set status = "canceled"

### 3B: Usage Tracking
- [ ] Increment `usageLedger.emailsSent` on each email send
- [ ] Increment `usageLedger.smsSent` on each SMS send
- [ ] New ledger record at start of each billing period
- [ ] Warning notifications: 80% → system alert, 100% → alert + block sends
- [ ] Usage dashboard in settings: current period, SMS used/limit, email used/limit, progress bars
- [ ] Overage handling: block sends over limit, show upgrade CTA

### 3C: Subscription Management UI
- [ ] Plan selection during onboarding: tier comparison cards, monthly/annual toggle, feature checklist
- [ ] Upgrade/downgrade flow: Settings > Billing, "Change Plan", proration preview via Stripe
- [ ] Stripe Customer Portal: "Manage Payment Method", "View Invoices" buttons
- [ ] Cancellation flow: confirmation dialog + optional feedback survey, cancel at period end
- [ ] Grace period for failed payments: banner + link to update payment method, read-only after all retries fail
- [ ] Reactivation: new Stripe Checkout session from billing settings

### 3D: Feature Gating
- [ ] `isFeatureEnabled` check utility (server + client)
- [ ] Tier-gated features:
  - Solo: core CRM, subdomain website, portal, basic automation, tier limits
  - Team: + custom domain, team management, lead routing, shared pipelines, higher limits
  - Brokerage: + brokerage reporting, API access, white-label, highest limits
- [ ] Custom domain: included Team/Brokerage, $10/mo add-on Solo
- [ ] UI: gated features shown in nav but display upgrade modal on click (never hidden, never broken)
- [ ] Trial: 14 days free with full Team-tier access, 3-day reminder email before expiry, auto-convert if payment method on file

## Acceptance Criteria
- [ ] Stripe Checkout creates subscription, org updated via webhook
- [ ] All webhook events correctly update organization record
- [ ] Usage ledger increments on email/SMS sends
- [ ] Warning at 80%, sends blocked at 100% of tier limit
- [ ] Usage dashboard shows accurate counts and progress bars
- [ ] Upgrade/downgrade with proration works
- [ ] Cancellation sets cancel-at-period-end, shows "active until {date}"
- [ ] Failed payment shows banner, read-only after retries exhausted
- [ ] Feature gating shows upgrade modal for restricted features
- [ ] 14-day trial activates with Team access, converts to paid correctly
