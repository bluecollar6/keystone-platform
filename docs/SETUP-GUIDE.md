# Setup Guide — Getting Claude Code to Build This

## Overview

This guide walks you through the one-time setup steps that require human action (creating accounts, getting API keys). Once these are done, Claude Code can build the entire platform autonomously by working through the GitHub Issues in order.

## Step 1: Create the GitHub Repo

Make sure you have the [GitHub CLI](https://cli.github.com/) installed and authenticated (`gh auth login`).

```bash
cd keystone-platform   # the folder you downloaded
chmod +x setup-repo.sh
./setup-repo.sh
```

This creates the private repo at `github.com/jamesvgibbs/keystone-platform`, pushes the initial structure, and creates 11 GitHub Issues (one per phase).

## Step 2: Create Service Accounts

You need accounts with the following services. Most have free tiers that work for development.

### Required for Phase 0-1 (start here)

| Service | Sign Up | What You Need | Free Tier? |
|---------|---------|---------------|------------|
| **Clerk** | [clerk.com](https://clerk.com) | Publishable key, secret key, webhook secret | Yes (10k MAU) |
| **Convex** | [convex.dev](https://convex.dev) | Project URL, deploy key | Yes (generous) |
| **Vercel** | [vercel.com](https://vercel.com) | Link project via CLI | Yes (hobby) |

### Required for Phase 2 (communications)

| Service | Sign Up | What You Need |
|---------|---------|---------------|
| **Resend** | [resend.com](https://resend.com) | API key, webhook secret |
| **Twilio** | [twilio.com](https://twilio.com) | Account SID, auth token |

### Required for Phase 3 (billing)

| Service | Sign Up | What You Need |
|---------|---------|---------------|
| **Stripe** | [stripe.com](https://stripe.com) | Secret key, publishable key, webhook secret |

### Required for Phase 4 (domains)

| Service | Sign Up | What You Need |
|---------|---------|---------------|
| **Cloudflare** | [cloudflare.com](https://cloudflare.com) | API token, zone ID (for SaaS custom domains) |

### Required for Phase 5 (property search)

| Service | Sign Up | What You Need |
|---------|---------|---------------|
| **FGCMLS** | Contact directly | RESO Web API endpoint, client ID, client secret |
| **Mapbox** | [mapbox.com](https://mapbox.com) | Access token |

### Required for Phase 9 (advanced integrations)

| Service | Sign Up | What You Need |
|---------|---------|---------------|
| **ZeroBounce** | [zerobounce.net](https://zerobounce.net) | API key (email verification) |
| **NumVerify** | [numverify.com](https://numverify.com) | API key (phone verification) |
| **Google Cloud** | [console.cloud.google.com](https://console.cloud.google.com) | OAuth client ID/secret (Calendar API) |
| **Microsoft Azure** | [portal.azure.com](https://portal.azure.com) | App client ID/secret (Graph API for Outlook) |
| **Meta Developers** | [developers.facebook.com](https://developers.facebook.com) | App ID/secret (Facebook/Instagram posting) |
| **LinkedIn Developers** | [developer.linkedin.com](https://developer.linkedin.com) | Client ID/secret |

### Recommended from the start

| Service | Sign Up | What You Need |
|---------|---------|---------------|
| **Sentry** | [sentry.io](https://sentry.io) | DSN, auth token |

## Step 3: Fill in Environment Variables

Copy `.env.local.example` to `.env.local` and fill in the credentials as you create each account:

```bash
cp .env.local.example .env.local
```

You don't need ALL credentials upfront. Fill them in phase by phase:
- Phase 0-1: Clerk + Convex + Vercel
- Phase 2: + Resend + Twilio
- Phase 3: + Stripe
- Phase 4: + Cloudflare
- Phase 5: + FGCMLS + Mapbox
- Phase 9: + everything else

## Step 4: Point Claude Code at the Repo

Clone the repo and open it in Claude Code:

```bash
git clone git@github.com:jamesvgibbs/keystone-platform.git
cd keystone-platform
claude
```

Then give Claude Code this prompt:

---

**Prompt to give Claude Code:**

> Read CLAUDE.md to understand the full project context. Then read the GitHub Issue for Phase 0 (`gh issue view 1`). Complete Phase 0 fully, commit your work, then move to Phase 1 (`gh issue view 2`), and so on through all 11 phases.
>
> For each phase:
> 1. Read the issue spec carefully
> 2. Implement everything in the tasks list
> 3. Run through the acceptance criteria to verify
> 4. Commit with a descriptive message
> 5. Close the issue (`gh issue close N`)
> 6. Move to the next phase
>
> If you hit a blocker that requires human action (API keys, external account setup, MLS vendor agreement), document it clearly and move on to the next phase that doesn't depend on it.
>
> Use the tech stack specified in CLAUDE.md. Do not substitute technologies.

---

## Step 5: Monitor Progress

As Claude Code works, you can check progress:

```bash
# See which issues are open/closed
gh issue list

# See recent commits
git log --oneline -20

# Check the current state
git diff --stat
```

## Critical Human-Action Items

These things **cannot** be done by Claude Code and need you:

1. **FGCMLS MLS Access** (blocks Phase 5): Contact FGCMLS to get RESO Web API vendor access. This may require a vendor agreement and board approval. Start this process early — it can take weeks.

2. **Twilio 10DLC Registration** (affects Phase 2 SMS): Business SMS in the US requires 10DLC registration. The approval process takes 1-4 weeks. Start early.

3. **Domain Registration**: Register your platform domain (e.g., `realplatform.com`) and configure DNS.

4. **Beta Testers**: Line up 2-3 real estate agents for beta testing after Milestone 1 (Phases 1-3).

5. **Legal Documents**: Privacy policy, terms of service, TCPA compliance docs need legal review.

6. **Product Name**: Decide on the final product name. Claude Code will use "RealPlatform" as a placeholder — it's stored in a single constant (`PLATFORM_NAME`) for easy global replacement.
