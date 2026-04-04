# Testing Plan — RealPlatform

## Overview

This document outlines the end-to-end testing strategy for the RealPlatform real estate SaaS platform. It covers critical user journeys, multi-tenant isolation, performance benchmarks, and security checks across all phases.

---

## Critical E2E User Journeys

### 1. Signup → Onboarding → First Contact
- [ ] Create account via Clerk
- [ ] Redirect to onboarding wizard
- [ ] Complete all 9 steps (or skip optional ones)
- [ ] Arrive at dashboard
- [ ] Create first contact manually
- [ ] Verify contact appears in list

### 2. Email Compose → Send → Delivery → Open Tracking
- [ ] Open email compose modal from contact page
- [ ] Select or create email template
- [ ] Send email via Resend
- [ ] Verify delivery status webhook updates communication log
- [ ] Verify open tracking pixel fires and updates record
- [ ] Verify click tracking on links

### 3. SMS Send → Delivery → Inbound Reply
- [ ] Send SMS from contact page via Twilio
- [ ] Verify delivery status callback
- [ ] Simulate inbound SMS webhook
- [ ] Verify inbound message appears in communication timeline
- [ ] Verify contact `lastContactedAt` updates

### 4. Property Search → Save Search → Receive Alert
- [ ] Client registers on portal
- [ ] Perform property search with filters
- [ ] Save search criteria
- [ ] Trigger MLS sync with new matching listing
- [ ] Verify alert email sent to client
- [ ] Verify alert appears in client portal

### 5. Favorite → Request Showing → Agent Notification
- [ ] Client favorites a property
- [ ] Client requests showing
- [ ] Agent receives notification (email + in-app alert)
- [ ] Agent responds to showing request
- [ ] Verify showing status updates in portal

### 6. Transaction → Checklist → Deadline → Calendar Event
- [ ] Create new transaction from contact
- [ ] Apply checklist template
- [ ] Set deadline on checklist item
- [ ] Verify reminder triggers before deadline
- [ ] Create calendar event (Google or Outlook)
- [ ] Mark transaction as closed
- [ ] Verify commission tracking

### 7. Billing: Trial → Paid → Upgrade → Cancel
- [ ] New org starts in trial state
- [ ] Trial expires → prompt for payment
- [ ] Complete Stripe Checkout
- [ ] Verify subscription active in org record
- [ ] Upgrade from Solo to Team
- [ ] Verify prorated billing
- [ ] Cancel subscription
- [ ] Verify access continues through billing period
- [ ] Verify account paused after period ends

### 8. Custom Domain: Setup → Verify → SSL → Loads
- [ ] Enter custom domain in settings
- [ ] Generate DNS records via Cloudflare for SaaS
- [ ] Simulate DNS verification
- [ ] Verify SSL provisioning
- [ ] Verify agent website loads on custom domain
- [ ] Verify client portal loads on custom domain

### 9. QR Code: Generate → Scan → Activity → Alert
- [ ] Generate QR code for a listing
- [ ] Simulate QR code scan (hit redirect URL)
- [ ] Verify scan recorded in activity log
- [ ] Verify rate limiting (30/min per IP)
- [ ] Verify agent alert triggered for high activity

### 10. Open House: Registration → Contact → Tag → Welcome Email
- [ ] Create open house event for listing
- [ ] Submit registration form (public endpoint)
- [ ] Verify new contact created with "Open House" source
- [ ] Verify tag applied automatically
- [ ] Verify welcome/follow-up email sent
- [ ] Verify rate limiting (5/min per IP)

---

## Multi-Tenant Isolation Tests

### Setup
Create two test organizations (Org A and Org B), each with contacts, listings, transactions, and communications.

### Verification Matrix
| Resource | Test |
|----------|------|
| Contacts | Org A query returns 0 Org B contacts |
| Listings | Org A cannot view Org B listings by ID |
| Transactions | Org A cannot access Org B transactions |
| Communications | Org A comm log excludes Org B messages |
| Templates | Org A templates not visible to Org B |
| Campaigns | Org A drip campaigns isolated from Org B |
| QR Codes | Org A QR codes not manageable by Org B |
| Alerts | Org A alerts do not leak to Org B |
| Usage | Org A usage counters independent of Org B |
| Files | Org A file uploads not accessible by Org B |

### Method
- Every Convex query/mutation must call `getAuthenticatedOrg()` and scope by `organizationId`
- Attempt direct ID access across orgs and verify rejection
- Test with Clerk org switching to confirm context isolation

---

## Performance Benchmarks

| Scenario | Target | Method |
|----------|--------|--------|
| MLS sync (10,000 listings) | < 5 minutes | Batch insert, measure total time |
| Bulk email (5,000 recipients) | < 10 minutes | Queue via Resend batch API |
| Concurrent portal searches (100) | < 500ms p95 | Load test with k6 or similar |
| Dashboard page load | < 2s | Lighthouse / WebPageTest |
| Contact list (10,000 contacts) | < 1s query | Convex query with pagination |
| Property search with map | < 1s | Including Mapbox tile load |
| PDF flyer generation | < 5s | @react-pdf/renderer server-side |

---

## Security Checklist

### Authentication & Authorization
- [ ] All dashboard routes require Clerk authentication
- [ ] All Convex functions validate org membership
- [ ] Platform admin routes restricted to admin role
- [ ] Portal routes validate client session

### Webhook Security
- [ ] Stripe webhooks verify signature via `stripe.webhooks.constructEvent`
- [ ] Clerk webhooks verify Svix signature
- [ ] Resend webhooks verify signature header
- [ ] Twilio webhooks verify request signature

### Rate Limiting
- [ ] QR scan endpoint: 30/min per IP
- [ ] Open house registration: 5/min per IP
- [ ] Contact form: 3/min per IP
- [ ] Portal search: 60/min per IP
- [ ] Client registration: 3/min per IP

### Input Validation & XSS
- [ ] All form inputs sanitized server-side
- [ ] Rich text (TipTap) output sanitized before rendering
- [ ] Email template rendering escapes user content
- [ ] No raw `dangerouslySetInnerHTML` without sanitization

### Data Protection
- [ ] No secrets in client-side code
- [ ] Environment variables not exposed via API
- [ ] Honeypot fields on all public forms
- [ ] File uploads validated for type and size

---

## Mobile & Browser Compatibility

### Responsive Design
- [ ] All dashboard pages render correctly on 375px+ width
- [ ] All marketing pages render correctly on 320px+ width
- [ ] Portal search and map usable on mobile
- [ ] Forms usable on mobile with proper input types

### Browser Testing
- [ ] Chrome (latest 2 versions)
- [ ] Safari (latest 2 versions)
- [ ] Firefox (latest 2 versions)
- [ ] Edge (latest 2 versions)
- [ ] iOS Safari (latest)
- [ ] Android Chrome (latest)

### Accessibility
- [ ] Keyboard navigation for all interactive elements
- [ ] Screen reader labels on form inputs and buttons
- [ ] WCAG AA contrast ratios on all text
- [ ] Focus indicators visible on all focusable elements
- [ ] Alt text on all meaningful images

---

## Data Backup & Recovery

### Backup Strategy
- **Critical data** (contacts, transactions, communications): Convex automatic replication + daily export
- **Configuration data** (org settings, templates, campaigns): included in daily export
- **MLS cache**: rebuildable from source, no backup needed
- **File uploads**: Convex file storage with redundancy (upgrade to Backblaze B2 for production)

### Recovery Targets
- **RTO** (Recovery Time Objective): 4 hours
- **RPO** (Recovery Point Objective): 24 hours (daily export)
- **Method**: Convex provides point-in-time recovery; supplement with daily `npx convex export`

### Disaster Recovery Procedure
1. Identify failure scope (single org vs. platform-wide)
2. For Convex issues: contact Convex support, use automatic recovery
3. For data corruption: restore from most recent export
4. For Vercel issues: redeploy from Git, Convex data unaffected
5. Notify affected users within 1 hour of identified outage
