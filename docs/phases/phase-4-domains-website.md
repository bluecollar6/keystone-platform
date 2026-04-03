# Phase 4: Domain Routing & Agent Website

**Priority:** P1
**Estimated effort:** 2 weeks
**Dependencies:** Phase 1, Phase 3 (feature gating for custom domain tier restriction)

## Objective

Every agent gets a branded website on their subdomain immediately. Team/Brokerage agents can add a custom domain. The website includes homepage, about, community pages, contact form with lead capture, and optional blog. Email sending domain can be configured for custom "from" addresses.

## Tasks

### 4A: Subdomain Routing
- [ ] Wildcard subdomain config on Vercel (`*.realplatform.com`)
- [ ] DNS: wildcard CNAME record pointing to Vercel
- [ ] Next.js middleware to resolve subdomain:
  - Parse hostname, extract subdomain
  - Skip known subdomains: www, app, admin, api
  - Query Convex for matching org → set org context in request headers/cookies
  - Not found → 404 or redirect to marketing site
- [ ] Subdomain selection during onboarding:
  - Input with real-time availability check
  - Alphanumeric + hyphens, 3-63 chars
  - Preview: "Your site: {subdomain}.realplatform.com"

### 4B: Custom Domain Support (Cloudflare for SaaS)
- [ ] Cloudflare API integration (`/lib/cloudflare.ts`):
  - Create Custom Hostname, check verification status, delete hostname
- [ ] Domain setup flow (Settings > Domain):
  - Gated to Team/Brokerage (or Solo add-on)
  - Agent enters domain → system creates Cloudflare Custom Hostname
  - Display CNAME record with copy-to-clipboard
  - "Verify" button checks DNS propagation via Cloudflare API
  - Status: "Waiting for DNS..." / "Verified!" / "Error"
  - On verified: SSL auto-provisioned, `customDomainVerified = true`
- [ ] Middleware update: check custom domain before subdomain matching

### 4C: Agent Website Builder
**Branding (Settings > Website > Branding):**
- [ ] Logo upload, primary/secondary color pickers, agent photo upload, bio (rich text), license number, brokerage name
- [ ] Live preview panel

**Homepage (Settings > Website > Homepage):**
- [ ] Hero image, headline, subheadline
- [ ] Featured communities multi-select
- [ ] Testimonials: add/edit/remove (name, text, optional photo)

**Pages:**
- [ ] About page: rich text content editor
- [ ] Community pages: per-neighborhood with auto-filtered listings
- [ ] Contact page: configurable lead capture form
- [ ] Custom pages: slug, title, content

**Blog:**
- [ ] Enable/disable toggle
- [ ] Post editor: title, auto-slug, rich text content, featured image, publish/draft toggle
- [ ] Published posts at /blog and /blog/{slug}

**SEO:**
- [ ] Per-page: title tag, meta description, OG image
- [ ] Smart defaults from agent info

### 4D: Website Templates (Portal Routes)
- [ ] **Homepage**: hero section with search bar, featured listings grid, community highlights, testimonial carousel, agent bio, contact CTA, footer
- [ ] **About page**: agent photo, name, credentials, bio, brokerage info, contact CTA
- [ ] **Community pages**: description, auto-filtered listing grid
- [ ] **Contact page**: lead capture form → create contact (source = "Website") + notify agent
- [ ] **Blog**: post list with excerpts, post detail with full content, SEO meta tags
- [ ] All templates responsive (mobile-first), all use agent branding

### 4E: Email Domain Configuration
- [ ] Resend domain setup in Settings > Domain
- [ ] Generate and display DNS records: SPF, DKIM, DMARC with copy-to-clipboard
- [ ] "Verify" button → Resend API check → `resendDomainVerified = true`
- [ ] Email sending: use agent domain if verified, fallback to `{agentname}@mail.realplatform.com`

## Acceptance Criteria
- [ ] Subdomain routing resolves correct org and loads branding
- [ ] Unknown subdomains → 404 or redirect
- [ ] Custom domain: add, get DNS instructions, verify, site loads on custom domain
- [ ] Cloudflare Custom Hostname created via API with auto-SSL
- [ ] Middleware prioritizes custom domain over subdomain matching
- [ ] Website builder: branding changes reflected on portal in real time
- [ ] Homepage renders with all sections (hero, listings, communities, testimonials)
- [ ] Contact form creates contact and notifies agent
- [ ] Blog posts: create, publish, display on website with SEO
- [ ] Email domain: add, verify, emails send from custom domain (or fallback)
- [ ] All pages mobile-responsive
