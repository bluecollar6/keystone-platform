# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Real-estate agents managing relationships, leads, transactions, and client communication. The existing application also supports teams, brokerage organizations, platform administrators, and clients using agent-branded portals. Which business segment should lead the commercial launch remains undecided.

## Product Purpose

Bring an agent's contact records, households, mailing addresses, follow-up work, transactions, marketing, and client-facing experience into one organization-scoped workspace. Users should complete ordinary work easily and trust that their information is preserved and actions have actually succeeded.

## Positioning

The repository describes an agent-branded real-estate workspace with a CRM and client portal. This is product intent, not evidence that every integration is launch-ready. The primary competitive differentiator remains an open decision.

## Operating Context

Agents work in a browser on desktop and mobile. Existing contact lists may arrive as CSV or Excel workbooks from another system. A demonstrated workflow starts with roughly 170 SOI contacts and may expand to non-SOI contacts later. Import review must preserve household information, both mailing addresses, and additional family/contact details, and make duplicate handling explicit. SOI is a chosen classification, not inferred marketing consent.

## Capabilities and Constraints

- Preserve existing product workflows, organization isolation, role permissions, authentication, contact data, and duplicate-safe imports during design changes.
- Existing implementation: Next.js App Router, React, Convex, Clerk, Tailwind, and shared UI primitives. Preserve this stack for the redesign.
- Distinguish working capabilities from intended or unfinished integrations. See `docs/security-release-review.md` for current release limits; do not advertise unavailable providers as connected or functioning.
- Save and send are separate actions. Importing contacts must not silently send communications or enroll them in campaigns.
- A fresh redesign may replace the current interface's visual identity. It must retain product truth and working behavior.

## Brand Commitments

The product is named Estate Vision (`PLATFORM_NAME` in `src/lib/constants.ts`). On 2026-12-07 the owner asked for the whole site to look like a luxury, high-end product, with the palette completed from the logo and the logo added. That request replaced the earlier Meridian look (white, sage, sans-only) and its rule against cream and gold. The current system is **Heritage**, recorded in `DESIGN.md`: ivory paper, forest ink, gold detail, Marcellus titles.

The logo is the owner's own artwork (originals in `~/Desktop/Estate Vision logo/`); the versions the site uses are in `public/brand/`. The originals carry a "Property Films" line from the earlier video product; the site uses the wordmark without it. Whether a new line belongs under the wordmark is the owner's call.

The redesign changes appearance only. Workflows, wording on controls, navigation scope and the save/send separation are unchanged. No commercial positioning or marketing claims have been approved.

## Evidence on Hand

- Existing application routes and working local dashboard, CRM, import, and settings flows.
- `docs/security-release-review.md`, `docs/react-best-practices-audit.md`, and `docs/deployment-guide.md` record implementation evidence and release limitations.
- A private contact workbook demonstrates 169 records and 23 source columns. Keep its contents outside repository fixtures, public prototypes, and design artifacts.
- Use clearly labeled synthetic records for design concepts. Do not invent customers, testimonials, performance claims, or provider acceptance.

## Product Principles

1. Put the user's next useful action ahead of decoration.
2. Make dense contact and transaction information readable without hiding essential context.
3. Protect trust through clear status, accurate errors, and safe recovery.
4. Preserve data and working behavior as the visual system changes.
5. Keep professional presentation and minimalism compatible with discoverability and accessibility.

## Open Decisions

Commercial launch segment, final name, competitive differentiation, and any formal accessibility standard beyond accessible implementation practice are not yet confirmed. The standing image-first/code-first preference for future marketing surfaces is unset; app concepts are code-first for this request.
