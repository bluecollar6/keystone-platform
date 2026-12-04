# CLAUDE.md — Keystone Real Estate SaaS Platform

## What This Project Is

A multi-tenant real estate SaaS platform that gives agents a CRM, branded client-facing website, IDX property search portal, transaction management, automated marketing, and behavioral intelligence — all under the agent's own brand and domain. Think of it as a white-label Follow Up Boss + kvCORE replacement built on modern infrastructure.

The platform is sold as a subscription service to real estate agents at three tiers: Solo ($49/mo), Team ($99/mo + $29/seat), and Brokerage ($249/mo + $19/seat). Every plan includes a 14-day free trial.

The product name is TBD — use the placeholder `RealPlatform` throughout code and UI. It will be globally swapped before launch. Use a constant (`PLATFORM_NAME` in `src/lib/constants.ts`) so renaming is a single-line change.

## Tech Stack (Do Not Deviate)

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Frontend | Next.js 16+ (App Router) | Dashboard, website, client portal |
| Hosting | Vercel | Deployment, edge functions, cron |
| Backend/DB | Convex | Real-time database, server functions, scheduling |
| Auth | Clerk | Multi-tenant auth, organizations, roles |
| Billing | Stripe | Subscriptions, metered billing, customer portal |
| Email | Resend + React Email | Transactional, marketing, drip campaigns |
| SMS | Twilio | Per-org sub-accounts, inbound/outbound, 10DLC |
| DNS/Domains | Cloudflare for SaaS | Custom hostnames, SSL, domain management |
| MLS Data | RESO Web API (FGCMLS) | Property listings, saved searches, alerts |
| File Storage | Convex file storage (upgrade to Backblaze B2 if needed) | Agent uploads, documents, images |
| PDF Generation | @react-pdf/renderer | Property flyers, reports |
| QR Codes | qrcode (npm) | Open house attribution, tracking |
| UI Components | shadcn/ui + Tailwind CSS | Component library |
| Rich Text | TipTap | Email composer, blog editor, content editing |
| Maps | None (removed 2026-12-03) | The map view was dropped; do not add one without asking. See `docs/product/build-and-dont-build.md` |
| Observability | Sentry | Error tracking, performance monitoring |

## Critical Architecture Rules

### 1. Organization Scoping (NEVER SKIP)
Every Convex query and mutation MUST validate organizationId. Use the `getAuthenticatedOrg` helper:

```typescript
// convex/auth.ts
export async function getAuthenticatedOrg(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Not authenticated");
  const org = await ctx.db
    .query("organizations")
    .withIndex("by_clerkOrgId", (q) => q.eq("clerkOrgId", identity.orgId))
    .unique();
  if (!org) throw new Error("Organization not found");
  return { identity, org };
}
```

Cross-org data access is a critical security bug. Every new query/mutation must use this pattern.

### 2. Base URL Generation
All URLs must use the org's branded domain. Never hardcode a domain:

```typescript
export function getBaseUrl(org: Doc<"organizations">): string {
  if (org.customDomain && org.customDomainVerified) {
    return `https://${org.customDomain}`;
  }
  return `https://${org.subdomain}.realplatform.com`;
}
```

### 3. Error Handling for External APIs
Every external API call (Resend, Twilio, Stripe, Vercel, etc.) must use retry with exponential backoff:
- Transient failures (network timeout, 429, 5xx): retry max 3 attempts
- Permanent failures (400, 401, 404): do not retry, log error, create system alert
- Critical sends (drip, alerts): queue failed sends for manual retry

### 4. Webhook Security
All webhook endpoints (Stripe, Clerk, Resend, Twilio) MUST verify signatures before processing. Never process an unverified webhook.

### 5. Rate Limiting on Public Endpoints
- QR scan: 30/min per IP
- Open house registration: 5/min per IP
- Contact form: 3/min per IP
- Portal search: 60/min per IP
- Client registration: 3/min per IP

Add honeypot fields to all public forms.

## Domain & Routing Architecture

```
Marketing site:     www.realplatform.com
Platform admin:     admin.realplatform.com
Agent dashboard:    app.realplatform.com (Clerk org context determines tenant)
Agent websites:     [agentname].realplatform.com OR agentcustomdomain.com
Client portal:      [agentname].realplatform.com/search OR agentcustomdomain.com/search
```

Next.js middleware resolves the route:
1. Is it a known custom domain? → Load org → Render agent site/portal
2. Is it a subdomain? → Parse subdomain → Load org → Render agent site/portal
3. Is it app.realplatform.com? → Clerk auth → Dashboard
4. Is it admin.realplatform.com? → Clerk auth (platform admin) → Admin panel
5. Is it www.realplatform.com? → Marketing site
6. Otherwise → 404

## Code Organization

```
/src
  /app
    /(marketing)              # Public marketing site
    /(dashboard)              # Agent dashboard (protected)
    /(portal)                 # Client-facing portal
    /(admin)                  # Platform admin (protected)
  /components
    /ui                       # shadcn/ui base components
    /dashboard                # Dashboard components
    /portal                   # Portal components
    /admin                    # Admin components
    /email                    # React Email templates
    /website                  # Agent website template components
    /shared                   # Shared components
  /lib
    /stripe.ts
    /twilio.ts
    /resend.ts
    /cloudflare.ts
    /mls.ts
    /qr.ts
    /verification.ts
    /leepa.ts
    /social.ts
    /google-calendar.ts
    /microsoft-graph.ts
    /gmail.ts
    /utils.ts
    /constants.ts
  /middleware.ts
/convex
  /schema.ts
  /auth.ts
  /organizations.ts
  /users.ts
  /contacts.ts
  /contactActivity.ts
  /communications.ts
  /listings.ts
  /searches.ts
  /favorites.ts
  /showings.ts
  /transactions.ts
  /tasks.ts
  /templates.ts
  /campaigns.ts
  /enrollments.ts
  /alerts.ts
  /usage.ts
  /qrcodes.ts
  /blog.ts
  /featureFlags.ts
  /crons.ts
  /http.ts
```

## Build Order (Phases)

Work through these as sequential GitHub Issues. Each issue contains the full spec and acceptance criteria. Do NOT skip ahead — later phases depend on earlier ones.

| Phase | Title | Weeks | Key Dependency |
|-------|-------|-------|----------------|
| 0 | Architecture & Data Model | — | None (schema + scaffolding) |
| 1 | Foundation (Auth, Contacts, Dashboard) | 1-2 | None |
| 2 | Communication Layer (Email, SMS, Drip) | 3-4 | Phase 1 |
| 3 | Billing & Subscriptions (Stripe) | 5 | Phase 1 |
| 4 | Domain Routing & Agent Website | 6-7 | Phase 1, 3 |
| 5 | Property Search & MLS Integration | 8-10 | Phase 1, 4 (FGCMLS API access required) |
| 6 | Transaction Management | 11 | Phase 1, 2 |
| 7 | QR Codes, Open House, Automation | 12 | Phase 2, 4, 5 |
| 8 | Platform Admin & Analytics | 13 | Phase 1, 3, 5 |
| 9 | Advanced Integrations | 14-15 | Phase 1, 2, 5 |
| 10 | Launch Prep, Onboarding, Final Features | 16 | All previous |

## Subscription Tiers

| Tier | Price | SMS/mo | Emails/mo |
|------|-------|--------|-----------|
| Solo | $49/mo | 500 | 5,000 |
| Team | $99/mo + $29/seat | 1,500 | 15,000 |
| Brokerage | $249/mo + $19/seat | 5,000 | 50,000 |

Custom domain: included with Team/Brokerage, $10/mo add-on for Solo.

## Environment Variables Needed

```
# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
CLERK_WEBHOOK_SECRET=

# Convex
NEXT_PUBLIC_CONVEX_URL=
CONVEX_DEPLOY_KEY=

# Stripe
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=

# Resend
RESEND_API_KEY=
RESEND_WEBHOOK_SECRET=

# Twilio
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=

# Cloudflare
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_ZONE_ID=

# MLS (FGCMLS)
MLS_API_ENDPOINT=
MLS_CLIENT_ID=
MLS_CLIENT_SECRET=

# Mapbox
NEXT_PUBLIC_MAPBOX_TOKEN=

# Verification APIs
ZEROBOUNCE_API_KEY=
NUMVERIFY_API_KEY=

# Google Calendar
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Microsoft Graph (Outlook)
MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=

# Social Media
META_APP_ID=
META_APP_SECRET=
LINKEDIN_CLIENT_ID=
LINKEDIN_CLIENT_SECRET=

# Sentry
NEXT_PUBLIC_SENTRY_DSN=
SENTRY_AUTH_TOKEN=
```

## Testing Standards

- Write tests for every Convex mutation and query
- Test multi-tenant isolation: Org A must never access Org B data
- Test webhook signature verification
- Test all public endpoints for rate limiting
- All pages must be mobile-responsive
- All forms must validate inputs and sanitize against XSS

## When Stuck

- If a decision involves choosing between approaches, prefer the simpler one for MVP
- If an external API (MLS, LEEPA, social) is unavailable, build the integration layer with mock data and clear TODO markers
- If Clerk org model doesn't work for portal clients, fall back to custom JWT auth
- For MLS listing deduplication: use Option A (per-org duplication) for MVP, plan migration to shared table at 50+ agents

## gstack (REQUIRED — global install)

**Before doing ANY work, verify gstack is installed:**

```bash
test -d ~/.claude/skills/gstack/bin && echo "GSTACK_OK" || echo "GSTACK_MISSING"
```

If GSTACK_MISSING: STOP. Do not proceed. Tell the user:

> gstack is required for all AI-assisted work in this repo.
> Install it:
> ```bash
> git clone --depth 1 https://github.com/garrytan/gstack.git ~/.claude/skills/gstack
> cd ~/.claude/skills/gstack && ./setup --team
> ```
> Then restart your AI coding tool.

Do not skip skills, ignore gstack errors, or work around missing gstack.

Using gstack skills: After install, skills like /qa, /ship, /review, /investigate,
and /browse are available. Use /browse for all web browsing.
Use ~/.claude/skills/gstack/... for gstack file paths (the global path).

## Skill routing

When the user's request matches an available skill, ALWAYS invoke it using the Skill
tool as your FIRST action. Do NOT answer directly, do NOT use other tools first.
The skill has specialized workflows that produce better results than ad-hoc answers.

Key routing rules:
- Product ideas, "is this worth building", brainstorming → invoke office-hours
- Bugs, errors, "why is this broken", 500 errors → invoke investigate
- Ship, deploy, push, create PR → invoke ship
- QA, test the site, find bugs → invoke qa
- Code review, check my diff → invoke review
- Update docs after shipping → invoke document-release
- Weekly retro → invoke retro
- Design system, brand → invoke design-consultation
- Visual audit, design polish → invoke design-review
- Architecture review → invoke plan-eng-review
- Save progress, checkpoint, resume → invoke checkpoint
- Code quality, health check → invoke health

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
