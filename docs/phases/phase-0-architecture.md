# Phase 0: Architecture & Data Model

**Priority:** P0 — Must complete before any other phase
**Estimated effort:** 1-2 days
**Dependencies:** None

## Objective

Set up the project scaffolding, Convex schema, code organization, and core architectural patterns that every subsequent phase builds on.

## Tasks

### 0A: Project Scaffolding
- [ ] Initialize Next.js 16+ project with App Router (`npx create-next-app@latest`)
- [ ] Install and configure Convex (`npx convex init`)
- [ ] Install and configure Clerk
- [ ] Set up Tailwind CSS and shadcn/ui component library
- [ ] Configure Vercel deployment (link project)
- [ ] Set up environment variables structure (`.env.local.example`)
- [ ] Create the route group structure:
  - `/(marketing)` — public marketing site
  - `/(dashboard)` — agent dashboard (protected)
  - `/(portal)` — client-facing portal
  - `/(admin)` — platform admin (protected)
- [ ] Create basic layout shells for each route group
- [ ] Set up Sentry for error tracking

### 0B: Convex Schema
Define the complete schema in `convex/schema.ts`. All tables with indexes:

**Tables to create:**
- `organizations` (indexes: `by_clerkOrgId`, `by_subdomain`, `by_customDomain`)
- `users` (indexes: `by_clerkUserId`, `by_organizationId`)
- `contacts` (indexes: `by_organizationId`, composite index for search)
- `contactActivity` (indexes: `by_organizationId`, `by_contactId`)
- `communications` (indexes: `by_organizationId`, `by_contactId`)
- `listings` (indexes: `by_organizationId`, `by_mlsId`)
- `savedSearches` (indexes: `by_organizationId`, `by_contactId`)
- `favorites` (indexes: `by_organizationId`, `by_contactId`)
- `showingRequests` (indexes: `by_organizationId`, `by_contactId`)
- `transactions` (indexes: `by_organizationId`, `by_contactId`)
- `emailTemplates` (indexes: `by_organizationId`)
- `dripCampaigns` (indexes: `by_organizationId`)
- `dripEnrollments` (indexes: `by_organizationId`, `by_contactId`, `by_campaignId`)
- `alerts` (indexes: `by_organizationId`)
- `usageLedger` (indexes: `by_organizationId`)
- `qrCodes` (indexes: `by_organizationId`, `by_code`)
- `blogPosts` (indexes: `by_organizationId`, `by_slug`)
- `tasks` (indexes: `by_organizationId`)
- `featureFlags` (indexes: `by_name`)

See CLAUDE.md for the full field definitions per table.

### 0C: Core Architectural Patterns
- [ ] Create `convex/auth.ts` with `getAuthenticatedOrg` helper
- [ ] Create `convex/lib/withRetry.ts` with exponential backoff utility
- [ ] Create `src/lib/constants.ts` with `PLATFORM_NAME`, tier limits, Stripe Price IDs placeholders
- [ ] Create `src/lib/utils.ts` with `getBaseUrl` and common helpers
- [ ] Create `convex/featureFlags.ts` with `isFeatureEnabled` utility
- [ ] Set up Next.js middleware (`src/middleware.ts`) with the domain routing skeleton

### 0D: Pre-Build Validations (Document Only)
Create `docs/pre-build-validations.md` documenting these items that need human action:
- [ ] FGCMLS RESO Web API access — vendor agreement, rate limits, costs, IDX display rules
- [ ] Convex performance at scale — scheduled function limits, document size limits, cost at 200 orgs
- [ ] Twilio 10DLC registration — brand registration process, timeline, costs
- [ ] Clerk auth model for portal clients — validate org model for external users vs custom JWT
- [ ] Listing data deduplication strategy — Option A (per-org) for MVP, plan migration path

## Acceptance Criteria
- [ ] `npm run dev` starts the app with no errors
- [ ] Convex schema deploys with all tables and indexes
- [ ] All four route groups render their layout shells
- [ ] `getAuthenticatedOrg` helper exists and is importable
- [ ] Middleware skeleton correctly identifies request type (marketing/dashboard/portal/admin) based on hostname
- [ ] `.env.local.example` contains all required environment variable keys
- [ ] Pre-build validation doc exists with clear action items
