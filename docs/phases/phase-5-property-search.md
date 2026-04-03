# Phase 5: Property Search & MLS Integration

**Priority:** P1
**Estimated effort:** 3-4 weeks (largest phase)
**Dependencies:** Phase 1 (contacts), Phase 4 (portal routing). **CRITICAL: FGCMLS RESO Web API access must be validated before starting.**

## Objective

MLS listings sync from FGCMLS. Clients can search properties, create accounts, save searches, receive automated alerts. All client activity is tracked and scored. Agents receive real-time behavioral alerts for hot leads.

## Tasks

### 5A: RESO Web API Connection
- [ ] MLS connection config (Settings > Integrations): board selection, API credentials, "Test Connection"
- [ ] RESO Web API client (`/lib/mls.ts`):
  - OAuth2 bearer token auth with auto-refresh
  - OData filter support ($filter, $select, $orderby, $top, $skip)
  - Media resource retrieval (photos)
- [ ] Listing data sync (Convex scheduled function, hourly):
  - Per connected org: fetch listings modified since last sync
  - First sync: full pull (paginated); subsequent: incremental
  - Normalize to listings schema: address, price, beds, baths, sqft, type, open houses, new construction flag, community
  - Handle status changes: active → pending → sold → withdrawn
  - Store raw MLS data in `rawData` field
- [ ] Sync monitoring: last sync time, record count, error log, system alert on failure
- [ ] Photo handling: store MLS photo URLs, placeholder for listings without photos

### 5B: Client Portal — Property Search
- [ ] **Filter panel** (sidebar desktop, expandable mobile):
  - Price range (min/max + slider), bedrooms (Any/1+/2+/3+/4+/5+), bathrooms, sqft range
  - Property type checkboxes (Single Family, Condo, Townhome, Multi-Family, Land)
  - Community/neighborhood searchable dropdown, zip code multi-select
  - Keywords (searches description), new construction toggle
- [ ] **Map view** (Mapbox GL JS):
  - Listing pins by lat/lng, clustered at wide zoom
  - Pin click → popup: photo, price, address, beds/baths/sqft → navigate to detail
- [ ] **List view** (toggleable with map):
  - Listing cards: photo, price, address, beds/baths/sqft, property type
  - Photo carousel on hover (desktop)
- [ ] Results: count, sort (price low/high, newest, sqft), pagination, URL-encoded filter state (shareable links)

### 5C: Listing Detail Page
- [ ] Photo gallery: hero image, thumbnail strip, lightbox
- [ ] Details: price, address, MLS ID, beds, baths, sqft, type, year, lot size, description
- [ ] Open house dates/times prominently displayed
- [ ] Map with location pin
- [ ] "Save to Favorites" heart (requires login), "Request Showing" button (requires login)
- [ ] "Share" button (copy link)
- [ ] Similar listings section (3-4 matching)
- [ ] Agent contact card with photo, name, phone, email, CTA

### 5D: Client Accounts & Saved Searches
- [ ] Client registration on portal:
  - Clerk user creation linked to contact record in agent's org
  - If email matches existing contact → link; if new → create with source = "Portal Registration"
  - Login via email/password or magic link
- [ ] Saved searches: "Save This Search" button, name, alert frequency (daily/weekly/instant)
- [ ] Client account dashboard: list saved searches, edit criteria/frequency, delete, pause/resume
- [ ] **Property alert emails** (daily Convex cron):
  - Find new listings matching each saved search since last alert
  - Group by contact, render with React Email (listing cards with photos, links to agent portal)
  - All links use agent's branded domain, include unsubscribe link
- [ ] **Friday open house digest** (Convex cron, Fridays):
  - Listings with open houses in next 7 days, matched against saved searches
  - Personalized email per client with listing cards, open house times, QR code placeholders
- [ ] **Weekly new construction digest** (Convex cron, configurable day):
  - Active new construction listings matched against saved searches
  - Personalized email with listing cards, QR code placeholders

### 5E: Favorites, Showings, Activity Tracking
**Favorites:**
- [ ] Heart toggle on listing cards and detail
- [ ] Favorites page: grid with status indicators (sold/pending), remove option

**Showing Requests:**
- [ ] Form: preferred date/time, notes → create showingRequest (status: "pending")
- [ ] Alert + email to agent, confirmation email to client
- [ ] Agent management: list with filters (pending/confirmed/completed/canceled), confirm/cancel/complete actions

**Activity Tracking (ALL logged to contactActivity):**
- [ ] `listing_view`, `search`, `favorite`, `showing_request`, `page_view`, `email_open`, `email_click`
- [ ] Session tracking: first vs return visit, estimated session duration

**Behavioral Scoring:**
- [ ] Weighted scoring: listing_view=1, search=1, favorite=3, showing_request=10, saved_search=5, return_visit=2, email_open=1, email_click=2
- [ ] Rolling 30-day window, recalculated on each new activity
- [ ] Stored on contact as `behavioralScore`

### 5F: Behavioral Alerts
- [ ] Configurable thresholds (Settings > Automation):
  - Views X+ listings in Y days (default: 5 in 7)
  - Creates saved search (always)
  - Favorites X+ in one session (default: 3)
  - Return visit after X+ days inactive (default: 30)
  - Showing request (always)
- [ ] Evaluation (Convex cron, every 15 minutes):
  - Check recent activity against thresholds, create alerts if met
- [ ] Dashboard: alerts feed (real-time via Convex subscription), unread count badge, click to contact
- [ ] Contact list: sortable by behavioralScore, "Hot Leads" filter
- [ ] "Hot Leads" dashboard widget: top 5-10 by score with recent activity summary

## Acceptance Criteria
- [ ] MLS connection configurable and testable
- [ ] Initial + incremental sync works correctly
- [ ] Property search returns correct results for all filter combinations
- [ ] Map view displays pins correctly with clustering
- [ ] Listing detail shows all info including photos and open houses
- [ ] Client registration and login works on portal
- [ ] Saved search creation with frequency preference
- [ ] Daily property alert email sends matching listings
- [ ] Friday open house and weekly new construction emails send correctly
- [ ] Unsubscribed contacts excluded from all automated emails
- [ ] Favorites toggle works, favorites page accurate
- [ ] Showing request creates record and notifies agent
- [ ] All portal activity logged to contactActivity
- [ ] Behavioral score updates on new activity
- [ ] Behavioral alerts fire when thresholds met
- [ ] Hot Leads widget shows top contacts by score
