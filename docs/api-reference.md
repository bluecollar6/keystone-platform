# API Reference — RealPlatform

## Overview

RealPlatform uses [Convex](https://convex.dev) as its backend. All data access and mutations go through Convex functions. This document lists all available functions organized by module.

> **Note:** REST API access for Brokerage tier is planned. The current interface is Convex's real-time client SDK used by the Next.js frontend.

---

## Authentication (`convex/auth.ts`)

All functions require authentication via Clerk. Every query and mutation calls `getAuthenticatedOrg()` to validate the user's identity and scope data to their organization.

```typescript
getAuthenticatedOrg(ctx) → { identity, org }
```

---

## Contacts (`convex/contacts.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `contacts.list` | query | List contacts with optional search, tag, and source filters |
| `contacts.getById` | query | Get a single contact by ID |
| `contacts.create` | mutation | Create a new contact |
| `contacts.update` | mutation | Update contact fields |
| `contacts.remove` | mutation | Soft-delete a contact |

### Contact Import (`convex/contactImport.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `contactImport.importCsv` | mutation | Import contacts from parsed CSV data |
| `contactImport.getImportStatus` | query | Check status of an import job |

### Contact Activity (`convex/contactActivity.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `contactActivity.list` | query | List activity events for a contact |
| `contactActivity.log` | mutation | Log an activity event |

---

## Organizations (`convex/organizations.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `organizations.getCurrent` | query | Get the current user's organization |
| `organizations.update` | mutation | Update organization settings |

---

## Users (`convex/users.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `users.getCurrent` | query | Get the current user profile |
| `users.list` | query | List users in the organization |
| `users.update` | mutation | Update user profile |

---

## Communications (`convex/communications.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `communications.send` | mutation | Send an email to a contact |
| `communications.getLog` | query | Get communication log for a contact |

### Communication Actions (`convex/communicationActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `communicationActions.processDeliveryWebhook` | mutation | Handle Resend delivery status webhook |
| `communicationActions.processOpenWebhook` | mutation | Handle email open tracking |

### Communication Log (`convex/communicationLog.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `communicationLog.list` | query | List all communications for a contact |

---

## SMS (`convex/sms.ts`, `convex/smsActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `sms.send` | mutation | Send an SMS to a contact |
| `sms.getConversation` | query | Get SMS conversation thread |
| `smsActions.handleInbound` | mutation | Process inbound SMS webhook from Twilio |
| `smsActions.handleStatus` | mutation | Process delivery status webhook |

---

## Templates (`convex/templates.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `templates.list` | query | List email/SMS templates |
| `templates.getById` | query | Get a single template |
| `templates.create` | mutation | Create a new template |
| `templates.update` | mutation | Update a template |
| `templates.remove` | mutation | Delete a template |

---

## Campaigns (`convex/campaigns.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `campaigns.list` | query | List drip campaigns |
| `campaigns.getById` | query | Get campaign with steps |
| `campaigns.create` | mutation | Create a new campaign |
| `campaigns.update` | mutation | Update campaign settings |
| `campaigns.activate` | mutation | Activate a campaign |
| `campaigns.pause` | mutation | Pause a campaign |

### Enrollments (`convex/enrollments.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `enrollments.enroll` | mutation | Enroll a contact in a campaign |
| `enrollments.unenroll` | mutation | Remove a contact from a campaign |
| `enrollments.list` | query | List enrollments for a campaign |

### Drip Processor (`convex/dripProcessor.ts`, `convex/dripProcessorActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `dripProcessor.processNext` | mutation | Process next pending drip step (cron-driven) |
| `dripProcessorActions.executeSend` | action | Execute email/SMS send for a drip step |

---

## Newsletters (`convex/newsletters.ts`, `convex/newsletterActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `newsletters.list` | query | List newsletters |
| `newsletters.create` | mutation | Create a newsletter |
| `newsletters.send` | mutation | Queue newsletter for sending |
| `newsletterActions.processSend` | action | Send newsletter batch via Resend |

---

## Stripe / Billing (`convex/stripe.ts`, `convex/stripeActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `stripe.getSubscription` | query | Get current subscription status |
| `stripe.createCheckoutSession` | mutation | Create Stripe Checkout session |
| `stripe.createPortalSession` | mutation | Create Stripe Customer Portal session |
| `stripeActions.handleWebhook` | action | Process Stripe webhook events |

### Usage (`convex/usage.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `usage.getCurrent` | query | Get current month's usage (SMS, emails) |
| `usage.increment` | mutation | Increment usage counter |
| `usage.checkLimit` | query | Check if usage is within plan limits |

---

## Listings (`convex/listings.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `listings.list` | query | List org's MLS listings with filters |
| `listings.getById` | query | Get a single listing |
| `listings.sync` | mutation | Trigger MLS sync |
| `listings.search` | query | Search listings (for portal) |

### Mock Listings (`convex/mockListings.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `mockListings.seed` | mutation | Seed mock listing data for development |

---

## Saved Searches (`convex/searches.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `searches.list` | query | List saved searches for a portal client |
| `searches.create` | mutation | Create a saved search |
| `searches.remove` | mutation | Delete a saved search |

---

## Favorites (`convex/favorites.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `favorites.list` | query | List favorited listings for a client |
| `favorites.toggle` | mutation | Add or remove a favorite |

---

## Showings (`convex/showings.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `showings.list` | query | List showing requests |
| `showings.request` | mutation | Request a showing (client-facing) |
| `showings.respond` | mutation | Agent accepts/declines showing |

---

## Transactions (`convex/transactions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `transactions.listPage` | query | One page of the workspace's deals |
| `transactions.forContact` | query | One person's deals, newest first, with their documents |
| `transactions.clientFromAddress` | query | The person a new deal is started for, from the page's address |
| `transactions.get` | query | Get transaction details |
| `transactions.create` | mutation | Create a new transaction |
| `transactions.update` | mutation | Update transaction fields |
| `transactions.updateStatus` | mutation | Move transaction to next stage |

### Documents (`convex/documents.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `documents.listByTransaction` | query | A deal's documents, newest first |
| `documents.create` | mutation | Add a link to a document kept somewhere else |
| `documents.generateUploadUrl` | mutation | Where the browser sends a file |
| `documents.addFile` | mutation | Keep an uploaded file on a deal, or delete it and say why not |
| `documents.update` | mutation | Change a document's name, kind or signing link |
| `documents.remove` | mutation | Delete a document, with its uploaded file |

### Tasks (`convex/tasksCrud.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `tasksCrud.list` | query | List tasks for a transaction |
| `tasksCrud.create` | mutation | Create a task |
| `tasksCrud.update` | mutation | Update a task |
| `tasksCrud.toggle` | mutation | Toggle task completion |

---

## QR Codes (`convex/qrcodes.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `qrcodes.list` | query | List QR codes for the org |
| `qrcodes.create` | mutation | Generate a new QR code |
| `qrcodes.recordScan` | mutation | Record a QR code scan (public) |
| `qrcodes.getStats` | query | Get scan statistics |

---

## Open House (`convex/openHouse.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `openHouse.list` | query | List open house events |
| `openHouse.create` | mutation | Create an open house event |
| `openHouse.register` | mutation | Register a visitor (public) |
| `openHouse.getRegistrations` | query | List registrations for an event |

---

## Alerts (`convex/alerts.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `alerts.list` | query | List alerts for the agent |
| `alerts.dismiss` | mutation | Dismiss an alert |
| `alerts.getUnreadCount` | query | Get count of unread alerts |

### Alert Engine (`convex/alertEngine.ts`, `convex/alertEngineActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `alertEngine.evaluate` | mutation | Evaluate alert rules (cron-driven) |
| `alertEngineActions.sendAlert` | action | Send alert notification |

---

## Scoring (`convex/scoring.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `scoring.recalculate` | mutation | Recalculate behavioral score for a contact |
| `scoring.bulkRecalculate` | mutation | Batch recalculate scores (cron-driven) |

---

## Website & Domain (`convex/websiteSettings.ts`, `convex/domains.ts`, `convex/subdomains.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `websiteSettings.get` | query | Get website settings for org |
| `websiteSettings.update` | mutation | Update website content/settings |
| `domains.setup` | mutation | Initiate custom domain setup |
| `domains.verify` | mutation | Verify DNS configuration |
| `subdomains.check` | query | Check subdomain availability |
| `subdomains.claim` | mutation | Claim a subdomain |

---

## Blog (`convex/blog.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `blog.list` | query | The workspace's posts, newest first, up to 20 a page, without their text |
| `blog.get` | query | One post with its text, for the editor (admin) |
| `blog.listPublished` | query | Public: the published posts among a workspace's newest 50 |
| `blog.getBySlug` | query | Public: one published post by its address |
| `blog.create` | mutation | Start a post, as a draft or published (admin; 20 a day) |
| `blog.update` | mutation | Save a post's title, text and address; the address is fixed once published (admin) |
| `blog.publish` | mutation | Put a post on the website (admin) |
| `blog.unpublish` | mutation | Take a post off the website and keep it as a draft (admin) |
| `blog.remove` | mutation | Delete a draft for good (admin) |

---

## Portal Data (`convex/portalData.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `portalData.getOrgByDomain` | query | Resolve org from custom domain or subdomain |
| `portalData.getPublicProfile` | query | Get public agent profile for website |

---

## Tags (`convex/tags.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `tags.list` | query | List all tags for the org |
| `tags.create` | mutation | Create a new tag |
| `tags.update` | mutation | Update tag name/color |
| `tags.remove` | mutation | Delete a tag |

---

## Feature Flags (`convex/featureFlags.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `featureFlags.isEnabled` | query | Check if a feature flag is enabled |

---

## Admin (`convex/adminApi.ts`)

All three only read, and need the platform administrator mark (deployment guide, "The platform administrator mark").

| Function | Type | Description |
|----------|------|-------------|
| `adminApi.platformStats` | query | How many workspaces there are and where each stands |
| `adminApi.orgList` | query | The workspaces, newest first, with a search and filters |
| `adminApi.orgDetail` | query | One workspace: its people, counts and plan |

---

## Verification (`convex/verification.ts`, `convex/verificationActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `verification.verifyEmail` | mutation | Verify an email address via ZeroBounce |
| `verification.verifyPhone` | mutation | Verify a phone number via Numverify |

---

## Social (`convex/social.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `social.planned` | query | Posts to put on social pages by hand, and the newest marked as posted |
| `social.plan`, `social.change`, `social.remove` | mutation | Plan a post, change or delete one not posted yet |
| `social.markPosted`, `social.undoPosted` | mutation | "I posted it", and taking that back |
| `social.exists` | query | Whether a planned post is still there |
| `social.listAccounts` | query | Connected social accounts: platform, name and whether connected |
| `social.connectAccount` | mutation | Refuses until there is a real sign-in with Facebook, Instagram or LinkedIn |
| `social.disconnectAccount` | mutation | Disconnect an account and forget its tokens |

---

## Email Sync (`convex/emailSync.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `emailSync.listAccounts` | query | The signed-in person's own connected mailboxes |
| `emailSync.connectAccount` | mutation | Refuses until there is a real sign-in with Google or Microsoft |
| `emailSync.disconnectAccount` | mutation | Disconnect a mailbox and forget its tokens |
| `emailSync.toggleSync`, `emailSync.updateSyncMode` | mutation | Settings of a connected mailbox; nothing syncs yet |

---

## Property Records (`convex/propertyRecords.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `propertyRecords.lookup` | query | Look up property tax/assessment records |

---

## Audiences (`convex/audiences.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `audiences.list` | query | List saved audiences |
| `audiences.create` | mutation | Create a contact audience with filter criteria |

---

## Cron Jobs (`convex/crons.ts`)

| Schedule | Function | Description |
|----------|----------|-------------|
| Every 5 min | `dripProcessor.processNext` | Process pending drip campaign steps |
| Every 15 min | `alertEngine.evaluate` | Evaluate alert rules and send notifications |
| Every hour | `scoring.bulkRecalculate` | Recalculate behavioral scores |
| Daily 2am | `usage.resetMonthly` | Reset monthly usage counters (on billing date) |

---

## HTTP Endpoints (`convex/http.ts`)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/stripe-webhook` | Stripe event webhook |
| POST | `/clerk-webhook` | Clerk user/org sync webhook |
| POST | `/resend-webhook` | Resend delivery status webhook |
| POST | `/twilio-webhook` | Twilio SMS inbound/status webhook |
| GET | `/qr/:id` | QR code scan redirect |
| GET | `/deal-file?id=` | A file uploaded to a deal, for a signed-in person of its workspace (bearer token); opened through `/dashboard/transactions/files/:id` |
