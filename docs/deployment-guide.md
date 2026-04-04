# Deployment Guide — RealPlatform

## Prerequisites

- Node.js 18+ installed
- Vercel account with CLI (`npm i -g vercel`)
- Convex account with CLI (`npm i -g convex`)
- GitHub repository connected to Vercel
- All environment variables configured (see below)

---

## Environment Variables

Set these in both Vercel (for the Next.js app) and Convex (for server functions):

### Vercel Environment Variables
```
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
CLERK_SECRET_KEY
CLERK_WEBHOOK_SECRET
NEXT_PUBLIC_CONVEX_URL
STRIPE_SECRET_KEY
STRIPE_WEBHOOK_SECRET
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
RESEND_API_KEY
RESEND_WEBHOOK_SECRET
TWILIO_ACCOUNT_SID
TWILIO_AUTH_TOKEN
CLOUDFLARE_API_TOKEN
CLOUDFLARE_ZONE_ID
NEXT_PUBLIC_MAPBOX_TOKEN
NEXT_PUBLIC_SENTRY_DSN
SENTRY_AUTH_TOKEN
```

### Convex Environment Variables
```
CLERK_SECRET_KEY
STRIPE_SECRET_KEY
STRIPE_WEBHOOK_SECRET
RESEND_API_KEY
TWILIO_ACCOUNT_SID
TWILIO_AUTH_TOKEN
CLOUDFLARE_API_TOKEN
CLOUDFLARE_ZONE_ID
MLS_API_ENDPOINT
MLS_CLIENT_ID
MLS_CLIENT_SECRET
ZEROBOUNCE_API_KEY
NUMVERIFY_API_KEY
```

Set Convex env vars via:
```bash
npx convex env set VARIABLE_NAME value
```

---

## Initial Deployment

### 1. Deploy Convex Backend

```bash
# Login to Convex
npx convex login

# Deploy schema and functions
npx convex deploy
```

This creates the database tables, indexes, and deploys all server functions and cron jobs.

### 2. Deploy Next.js to Vercel

```bash
# Login to Vercel
vercel login

# Deploy (first time — will prompt for project setup)
vercel --prod
```

Or connect your GitHub repo to Vercel for automatic deployments on push to `main`.

### 3. Configure Webhooks

After deployment, register webhook URLs with each service:

| Service | Webhook URL | Notes |
|---------|------------|-------|
| Stripe | `https://your-convex-url/stripe-webhook` | Configure in Stripe Dashboard → Webhooks |
| Clerk | `https://your-convex-url/clerk-webhook` | Configure in Clerk Dashboard → Webhooks |
| Resend | `https://your-convex-url/resend-webhook` | Configure in Resend Dashboard → Webhooks |
| Twilio | `https://your-convex-url/twilio-webhook` | Configure per phone number in Twilio Console |

### 4. Configure Cloudflare for SaaS

1. Add your zone to Cloudflare
2. Enable Cloudflare for SaaS on the zone
3. Set the fallback origin to your Vercel deployment URL
4. The platform handles custom hostname creation via the Cloudflare API

### 5. Configure Clerk

1. Create a Clerk application
2. Enable Organizations feature
3. Configure roles: `admin`, `agent`, `member`
4. Set up webhook for user/org sync events
5. Configure sign-in/sign-up URLs to point to your deployment

### 6. Configure Stripe

1. Create products and prices matching `SUBSCRIPTION_TIERS` in `src/lib/constants.ts`
2. Update `STRIPE_PRICES` constants with actual Stripe Price IDs
3. Configure customer portal settings
4. Set up webhook endpoint

---

## Updating / Redeploying

### Code Changes (Next.js)
```bash
git push origin main
# Vercel auto-deploys from main branch
```

### Convex Schema or Function Changes
```bash
npx convex deploy
```

### Both
```bash
npx convex deploy && git push origin main
```

---

## Rollback Procedures

### Next.js Rollback
```bash
# List recent deployments
vercel ls

# Promote a previous deployment to production
vercel promote <deployment-url>
```

### Convex Rollback
Convex does not support automatic rollback. To rollback:
1. Revert the Git commit
2. Run `npx convex deploy` with the reverted code
3. For data issues, contact Convex support for point-in-time recovery

---

## Monitoring

### Sentry
- Error tracking configured via `NEXT_PUBLIC_SENTRY_DSN`
- Monitor for new errors after each deployment
- Set up alerts for error rate spikes

### Vercel Analytics
- Enabled automatically on Vercel Pro plans
- Monitor Core Web Vitals, page load times, and serverless function performance

### Convex Dashboard
- Monitor function execution times, database size, and bandwidth
- Check cron job execution status
- Review error logs for failed mutations

---

## Production Checklist

- [ ] All environment variables set in Vercel and Convex
- [ ] Stripe products/prices created and IDs updated in constants
- [ ] Clerk application configured with organizations and roles
- [ ] Webhook endpoints registered and verified for all services
- [ ] Cloudflare zone configured for custom domains
- [ ] MLS API credentials obtained and tested
- [ ] Twilio account configured with 10DLC registration
- [ ] Resend sending domain verified
- [ ] Sentry project created and DSN configured
- [ ] DNS configured for app.realplatform.com, www.realplatform.com
- [ ] Legal pages (Terms, Privacy) reviewed by counsel
- [ ] SSL certificates provisioned for all domains
- [ ] Rate limiting verified on public endpoints
- [ ] Multi-tenant isolation verified with test data
- [ ] Backup/export strategy tested
