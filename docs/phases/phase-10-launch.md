# Phase 10: Launch Prep, Onboarding & Final Features

**Priority:** P2
**Estimated effort:** 1 week
**Dependencies:** All previous phases substantially complete

## Objective

Property flyer templates, onboarding wizard, marketing site, comprehensive testing, and documentation for launch.

## Tasks

### 10A: Property Flyer Templates
- [ ] React components rendering listing data into print-ready layouts
- [ ] Templates: Standard flyer, Just Listed, Open House, Just Sold
- [ ] Auto-populate from MLS listing: photos, price, address, details, agent branding
- [ ] Customization: select photos, edit description excerpt, choose color scheme, add tagline
- [ ] PDF generation via `@react-pdf/renderer` (letter 8.5x11 and A4)
- [ ] Share link to web version on agent's portal

### 10B: Onboarding Wizard
- [ ] Activates after signup, resumes from last incomplete step on next login
- [ ] Steps:
  1. **Welcome & Agent Info**: name, license, brokerage, photo, phone
  2. **Select Plan**: tier comparison → Stripe Checkout → return to wizard
  3. **Choose Subdomain**: real-time availability check, preview
  4. **Brand Setup**: logo, colors, live preview, "Use defaults" express option
  5. **Connect MLS**: board selection, credentials, test connection (or skip)
  6. **Email Domain**: enter domain, DNS records, verify (or skip)
  7. **SMS Setup**: provision phone by area code (or skip)
  8. **Import Contacts**: CSV upload with field mapping (or skip)
  9. **Website Content**: headline, bio, hero image, "Use defaults" express option
- [ ] Post-onboarding: guided tour tooltips, "Your site is live!" celebration, suggested first actions

### 10C: Marketing Site (www.realplatform.com)
- [ ] **Landing page**: hero + CTA, product screenshots, feature sections (CRM, Website, Search, Automation, Transactions), social proof, "How It Works" 3-step, final CTA
- [ ] **Pricing page**: tier comparison table, monthly/annual toggle, FAQ
- [ ] **Blog**: content section for SEO (real estate marketing, lead gen, tech tips)
- [ ] **Footer**: nav links, social, legal (privacy policy, terms of service), support email
- [ ] Responsive, polished, fast (static generation where possible)
- [ ] Analytics: Vercel Analytics or GA, conversion tracking

### 10D: Testing & QA
**End-to-end critical flows:**
- [ ] Signup → onboarding → first contact
- [ ] Email compose → send → delivery → open tracking
- [ ] SMS send → delivery → inbound reply
- [ ] Property search → save search → receive alert
- [ ] Favorite → request showing → agent notification
- [ ] Transaction → checklist → deadline → calendar event
- [ ] Billing: trial → paid → upgrade → cancel
- [ ] Custom domain: setup → verify → SSL → site loads
- [ ] QR: generate → scan → activity → alert
- [ ] Open house registration → contact → tag → welcome email

**Multi-tenant isolation:**
- [ ] Two test orgs, verify Org A cannot access Org B data via any query
- [ ] Subdomain and custom domain routing loads correct org

**Load testing:**
- [ ] MLS sync with 10,000+ listings
- [ ] Bulk email to 5,000+ recipients
- [ ] 100+ concurrent portal searches

**Mobile/browser/accessibility:**
- [ ] All pages responsive, all browsers (Chrome, Safari, Firefox, Edge, iOS Safari, Android Chrome)
- [ ] Keyboard navigation, screen reader basics, WCAG AA color contrast

**Data backup:**
- [ ] Convex data export strategy (daily for critical tables, weekly for others)
- [ ] File storage backup
- [ ] Documented RTO and RPO

### 10E: Documentation
- [ ] Agent-facing help docs: getting started, per-feature guides, FAQ
- [ ] API documentation (Brokerage tier): REST endpoints, auth, rate limits, examples
- [ ] Internal docs: support runbooks, MLS troubleshooting, billing edge cases, deployment/rollback
- [ ] Legal: privacy policy, terms of service, TCPA compliance, MLS/IDX compliance, cookie policy

## Acceptance Criteria
- [ ] Property flyers generate print-ready PDFs from MLS listings with agent branding
- [ ] Onboarding wizard: complete signup to operational in < 30 minutes
- [ ] Marketing site live with pricing, signup CTA, responsive design
- [ ] All 10 critical E2E flows pass
- [ ] Multi-tenant isolation verified
- [ ] Load testing passes at realistic volumes
- [ ] Help documentation published
- [ ] Legal documents published
- [ ] Beta tested with 2-3 real agents for 2+ weeks

## Scheduled Functions Reference (convex/crons.ts)

| Function | Frequency | Phase |
|----------|-----------|-------|
| Property alert emails | Daily | 5D |
| Open house digest | Friday | 7C |
| New construction digest | Weekly | 7C |
| Drip campaign processing | Daily | 2B |
| MLS listing sync | Hourly | 5A |
| Behavioral trigger evaluation | Every 15 min | 5F |
| Email/phone re-verification | Quarterly | 9A |
| LEEPA data refresh | Monthly | 9B |
| Social post publishing | Every minute | 9C |
| Email client sync (Outlook/Gmail) | Every 15 min | 9E |
| Usage reporting to Stripe | End of billing period | 3B |
| Deadline reminder check | Daily | 6D |
