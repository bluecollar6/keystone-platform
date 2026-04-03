# Phase 9: Advanced Integrations

**Priority:** P2
**Estimated effort:** 2 weeks
**Dependencies:** Phase 1 (contacts), Phase 2 (communications), Phase 5 (activity tracking)

## Objective

Phone/email verification, LEEPA property appraiser data pulls, social media scheduling, retargeting audience export, and Outlook/Gmail email sync.

## Tasks

### 9A: Phone & Email Verification
- [ ] **Email verification** (ZeroBounce API):
  - Async verification on contact creation via Convex action
  - Results: valid, invalid, catch-all, unknown, spamtrap
  - Store: `primaryEmailVerified`, `spouseEmailVerified`
  - Visual: green check (valid), red X (invalid), yellow ? (unknown), gray (pending)
- [ ] **Phone verification** (NumVerify API):
  - Returns: valid, line_type (mobile/landline/VoIP), carrier
  - Store: `primaryPhoneVerified`, `spousePhoneVerified`
  - Landline → show "SMS won't work" indicator
- [ ] **Batch verification for CSV imports**: queue in batches of 10-50 with rate limit delays, progress indicator, summary
- [ ] **Re-verification** (quarterly Convex cron): re-verify contacts where last check > 90 days, alert agent on status changes

### 9B: LEEPA / Property Appraiser Data
- [ ] Build `/lib/leepa.ts` retrieval service (web scraping, downloadable files, or GIS data)
- [ ] **Individual lookup**: input address → output owner name, mailing address, parcel ID; display on contact detail
- [ ] **Community bulk lookup**: input community/subdivision name → query all parcels → list addresses with owners/mailing addresses
  - Export as CSV for mail merge
  - Option to create contacts from results
- [ ] Monthly scheduled refresh for previously retrieved communities
- [ ] Architecture supports extending to other counties

### 9C: Social Media Integration
- [ ] **Post composer**: text with per-platform character count, image upload, platform selection (Facebook Page, Instagram Business, LinkedIn)
- [ ] **Account connection**: Meta Graph API OAuth, LinkedIn API OAuth; store tokens per org
- [ ] **Scheduling**: date/time picker, queue in Convex, scheduled function publishes every minute, status tracking (scheduled/published/failed)
- [ ] **Analytics**: pull engagement metrics post-publication, social calendar view

### 9D: Retargeting Audience Export
- [ ] **Segment builder**: filter contacts by tags, score range, activity recency, search criteria; preview count
- [ ] **Export formats**: Meta Custom Audiences CSV, Google Ads Customer Match CSV (per spec)
- [ ] **Export options**: manual download, optional weekly auto-refresh
- [ ] In-app guide for uploading to Meta Ads Manager and Google Ads

### 9E: Outlook/Gmail Integration
- [ ] **Outlook**: Microsoft Graph API OAuth per agent, scope: Mail.Read
- [ ] **Gmail**: Gmail API OAuth per agent
- [ ] **Email sync** (Convex cron, every 15 min per connected account):
  - Fetch new emails since last sync
  - Match sender/recipient against contact email fields in org
  - Match → create communication record; no match → skip
  - Initial sync: last 30 days
- [ ] Toggle sync on/off, choose "all emails" vs "only matching CRM contacts"

## Acceptance Criteria
- [ ] Email verification runs on contact creation with visual indicator
- [ ] Phone verification runs, flags landlines for SMS incompatibility
- [ ] Batch verification handles imports without exceeding rate limits
- [ ] Quarterly re-verification catches changed statuses
- [ ] LEEPA individual lookup returns owner name and mailing address
- [ ] Community bulk lookup returns all addresses, exportable as CSV
- [ ] Social accounts connect via OAuth, scheduled posts publish on time
- [ ] Retargeting export generates correctly formatted CSV for Meta/Google
- [ ] Outlook and Gmail OAuth connect, emails sync to correct contacts in timeline
