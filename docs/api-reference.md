# API Reference — RealPlatform

## Overview

RealPlatform uses [Convex](https://convex.dev) as its backend. All data access and mutations go through Convex functions. This document lists the main functions by module, not every one; the code is the full list. A type that starts with `internal` can only be called by the server, never from a browser.

> **Note:** REST API access for Brokerage tier is planned. The current interface is Convex's real-time client SDK used by the Next.js frontend.

---

## Authentication (`convex/auth.ts`)

Functions need a signed-in person (Clerk) unless they are marked public below. Queries call `getAuthenticatedOrg()` to check who is asking and to keep to their organization; mutations call `getWritableOrg()`, which also checks their role.

```typescript
getAuthenticatedOrg(ctx) → { identity, org }
getWritableOrg(ctx, minimum = "agent") → { identity, org, … }
```

---

## Contacts (`convex/contacts.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `contacts.listPage` | query | One page of the contact list, in the chosen order, with search and filters |
| `contacts.list` | query | Up to 500 contacts by name, for pickers and setup steps |
| `contacts.get` | query | Get a single contact by ID |
| `contacts.create` | mutation | Create a new contact |
| `contacts.update` | mutation | Update contact fields |
| `contacts.remove` | mutation | Soft-delete a contact |

### Contact Import (`convex/contactImport.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `contactImport.importBatch` | mutation | Import one batch of contacts, with duplicate detection |

### Contact Activity (`convex/contactActivity.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `contactActivity.listByContact` | query | What a contact did on the website and at QR codes, newest first, as sentences |
| `contactActivity.logPortalActivity` | mutation | Log what a signed-in website visitor did |
| `contactActivity.logActivity` | internalMutation | Log an activity event from the server |

---

## Organizations (`convex/organizations.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `organizations.getCurrent` | query | Get the current user's organization |
| `organizations.bootstrapFromIdentity` | mutation | Make the workspace and its owner on first sign-in, without waiting for Clerk's webhook |
| `organizations.saveOnboardingProfile`, `organizations.saveBranding`, `organizations.saveWebsiteContent` | mutation | Save the setup steps |
| `organizations.saveSubdomain` | mutation | Check and save the chosen subdomain; refused when it is taken |

---

## Users (`convex/users.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `users.getCurrent` | query | Get the current user profile |
| `users.list` | query | List users in the organization |
| `users.setAccess` | mutation | Let someone edit, or only look |

---

## Communications (`convex/communications.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `communications.composeDetails` | query | What the email window shows before anything is written: who it is from, where replies go, whether sending is set up |
| `communications.createRecord` | internalMutation | Keep a sent message on the contact's record |
| `communications.updateStatus` | internalMutation | Apply a delivery status from Resend's webhook, once per event |

### Communication Actions (`convex/communicationActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `communicationActions.sendEmail` | action | Send one email to one contact and keep it on their record, or say why not |

### Communication Log (`convex/communicationLog.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `communicationLog.timeline` | query | A contact's calls, notes, emails and texts, newest first, with a search |
| `communicationLog.message` | query | One message in full |
| `communicationLog.logCall`, `communicationLog.undoCall` | mutation | Log a phone call, and take that back |
| `communicationLog.addNote` | mutation | Add a note to a contact |

---

## SMS (`convex/sms.ts`, `convex/smsActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `smsActions.sendSMS` | action | Send a text to a contact: the one way a text leaves |
| `sms.reserveText` | internalMutation | The last check before a text goes: agreement, STOP, 8 am to 8 pm where they are, three to a number in 24 hours |
| `sms.textRefused`, `sms.textStopped` | internalMutation | A text that did not go, and one refused because the number asked to stop texts |
| `sms.handleInboundSMS` | internalMutation | Apply an incoming text from Twilio's webhook: a STOP, or a reply to file |

---

## Templates (`convex/templates.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `templates.list` | query | List email/SMS templates |
| `templates.get` | query | Get a single template |
| `templates.create` | mutation | Create a new template |
| `templates.update` | mutation | Update a template |
| `templates.remove` | mutation | Delete a template |

---

## Campaigns (`convex/campaigns.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `campaigns.list` | query | List drip campaigns |
| `campaigns.get` | query | Get campaign with steps |
| `campaigns.create` | mutation | Create a new campaign |
| `campaigns.update` | mutation | Update campaign settings |
| `campaigns.toggleActive` | mutation | Turn a campaign on or off |
| `campaigns.remove` | mutation | Delete a campaign, with its records |

### Enrollments (`convex/enrollments.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `enrollments.enroll` | mutation | Enroll a contact in a campaign |
| `enrollments.enrollMany` | mutation | Enroll several contacts at once; whoever cannot get the emails is listed back with why |
| `enrollments.pause`, `enrollments.resume` | mutation | Pause one person in a campaign, and carry on |
| `enrollments.cancel` | mutation | Take a person out of a campaign |
| `enrollments.people` | query | A campaign's people, with where each stands |
| `enrollments.listByContact` | query | The campaigns one contact is in |

### Drip Processor (`convex/dripProcessor.ts`, `convex/dripProcessorActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `dripProcessorActions.processDueEnrollments` | internalAction | The daily run: send each person's next campaign email that is due |
| `dripProcessorActions.retryDripSend` | internalAction | One more try of an email the service never answered for |

---

## Newsletters (`convex/newsletters.ts`, `convex/newsletterActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `newsletters.list` | query | List newsletters |
| `newsletters.create` | mutation | Create a newsletter |
| `newsletters.schedule`, `newsletters.unschedule` | mutation | Send a newsletter now or at a time, and take a scheduled one back |
| `newsletters.stop`, `newsletters.carryOn` | mutation | Stop one that is sending, and carry on one that stopped part-way |
| `newsletters.startDue` | internalMutation | Start scheduled newsletters that are due |
| `newsletterActions.sendNewsletter` | internalAction | Send a newsletter through Resend, one email per person |

---

## Stripe / Billing (`convex/stripe.ts`, `convex/stripeActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `stripeActions.createCheckoutSession` | action | Create Stripe Checkout session |
| `stripeActions.createPortalSession` | action | Create Stripe Customer Portal session |
| `stripe.handleCheckoutCompleted`, `stripe.handleInvoicePaid`, `stripe.handlePaymentFailed`, `stripe.handleSubscriptionUpdated`, `stripe.handleSubscriptionDeleted` | internalMutation | Apply one Stripe webhook event |

### Usage (`convex/usage.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `usage.getSent` | query | What the workspace has sent since the first of the month |
| `usage.getCurrent` | query | Get current billing period's usage (SMS, emails) |
| `usage.checkLimit` | query | Check if usage is within plan limits; nothing is stopped at a limit yet |

---

## Listings (`convex/listings.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `listings.list` | query | List org's MLS listings with filters |
| `listings.get` | query | Get a single listing |
| `listings.portalGet` | query | Public: one listing for the website's listing page |
| `listings.portalSearch`, `listings.getSimilar` | internalQuery | The website's search and similar homes, behind `/public/search` and `/public/similar` |
| `listings.upsertListing` | internalMutation | Save one listing from a sync |
| `listings.seedMockListings` | internalMutation | Put made-up listings (`convex/mockListings.ts`) in a workspace |

---

## Saved Searches (`convex/searches.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `searches.listByClient` | query | The signed-in portal client's saved searches |
| `searches.listByOrg`, `searches.listByContact` | query | The workspace's saved searches, and one contact's |
| `searches.create` | mutation | Create a saved search |
| `searches.update` | mutation | Update a saved search |
| `searches.remove` | mutation | Delete a saved search |

---

## Favorites (`convex/favorites.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `favorites.listByClient` | query | The signed-in portal client's favorites |
| `favorites.listByContact` | query | One contact's favorites, for the agent |
| `favorites.isFavorited` | query | Whether the signed-in portal client has a listing as a favorite |
| `favorites.toggle` | mutation | Add or remove a favorite |

---

## Showings (`convex/showings.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `showings.listByOrg`, `showings.listByContact` | query | The workspace's showing requests, and one contact's |
| `showings.listByClient` | query | The signed-in portal client's own requests |
| `showings.request` | mutation | Request a showing (client-facing) |
| `showings.updateStatus` | mutation | Agent confirms, cancels or completes a showing |

---

## Transactions (`convex/transactions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `transactions.listPage` | query | One page of the workspace's deals |
| `transactions.openItemDates` | query | One page of the dated checklist items not ticked yet on open deals, between two days |
| `transactions.openClosings` | query | The closing dates of open deals between two days, up to 100 active and 100 pending |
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
| `tasksCrud.board` | query | The Tasks screen: the workspace's tasks, and whether some were left out |
| `tasksCrud.list` | query | One contact's or one deal's tasks, or the workspace's, with filters |
| `tasksCrud.get` | query | Get a single task |
| `tasksCrud.create` | mutation | Create a task |
| `tasksCrud.update` | mutation | Update a task, its status too |
| `tasksCrud.remove` | mutation | Delete a task |

---

## QR Codes (`convex/qrcodes.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `qrcodes.list` | query | List QR codes for the org |
| `qrcodes.create` | mutation | Generate a new QR code |
| `qrcodes.get` | query | Get a single QR code |
| `qrcodes.remove` | mutation | Delete a QR code |
| `qrcodes.getByCode` | internalMutation | Find a scanned code and count the scan, behind `/qr/:id` |

---

## Open House (`convex/openHouseSignIn.ts`, `convex/openHouseVisits.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `openHouseSignIn.makeCode`, `openHouseSignIn.codeFor` | mutation, query | Make the sign-in code of one open house, and read it |
| `openHouseSignIn.page` | query | Public: what the sign-in page shows |
| `openHouseSignIn.signIn` | internalAction | Sign a visitor in, behind `/public/open-house` |
| `openHouseVisits.list`, `openHouseVisits.forContact` | query | An open house's visitors, and the open houses one contact came to |
| `openHouseVisits.addFromPaper` | mutation | Add visitors from a paper sign-in sheet |

---

## Alerts (`convex/alerts.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `alerts.list` | query | List alerts for the agent |
| `alerts.unreadCount` | query | How many alerts are unread, up to 99 |
| `alerts.markAsRead`, `alerts.markAllAsRead` | mutation | Mark one alert, or up to 500, as read |
| `alerts.dismiss` | mutation | Dismiss (delete) an alert |

### Alert Engine (`convex/alertEngine.ts`, `convex/alertEngineActions.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `alertEngine.createAlert` | internalMutation | Create an alert for a workspace |
| `alertEngineActions.processNewListingAlerts` | internalAction | The daily check of saved searches against new listings |
| `alertEngineActions.sendWeeklyDigest` | internalAction | The Friday summary of each workspace's week, as an alert |

---

## Scoring (`convex/scoring.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `scoring.recentFor` | query | What one contact did in the last 30 days, in words |
| `scoring.recalculateScore` | internalMutation | Count one contact's activity again |
| `scoring.processRecentActivity` | internalMutation | Count again everyone who did something lately |
| `scoring.recountEveryone` | internalMutation | Take what is more than 30 days old off everyone's count |

---

## Website & Domain (`convex/websiteSettings.ts`, `convex/domains.ts`, `convex/domainActions.ts`, `convex/subdomains.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `websiteSettings.get` | query | Get website settings for org |
| `websiteSettings.updateBranding`, `websiteSettings.updateHomepage`, `websiteSettings.updateMailingAddress`, `websiteSettings.toggleBlog` | mutation | Save one part of the settings |
| `websiteSettings.preview` | query | The website as visitors would see it, and what can be chosen for it |
| `websiteSettings.saveWords`, `websiteSettings.showHome`, `websiteSettings.confirmPhotos`, `websiteSettings.confirmBrokerage` | mutation | The choices made on the Website page |
| `domains.getDomainSettings` | query | The workspace's own web address, how far connecting it has got, and the DNS records to add (the records for the owner and admins) |
| `domains.removeCustomDomain` | mutation | Remove the web address (admin) |
| `domainActions.configureWebsite`, `domainActions.verifyWebsite` | action | Connect a web address, and check it |
| `domainActions.configureEmail`, `domainActions.verifyEmail` | action | Set up email from that address, and check its records |
| `subdomains.getBySubdomain`, `subdomains.getByCustomDomain` | query | Public: the workspace at a web address, by id and name |

---

## Blog (`convex/blog.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `blog.list` | query | The workspace's posts, newest first, up to 20 a page, without their text |
| `blog.get` | query | One post with its text, for the editor (admin) |
| `blog.listPublished` | query | Public: a workspace's published posts, the last to go up first, at most 50 |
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
| `portalData.getWebsiteSettings` | query | Public: what the website's home and about pages show |
| `portalData.submitContactForm` | internalAction | Make a contact from the website's contact form, behind `/public/contact` |

---

## Tags (`convex/tags.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `tags.list` | query | List all tags for the org, with how many contacts have each |
| `tags.rename` | mutation | Rename a tag on every contact, and in the newsletters and campaigns that use it |
| `tags.remove` | mutation | Delete a tag everywhere, or put another in its place |

A tag is made by putting it on a contact (`contacts.updateTags`).

---

## Feature Flags (`convex/featureFlags.ts`)

No functions to call. Other server code can import the helper `isFeatureEnabled(ctx, orgId, featureName)`. The switches that show or hide whole screens are in `src/lib/feature-readiness.ts`.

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
| `verification.getForContact` | query | A contact's email and phone check results |
| `verification.requestVerification` | mutation | Start a check of one contact's email or phone |
| `verificationActions.verifyEmail` | action | Check an email address with ZeroBounce; a made-up answer while there is no key |
| `verificationActions.verifyPhone` | action | Check a phone number with Numverify; a made-up answer while there is no key |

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
| `propertyRecords.list`, `propertyRecords.get` | query | The workspace's saved property tax and assessment records, and one of them |
| `propertyRecords.storeRecord`, `propertyRecords.storeBulkRecords` | mutation | Save one record, or several |
| `propertyRecords.remove` | mutation | Delete a record |

---

## Audiences (`convex/audiences.ts`)

| Function | Type | Description |
|----------|------|-------------|
| `audiences.list` | query | List saved audiences |
| `audiences.create` | mutation | Create a contact audience with filter criteria |

---

## Cron Jobs (`convex/crons.ts`)

All times are UTC.

| Schedule | Function | Description |
|----------|----------|-------------|
| Every 5 min | `newsletters.startDue` | Start scheduled newsletters that are due, and go on with any that stalled |
| Every 10 min | `scoring.processRecentActivity` | Count again what people who did something lately have done |
| Every 10 min | `sms.resumeStuckTextScans` | Resume matching a STOP or a reply that stalled |
| Every 10 min | `tags.resumeStalledTagChanges` | Resume a tag rename or removal that stalled |
| Every 24 hours | `sms.pruneFailedTextScans` | Delete failed text matches older than 30 days |
| Daily 00:00 | `trialManager.checkExpiredTrials` | Move ended trials on, once billing is set up |
| Daily 03:30 | `webhookReceipts.prune` | Delete old webhook receipts |
| Daily 07:15 | `scoring.recountEveryone` | Take activity more than 30 days old off everyone's count |
| Daily 13:00 | `alertEngineActions.processNewListingAlerts` | Check saved searches against new listings |
| Daily 14:00 | `dripProcessorActions.processDueEnrollments` | Send the campaign emails that are due |
| Mondays 08:00 | `weeklyReportActions.sendWeeklyReports` | Email each workspace its weekly report |
| Fridays 17:00 | `alertEngineActions.sendWeeklyDigest` | Summarize each workspace's week as an alert |
| 1st of the month 06:00 | `verificationActions.reVerifyStale` | Check again emails and phones last checked over 90 days ago |

---

## HTTP Endpoints (`convex/http.ts`)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/stripe-webhook` | Stripe event webhook |
| POST | `/clerk-webhook` | Clerk user/org sync webhook |
| POST | `/resend-webhook` | Resend delivery status webhook |
| POST | `/twilio-webhook` | Incoming texts from Twilio |
| POST, GET | `/unsubscribe/one-click` | The unsubscribe button in an email app (POST); opened as a link, it leads to the page with the button (GET) |
| POST | `/public/open-house`, `/public/contact` | The website's open house sign-in and contact form, with limits per address |
| POST | `/public/search`, `/public/similar` | The website's home search and similar homes, with a limit per address |
| GET | `/qr/:id` | QR code scan redirect |
| GET | `/deal-file?id=` | A file uploaded to a deal, for a signed-in person of its workspace (bearer token); opened through `/dashboard/transactions/files/:id` |
