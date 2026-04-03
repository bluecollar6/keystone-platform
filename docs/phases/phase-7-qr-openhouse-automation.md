# Phase 7: QR Codes, Open House & Automation

**Priority:** P1
**Estimated effort:** 1 week
**Dependencies:** Phase 2 (email/SMS), Phase 4 (domain routing), Phase 5 (listings, saved searches)

## Objective

QR code system for open house and new construction attribution. Open house registration form with auto-contact creation. Finalize automated Friday and weekly digests with QR codes. Newsletter builder with drag-and-drop blocks.

## Tasks

### 7A: QR Code System
- [ ] QR generation using `qrcode` npm package (PNG + SVG output)
- [ ] All QR URLs use agent's branded domain via `getBaseUrl`
- [ ] QR types:
  - **Per-contact**: `{baseUrl}/qr/{code}` → log activity, redirect to portal homepage
  - **Open house**: `{baseUrl}/qr/oh/{code}` → log `open_house_visit`, show listing detail, alert agent
  - **New construction**: `{baseUrl}/qr/nc/{code}` → log activity, notify agent, redirect to listing detail
- [ ] Scan endpoint (Convex HTTP action `GET /qr/:code`):
  - Look up qrCodes record, increment scans, create contactActivity, create agent alert, redirect to destinationUrl
  - Rate limit: 30/min per IP
- [ ] QR management dashboard: view all, filter by type, scan counts, download as image, generate new

### 7B: Open House Registration
- [ ] Public registration page (`{baseUrl}/register/open-house`), no login required, agent branded
- [ ] Form: name (required), email (required), phone (required), source dropdown, buying timeline dropdown, property address (pre-populated if linked)
- [ ] On submission:
  1. Deduplicate by email then phone
  2. Match → update + add "Open House" tag; No match → create contact (source: "Open House: {address}")
  3. Send branded welcome email
  4. Alert agent
  5. Auto-enroll in drip campaign if triggerTag = "Open House" exists
- [ ] Abuse prevention: rate limit 5/min per IP, honeypot field, email format validation, input sanitization

### 7C: Automated Alert Engine
- [ ] Configuration (Settings > Automation):
  - Friday open house digest: enable/disable, send time, custom subject
  - Weekly new construction: enable/disable, send day/time, custom subject
  - Property alert defaults: frequency, time of day
- [ ] **Friday Open House Digest** (finalize from Phase 5C):
  - Cron every Friday at org's configured time
  - Match open house listings (next 7 days) against saved searches
  - Email per client: branded header, listing cards with photo/price/address/time, QR code image, view details link, agent footer, unsubscribe
- [ ] **Weekly New Construction Digest** (finalize from Phase 5C):
  - Cron at org's configured day/time
  - New construction listings matched against saved searches
  - Email with QR codes for sales office visits
- [ ] **Email Compliance (ALL automated emails):**
  - Check `contact.unsubscribed` before sending
  - Unsubscribe link: `{baseUrl}/unsubscribe/{contactId}/{hmacToken}`
  - Endpoint validates token, sets `unsubscribed = true`, shows confirmation
  - CAN-SPAM footer: agent's physical address (block marketing sends if not set), sender ID, unsubscribe link

### 7D: Newsletter Builder
- [ ] Create newsletter: name, subject (with variable support), layout selection
- [ ] Drag-and-drop content blocks:
  - **Featured Listings**: auto-populate or manually select
  - **Market Stats**: input fields or auto-generate from listing data
  - **Agent Message**: rich text editor
  - **Community Spotlight**: select community, description, photo
  - **CTA Button**: text + URL
  - **Social Links**: from org settings
  - **Divider/Spacer**
- [ ] Auto-applied branding (logo, colors, agent info)
- [ ] Desktop/mobile preview toggle
- [ ] Recipient selection: all contacts (excl. unsubscribed) or filter by tags, preview count
- [ ] Schedule: send now or future date/time
- [ ] Tracking: opens/clicks via Resend webhooks → contactActivity, analytics view (sent, open rate, click rate, bounce rate)

## Acceptance Criteria
- [ ] QR codes generate with correct branded URLs
- [ ] QR scan logs activity, creates agent alert, redirects correctly
- [ ] Open house registration creates/updates contact, deduplicates by email/phone
- [ ] Welcome email sends, agent notified, auto-enroll in drip if tag matches
- [ ] Friday digest sends correct matches to correct clients with QR codes
- [ ] Weekly new construction digest sends correctly
- [ ] Unsubscribed contacts excluded from all automated sends
- [ ] Unsubscribe links work (HMAC-verified)
- [ ] CAN-SPAM compliant footer on all marketing emails
- [ ] Newsletter: compose with blocks, preview desktop/mobile, send to filtered recipients
- [ ] Scheduled newsletter fires at correct time
- [ ] Newsletter open/click tracking works
