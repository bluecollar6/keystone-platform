# Phase 2: Communication Layer — Email, SMS, Drip Campaigns

**Priority:** P0
**Estimated effort:** 2 weeks
**Dependencies:** Phase 1 complete

## Objective

Agents can send emails and texts from the dashboard, create email templates with variable substitution, build drip campaigns with auto-enrollment, and view a unified communication timeline per contact.

## Tasks

### 2A: Email Integration (Resend)
- [ ] Create Resend client utility in `/lib/resend.ts`
- [ ] Convex action: send email (to, from, subject, body, orgId)
  - "From" address: org's verified domain if available, fallback to platform domain
- [ ] "Send Email" button on contact detail page:
  - Email composition modal with to (pre-populated), subject, rich text body (TipTap)
  - Option to also send to spouse email
- [ ] On send: create `communications` record (channel: "email", direction: "outbound", store Resend message ID)
- [ ] Resend webhook handler (Convex HTTP endpoint `POST /resend-webhook`):
  - Verify webhook signature
  - Handle: `email.delivered`, `email.opened`, `email.clicked`, `email.bounced`, `email.complained`
  - Update communication record status
  - For opens/clicks: also create `contactActivity` record

### 2B: Email Templates & Drip Campaigns
**Templates:**
- [ ] Template CRUD: name, subject, body (rich text), category (drip/newsletter/alert/general)
- [ ] Edit with live preview
- [ ] React Email components for rendering with agent branding (logo, colors, footer)
- [ ] Variable substitution: `{{firstName}}`, `{{lastName}}`, `{{spouseName}}`, `{{agentName}}`, `{{agentPhone}}`, `{{agentEmail}}`, `{{companyName}}`
- [ ] Preview shows variables replaced with sample data

**Drip Campaigns:**
- [ ] Campaign builder: name, trigger tag, ordered steps (delay days + template + channel)
- [ ] Add/remove/reorder steps
- [ ] Activate/deactivate toggle
- [ ] Enrollment: manual (select contacts) or automatic (tag-based trigger)
- [ ] Convex scheduled function (daily):
  - Query active enrollments where `nextActionAt <= now`
  - Render template, send via appropriate channel
  - Increment step, calculate next action time
  - Skip unsubscribed contacts (set enrollment status = "unsubscribed")
  - Mark completed after last step
- [ ] Per-contact enrollment management: view active, pause/resume, cancel

### 2C: SMS Integration (Twilio)
- [ ] Create Twilio client utility in `/lib/twilio.ts`
- [ ] Sub-account provisioning per organization on SMS setup
- [ ] 10DLC registration flow:
  - Brand registration (~$4), campaign registration (~$15)
  - Track `10dlcStatus` on org: "not_started" | "pending" | "approved" | "rejected"
  - Show "SMS pending approval" until registration completes
- [ ] Phone number provisioning: search by area code, purchase via Twilio API
- [ ] "Send Text" button on contact detail:
  - SMS composition panel, pre-populated to field, character count, segment estimation
- [ ] Convex action for sending SMS:
  - Use org's Twilio sub-account and phone number
  - Create communication record, store Twilio SID
  - Increment `usageLedger.smsSent`
- [ ] Inbound SMS handling:
  - Twilio webhook → Convex HTTP endpoint `POST /twilio-webhook`
  - Verify Twilio signature
  - Match "from" number to contact (check primary + spouse phones)
  - Create communication record (direction: "inbound")
  - Create alert for agent
  - Handle STOP/unsubscribe keywords: auto-set `contact.unsubscribed = true`

### 2D: Communication Log
- [ ] Unified timeline on contact detail page:
  - Chronological list: channel icon, direction arrow, timestamp, subject/preview, status badge
  - Click to expand full content
- [ ] Manual call logging: date/time, duration, notes → communication record
- [ ] Manual note entry: text → communication record (channel: "note")
- [ ] Filters: by channel (email/sms/call/note/all), by direction (in/out/all)
- [ ] Search within a contact's communications

## Acceptance Criteria
- [ ] Email sends from contact detail, appears in communication log
- [ ] Resend webhooks update delivery/open/click status correctly
- [ ] Templates: create, edit, preview with variables substituted
- [ ] Drip campaign: build multi-step, activate, contact auto-enrolls on tag match
- [ ] Drip scheduled function sends at correct intervals, skips unsubscribed
- [ ] SMS sends from contact detail, delivery tracked
- [ ] Inbound SMS received, matched to correct contact, alert created
- [ ] STOP keyword auto-unsubscribes contact
- [ ] Communication timeline shows all channels chronologically
- [ ] Call and note logging works
- [ ] Usage ledger increments on each email and SMS send
- [ ] 10DLC status tracked and displayed in settings
- [ ] Resend and Twilio failures retry with exponential backoff, failed sends logged
