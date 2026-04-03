# Phase 1: Foundation — Auth, Contacts, Dashboard

**Priority:** P0
**Estimated effort:** 2 weeks
**Dependencies:** Phase 0 complete

## Objective

Agents can sign up, land in a protected dashboard, and manage contacts with full field support including spouse info, tags, source tracking, and CSV import.

## Tasks

### 1A: Auth & Multi-Tenancy
- [ ] Configure Clerk organization creation on signup:
  - New user registers → auto-create Clerk organization
  - Sync organization to Convex via Clerk webhook (`organization.created`)
- [ ] Set up Clerk webhook handler in Convex HTTP endpoint:
  - Handle `organization.created`, `user.created`, `organizationMembership.created/deleted`
  - Verify webhook signatures
- [ ] Implement role-based access control:
  - Roles: `owner`, `admin`, `agent`, `assistant`
  - Owner: full access + billing; Admin: full except billing; Agent: contacts, comms, transactions; Assistant: read-only with limited write
- [ ] Implement `getAuthenticatedOrg` pattern in every query/mutation
- [ ] Protected routes: dashboard requires auth + org membership, admin requires platform admin role
- [ ] **Portal client auth prototype (CRITICAL for Phase 5):**
  - Test Clerk's model for external portal users vs org members
  - If Clerk orgs don't work: prototype custom JWT-based auth for portal users
  - Document the chosen approach in `docs/portal-auth-decision.md`

### 1B: Contact Management — CRUD
- [ ] Create contact form with all fields:
  - Primary name (required), spouse name
  - Primary phone, spouse phone
  - Primary email, spouse email
  - Mailing address (street, city, state, zip), secondary address
  - Source (dropdown: Website, Open House, Referral, Social Media, Other)
  - Tags (multi-select, can create custom tags)
  - Notes (free text)
- [ ] Edit contact: inline editing or edit form
- [ ] Delete contact: soft delete with confirmation dialog
- [ ] Phone/email verified flags default to `false` (verification in Phase 9)

### 1C: Contact List View
- [ ] Table display with columns: Name (primary + spouse), Phone, Email, Tags (color-coded badges), Source, Behavioral score (placeholder), Last contacted, Unsubscribed indicator (red badge)
- [ ] Search: full-text across name, email, phone
- [ ] Filters: tags (multi-select), source, unsubscribed status, date range
- [ ] Sort: name, registration date, last contacted, behavioral score
- [ ] Pagination or infinite scroll

### 1D: Contact Detail View
- [ ] Header: primary name, spouse name, all contact info visible at a glance (no extra clicks)
- [ ] Unsubscribe toggle: prominent, red banner when ON, auto-excludes from automated comms
- [ ] Tags section: display, add, remove
- [ ] Source and registration date display
- [ ] Notes section with add/edit
- [ ] Communication timeline placeholder (populated Phase 2)
- [ ] Activity feed placeholder (populated Phase 5)

### 1E: CSV Import
- [ ] File upload UI
- [ ] Field mapping: map CSV columns to contact fields
- [ ] Preview imported data before committing
- [ ] Duplicate handling: check by email then phone, offer skip/merge/overwrite
- [ ] Import progress indicator
- [ ] Summary: X created, X skipped, X errors

### 1F: Tags System
- [ ] Pre-defined tags: SOI, Lead, Open House, Buyer, Seller, Investor, Past Client
- [ ] Custom tag creation from contact form or tag manager
- [ ] Tag manager in settings: view all, rename, delete with reassignment
- [ ] Color coding: consistent per tag (hash-based or configurable)

## Acceptance Criteria
- [ ] New user signs up → Clerk org created → Convex org + user synced
- [ ] Dashboard routes are protected (unauthenticated → login redirect)
- [ ] Contact CRUD works with all fields including spouse info
- [ ] Contact list: search, filter by tags/source/unsubscribed, sort all work
- [ ] Contact detail shows everything at a glance, no extra clicks for spouse info
- [ ] Unsubscribe toggle works with immediate visual indicator
- [ ] Tags: add, remove, create custom, color-coded badges
- [ ] CSV import: field mapping, duplicate detection, progress indicator, summary
- [ ] **Multi-tenant isolation: User in Org A cannot see Org B contacts**
