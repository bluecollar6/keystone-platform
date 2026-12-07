# Estate Vision feature inventory (state on disk, 2026-12-06)

Method and limits, for the writer:

- Read-only code and document inventory of `/Users/colin/orca/workspaces/keystone-platform/murging` (branch `murging`, uncommitted changes included). All paths below are relative to that folder. Nothing was run: no app, no tests, no backend calls. "WORKING" therefore means "the screen and the backend function exist and are joined, and the screen is reachable with the on-disk settings", not "seen working in a browser".
- **One switch decides most states.** `NEXT_PUBLIC_ENABLE_DEVELOPMENT_FEATURES=false` in `.env.local` (line 109). With it off, `src/lib/feature-readiness.ts` allows only these agent screens: Today, Properties (list and one property), Contacts (list, one contact, import), Content, Tasks, Personalize, Settings overview, Settings > Tags, Onboarding. Every other dashboard screen, the whole client-facing site (`/portal`), `/qr`, `/admin`, `/features` and `/pricing` return 404 (`src/proxy.ts` lines 94-99). Those screens are marked **PARTIAL (built, hidden)** below.
- State labels: **WORKING**, **PARTIAL**, **PLANNED**, **DECIDED AGAINST** as asked. Two extra labels where none of the four is true: **ABSENT** (no code and on no list) and **REMOVED**.
- The same environment has no production deployment, no Stripe prices, no Resend account, no Twilio account and no MLS feed (see `docs/estate-vision-todo.md` "Before real customers" and "Needs Colin"; `docs/security-release-review.md` "Remaining production requirements"). No customer is using the product.

## 1. What is the product's shape and positioning?

### Takeaway
Estate Vision is an old multi-tenant agent CRM (the "Keystone" plan: CRM, branded site, IDX search, deals, drip email, texting) that has been re-pointed at one idea: the property is the spine, each property moves through six stages, and each stage offers a short list of finished, checkable marketing work that AI drafts, the agent approves, and that shows its price before any spend. Only the property, contact, task and personalisation screens are switched on; most of the classic CRM is built but hidden, and several parts depend on outside accounts that do not exist yet.

### Cited Findings
- Product name is "Estate Vision" in code (`PLATFORM_NAME`) — `src/lib/constants.ts` line 1. `CLAUDE.md`, `PRODUCT.md` and `docs/api-reference.md` still say "RealPlatform"; they are out of date. `PRODUCT.md` also says "the primary competitive differentiator remains an open decision"; the later documents below supersede it.
- The rules every feature follows: "AI drafts, a person approves, and the price is shown before anything costs money"; drafts must sound like the agent; every exported ad carries the brokerage's licensed name; marketing tools touch only the agent's own listings; no text without recorded consent; cancelling never deletes a broker's records (five-year duty) — `docs/product/build-and-dont-build.md` lines 121-128.
- Six property stages: Win the listing, Prep, Marketing, Live, Under contract, Closed. The code comment states the intent: "the agent never picks from a menu of twenty tools. They open a property, and the stage it is in decides the short list of things worth doing next" — `convex/lib/propertyStages.ts` lines 1-40.
- Menu shown to an agent today (switch off): Today, Properties, Contacts, Content, Tasks, Personalize, Settings — `src/lib/navigation.ts` lines 6-17 filtered by `src/lib/feature-readiness.ts` lines 7-18. "Transactions" is in the menu list but filtered out because its route is not in the ready list. The agreed menu was Today / Properties / Contacts; whether Tasks stays is an open decision — `docs/estate-vision-todo.md` lines 213 and 325.
- The owner has not yet decided which hidden screens agents should see: "Deals, templates, campaigns, newsletters and billing are built but switched off for everyone" — `docs/estate-vision-todo.md` line 320.
- Standing rule: "Think through every place an agent could get stuck, and solve it in the product"; a feature is not done until it takes every form of input, captures everything the source offers and says plainly what was not found — `docs/estate-vision-todo.md` lines 42-44.
- Pricing in code is unchanged from the old plan: Solo $49/mo ($490/yr), Team $99 + $29/seat, Brokerage $249 + $19/seat; text and email monthly limits 500/5,000, 1,500/15,000, 5,000/50,000 — `src/lib/constants.ts` lines 3-25. Whether those limits still apply is an open decision — `docs/estate-vision-todo.md` line 319.
- Geographic focus is Southwest Florida (Fort Myers, Naples, Cape Coral); the build list has eight Florida-specific tools — `docs/product/build-and-dont-build.md` lines 54-65.
- AI provider: Anthropic SDK, model id `claude-opus-5-5`, in `convex/propertyAssistantActions.ts` lines 3 and 29 and `convex/designActions.ts`. Video is made by a separate "video maker" app reached at `VIDEO_MAKER_URL` — `convex/lib/videoWorker.ts` lines 20-21.

### Inferences
- Against Follow Up Boss, BoldTrail, Lofty, Sierra, Real Geeks and CINC, Estate Vision is not a lead-generation or lead-conversion system. Its visible product is listing marketing for an agent's own listings plus a plain contact list. A fair one-line description is "listing launch kit with a light CRM attached", not "CRM with marketing add-ons".
- The hidden half of the codebase is a conventional mid-2020s CRM skeleton (drip email, newsletters, deals, QR, portal). It gives a head start on parity features but none of it is proven with real providers.

### Gaps
- No document states a target customer count, launch date or go-to-market plan. `PRODUCT.md` lists launch segment as undecided.
- The app was not run, so reachability is inferred from the route gate and imports.

## 2. Standard CRM capabilities: what exists and in what state?

### Takeaway
Shown and joined up today: contacts with households, tags, notes, CSV/Excel import, tasks, and properties linked to a seller. Built but hidden: one-off email, drip campaigns, newsletters, templates, deals with checklists, QR codes, showings, team invites, billing, the client website and search. Mocked or missing an outside account: texting, MLS data, Gmail/Outlook sync, social publishing, county records. Absent entirely: dialer, lead routing, lead-source connectors (Zillow, Realtor.com), Zapier or public API, contact pipeline stages, reporting dashboards, a native mobile app.

### Cited Findings

Contacts
- **WORKING** — Contact records with primary and spouse name, phones, emails, two mailing addresses, source, tags, notes, unsubscribed flag, soft delete — `convex/schema.ts` lines 246-290; create/update/remove/list in `convex/contacts.ts`; screens `src/components/dashboard/contact-workspace.tsx`, `contact-details.tsx`, `contact-form.tsx`.
- **WORKING** — Tag filter, unsubscribed filter, coloured tags, sort by name / date added / last contact — `docs/estate-vision-todo.md` line 239; `src/components/dashboard/contact-workspace.tsx` lines 205-210. Tag rename and delete under Settings > Tags (`convex/tags.ts`, route in ready list).
- **WORKING** — CSV and Excel import with column mapping, preview, duplicate skip, batch tag; recognises the column names Follow Up Boss, kvCORE and Google Contacts export. Tested on one real 169-row workbook; not yet tested on a real export from those three tools — `docs/security-release-review.md` "Jennifer's import"; `docs/estate-vision-todo.md` lines 33-34; `convex/contactImport.ts`, `src/lib/contact-import.ts`.
- **WORKING** — Notes and follow-up tasks from the contact page (`communicationLog.addNote`, `tasksCrud.create`) — `src/components/dashboard/contact-details.tsx` lines 158-163. A seller's properties show on the contact page (`properties.forContact`) — `docs/estate-vision-todo.md` line 216.
- **PARTIAL (built, hidden)** — Contact tabs for Timeline, Activity, Transactions, Documents; behavioural score; email and phone verification badges; the "Communication" block with Send email; unsubscribe toggle. All wrapped in `developmentFeaturesEnabled` — `src/components/dashboard/contact-details.tsx` lines 337, 390, 409, 594, 697.
- Known defects on the to-do list: contact list stops at 500 people; "Last contact" date never updates when an email, text or call is logged — `docs/estate-vision-todo.md` lines 252-253.
- **ABSENT** — Contact stage/status field (lead, nurture, active, past client) and any contact pipeline or board. The schema has tags and `source` only — `convex/schema.ts` lines 246-290.
- **ABSENT** — Assigned-agent field on a contact; no ownership or per-agent visibility — same lines.

Lead capture and routing
- **PARTIAL (built, hidden)** — Website contact form and open house sign-in create contacts, with Turnstile challenge, rate limits and honeypot-style checks — `convex/portalData.ts` (`submitContactForm`), `convex/openHouse.ts` (`register`), `docs/security-release-review.md` "Public forms". Unreachable today because `/portal` and `/qr` are 404 with the switch off — `src/proxy.ts` lines 94-99.
- **ABSENT** — Lead routing (round robin, rules, first to claim). The only trace is a plan-gate label, "Lead Routing ... Available on Team and Brokerage plans" — `src/lib/feature-gates.ts` lines 39-44; `docs/phases/phase-3-billing.md` line 51. No routing code in `convex/`.
- **ABSENT** — Lead-source connectors (Zillow, Realtor.com, Facebook lead ads, email parsing). No code. Contact `source` values are website, openHouse, referral, socialMedia, manual, other — `convex/schema.ts` lines 267-276.
- **DECIDED AGAINST** — Instant AI reply to new leads ("Agents reject it; consent risk"); importing bought lists — `docs/product/build-and-dont-build.md` lines 99, 116.

Pipelines and deal stages
- **WORKING** — Property pipeline: six fixed stages with a per-stage checklist, some steps ticking themselves from data — `convex/lib/propertyStages.ts`; `convex/properties.ts` (`setStage`, `setStepDone`); `src/components/dashboard/property-workspace.tsx`. Listing side only; there is no buyer-side pipeline.
- **PLANNED** — Agent's own checklist per stage (add, remove, reorder) — `docs/estate-vision-todo.md` line 76.

Tasks
- **WORKING** — Tasks with due dates, links to a contact and a property, due-date filters (overdue, today, next 7 days, no date) — `convex/tasksCrud.ts`; `src/app/(dashboard)/dashboard/tasks/page.tsx`; `docs/estate-vision-todo.md` line 242. Linking a task to a transaction is hidden (tasks page line 696).
- **WORKING** — Today screen: tasks due within seven days plus the next step on each property, and four "Getting set up" steps for a new workspace — `convex/properties.ts` line 206 (`today`); `src/components/dashboard/test-workspace-home.tsx`; `docs/estate-vision-todo.md` lines 11, 217. The fuller dashboard (showings today, pending deal value, new leads, hot leads, recent activity; `convex/dashboardStats.ts`) is the hidden variant — `src/app/(dashboard)/dashboard/page.tsx` line 564.
- **PLANNED** — Daily "what needs you" list with each item already drafted (build-first item 6) — `docs/product/build-and-dont-build.md` line 50.

Email
- **PARTIAL (built, hidden; no provider account)** — One-off email to a contact via Resend (`convex/communicationActions.ts` `sendEmail`, `src/components/dashboard/email-compose-modal.tsx`), email templates with merge fields and live preview (`convex/templates.ts`, `/dashboard/templates`), newsletters with scheduling (`convex/newsletters.ts`, `newsletterActions.ts`, cron every 5 minutes in `convex/crons.ts`). A Resend account does not exist yet — `docs/estate-vision-todo.md` lines 130, 313.
- Known defects: failed emails are probably recorded as sent; no unsubscribe link or postal-address footer on marketing email ("Needed before any campaign or newsletter is sent"); newsletters lack name merge, open/click recording and a proper editor — `docs/estate-vision-todo.md` lines 251, 254, 256.
- **PARTIAL (mock)** — Gmail and Outlook two-way sync: connection settings and a 15-minute cron exist, but `src/lib/gmail.ts` and `src/lib/microsoft-graph.ts` return mock tokens and messages, and `convex/emailSyncActions.ts` line 29 throws "Email synchronization is not configured" unless demo tools are on. Whether to connect them at all is an open owner decision — `docs/estate-vision-todo.md` line 317.

Texting and consent
- **WORKING (records only)** — Consent records: an unticked optional box on the contact form and open house sign-in stores the exact words shown; one row per grant or withdrawal, never edited; STOP or the agent withdraws it — `convex/schema.ts` lines 299-316; `convex/consent.ts`; `src/components/dashboard/contact-texting-consent.tsx` (shown on the contact page, `contact-details.tsx` line 617); `docs/product/build-and-dont-build.md` line 16.
- **PARTIAL** — Sending a text: `convex/smsActions.ts` `sendSMS` refuses without recorded consent and an approved carrier registration (line 40-42), then needs a Twilio sub-account. `src/components/dashboard/sms-compose-panel.tsx` is not imported by any screen. No Twilio account exists — `docs/product/build-and-dont-build.md` line 18. Net: no text can be sent.
- **PARTIAL (built, hidden)** — Carrier (10DLC) registration form: collects and checks the application and keeps texting off until approved; sending it to carriers is not wired (`convex/smsRegistration.ts` lines 12-13). The form lives at Settings > Texting and in onboarding, both hidden with the switch off (`/dashboard/settings/texting` is not in the ready list; onboarding shows only the "welcome" step, `src/app/(dashboard)/dashboard/onboarding/page.tsx` lines 63-65).
- **PLANNED** — Consent link for existing clients; consent box on the client register page; sending hours 8 a.m. to 8 p.m. recipient time and a cap of three texts a day; fix for incoming texts filed under another agent's contact — `docs/estate-vision-todo.md` lines 250, 282-285.
- **DECIDED AGAINST** — Texting or auto-dialling expired, withdrawn or FSBO lists — `docs/product/build-and-dont-build.md` line 99.

Drip campaigns / action plans
- **PARTIAL (built, hidden; email only)** — Campaigns with steps, enrol / pause / resume / cancel, enrol by tag, daily processor — `convex/campaigns.ts`, `convex/enrollments.ts`, `convex/dripProcessorActions.ts`, `/dashboard/campaigns`. Text steps are disabled in the screen ("Text (not available yet)", campaigns page line 131). To-do: turning a campaign off must stop its sends; enrol from the contact page; edit after creation — `docs/estate-vision-todo.md` lines 243, 255.

Phone and calling
- **PARTIAL (built, hidden)** — Manual call log entry on the contact timeline (`convex/communicationLog.ts` `logCall`, used in `src/components/dashboard/communication-timeline.tsx` line 66).
- **ABSENT** — Dialer, click-to-call, call recording, power dialer. No code.
- **DECIDED AGAINST** — AI voice calls, cloned-voice voicemail, voicemail drops; call or meeting recorders and note-takers — `docs/product/build-and-dont-build.md` lines 98, 119.

IDX search and agent website
- **PARTIAL (built, hidden, sample data)** — Agent-branded site: home, about, contact, blog, listing search, listing page, client register and account, favourites, showing requests — `src/app/(portal)/portal/*`. Listings are sample Southwest Florida records: `src/lib/mls.ts` line 156 exports `MockMLSProvider`; search and listing pages show "Live MLS Data Coming Soon" banners (`portal/search/page.tsx` line 116, `portal/listings/[id]/page.tsx` line 143). The whole site is 404 with the switch off.
- **PARTIAL (built, hidden)** — Website settings (branding, homepage text, blog toggle) and custom domain with Cloudflare/Resend verification — `convex/websiteSettings.ts`, `convex/domains.ts`, `convex/domainActions.ts` (line 21 throws "Domain hosting is not configured" without keys). `src/components/website/` is empty.
- **PLANNED / blocked** — Real MLS feed. Needs each customer's broker to sign with each local MLS; FGCMLS access is unconfirmed — `docs/product/build-and-dont-build.md` line 26; `docs/estate-vision-todo.md` lines 32, 300-307, 312, 328.
- **REMOVED** — Map view on search (never built; Mapbox terms require a separate paid real estate licence) — `docs/product/build-and-dont-build.md` line 37.
- To-do for the site: blog editor, search-engine titles, logo upload, contact form that alerts the agent — `docs/estate-vision-todo.md` line 264.

Saved searches and listing alerts
- **PARTIAL (built, hidden, sample data)** — Saved searches table and client account screen (`convex/searches.ts`, `portal/account/page.tsx`); daily new-listing alert cron (`convex/alertEngineActions.ts`), whose digest email is a TODO (line 67). Parked on purpose: "Other brokers' MLS listings, client search accounts, saved searches, listing alert emails ... need broker and MLS approval" — `docs/estate-vision-todo.md` line 270. The client register page "has no backend yet" — line 284.

Transaction management
- **PARTIAL (built, hidden)** — Deals (buyer / seller / dual; active, pending, closed, cancelled) with a checklist from a template, rename and reorder items, change closing date and shift open deadlines by the same days (agent confirms), timeline events, documents by pasted link — `convex/transactions.ts`, `convex/documents.ts`, `src/app/(dashboard)/dashboard/transactions/[id]/page.tsx`; `docs/estate-vision-todo.md` line 240. Not linked to a property: the "Open the transaction checklist" step is marked coming soon — `convex/lib/propertyStages.ts` lines 194-201.
- **PLANNED** — Deadline reminders, deadlines card on Today, month calendar; document upload and zip download; document record with versions and five-year retention; client-facing closing timeline page (build-next 9); signed contract in, dates out (build-later 20); offer comparison sheet (16) — `docs/estate-vision-todo.md` lines 257-258, 296-297; `docs/product/build-and-dont-build.md` lines 58, 72, 76.
- **DECIDED AGAINST** — Own e-signature or forms library; AI drafting contract clauses; holding deposit money or passing wiring instructions; brokerage back office and commission accounting — `docs/product/build-and-dont-build.md` lines 101-103, 114.

Team features and roles
- **PARTIAL** — Four roles in the data (owner, admin, agent, assistant) enforced on writes: assistants cannot write, settings need admin, billing needs owner — `convex/schema.ts` lines 223-232; `docs/security-release-review.md` "Tenant permissions". Team screen with invites through Clerk is built but hidden (`/dashboard/settings/team`, not in ready list).
- **ABSENT** — Per-agent contact ownership, shared versus private records, team inbox, agent leaderboards, accountability reports. "Shared pipelines" and "Brokerage reporting" exist only as plan-gate labels — `src/lib/feature-gates.ts` lines 45-57.
- **PLANNED** — Team details on shared listings; broker review trail and guardrails console (build-later 15, "thin evidence"); a report telling a team lead whom to coach — `docs/estate-vision-todo.md` line 53; `docs/product/build-and-dont-build.md` lines 71, 91.

Reporting and analytics
- **PARTIAL** — A Monday "weekly intelligence report" email to the workspace owner counting new contacts, hot leads, QR scans, upcoming deadlines, emails and texts sent — `convex/weeklyReport.ts` lines 122-129, `convex/weeklyReportActions.ts`. Depends on Resend, which is not set up. A Friday digest's email send is a TODO (`convex/alertEngineActions.ts` line 67).
- **PARTIAL (built, hidden)** — Platform admin screens for the owner: platform stats, organisation list, MLS connections, feature flags — `src/app/(admin)/admin/*`, `convex/adminApi.ts`.
- **ABSENT** — Agent-facing reports: lead source ROI, conversion, response time, pipeline value, agent activity. No screen.

Mobile
- **PARTIAL** — Responsive web only, with a collapsing mobile menu (`src/components/dashboard/mobile-navigation.tsx`); a service worker file exists (`public/sw.js`). "Click through the new screens signed in on a phone" is still to do — `docs/estate-vision-todo.md` line 214. Flyer preview may be blank on some phones — line 105.
- **ABSENT** — Native iOS or Android app. No such project in the repository; `package.json` has no React Native, Expo or Capacitor entry.

Integrations
- **PARTIAL (mock)** — Google Calendar (`src/lib/google-calendar.ts` is a two-line TODO), Gmail and Outlook (mock), Facebook / Instagram / LinkedIn publishing (`src/lib/social.ts` mock; `convex/socialActions.ts` line 37 throws unless demo tools on), Lee County property records (`src/lib/leepa.ts` mock data), email and phone verification via ZeroBounce / NumVerify (returns unknown without keys). `docs/security-release-review.md`: "MLS, social OAuth/publishing, and inbox sync contain unfinished provider implementations. Do not advertise these as functioning integrations."
- **ABSENT** — Zapier, outbound webhooks, public REST API. `docs/api-reference.md` line 7: "REST API access for Brokerage tier is planned"; no code. Inbound webhooks exist only for Clerk, Resend, Twilio and Stripe (`convex/http.ts`).
- **PLANNED, only if demand shows up** — Connector for the agent's own AI assistant; lender and title coordination page — `docs/product/build-and-dont-build.md` line 81.

Billing and plan tiers
- **PARTIAL (built, hidden; Stripe not connected)** — Stripe checkout, customer portal, webhook handling, trial expiry cron, plan selection screen — `convex/stripe.ts`, `convex/stripeActions.ts`, `convex/trialManager.ts`, `/dashboard/settings/billing`. `STRIPE_PRICES` are all empty strings (`src/lib/constants.ts` lines 34-42). "Stripe billing on Colin's Stripe account" is still to do — `docs/estate-vision-todo.md` line 223.
- **PLANNED** — Usage warnings at 80% and stop at 100%, holding Team features back from Solo, seat count at checkout, trial reminder, in-app receipts — `docs/estate-vision-todo.md` lines 260-261. Tier gating helper exists (`src/lib/feature-gates.ts`) but the limits are undecided.
- **DECIDED AGAINST** — Per-lead or per-closing fees ("looks like unlicensed brokerage in Florida. Keep a flat subscription"); lender- or title-paid subscriptions — `docs/product/build-and-dont-build.md` lines 105, 115.

Behavioural tracking of leads
- **PARTIAL (built, hidden, no live data source)** — Activity events (listing view, search, favourite, showing request, saved search, return visit, email open/click, open house visit, QR scan) scored on a 30-day window, "hot lead" threshold 15, alerts every 15 minutes — `convex/scoring.ts` lines 9-35; `convex/contactActivity.ts`; `convex/crons.ts`. The events come from the client site, which is hidden and runs on sample listings; the score is shown only with the switch on.
- Parked: "Lead scoring ('hot leads'): depends on client search accounts" — `docs/estate-vision-todo.md` line 273.
- **DECIDED AGAINST** — "Likely to sell" prediction scores ("expensive products with no proven accuracy") — `docs/product/build-and-dont-build.md` line 100.
- **PLANNED (legal)** — No third-party trackers before consent on agent sites, and a plain statement that viewing activity is shown to the agent — `docs/estate-vision-todo.md` line 290.

Other hidden screens from the old plan
- **PARTIAL (built, hidden)** — Audiences (segment export for Facebook/Google ads): "Today the export file is empty"; keep-or-remove is an open decision — `docs/estate-vision-todo.md` line 318. Notifications (`/dashboard/alerts`), Showings (`/dashboard/showings`; confirmation emails are TODOs in `convex/showings.ts` lines 42-43, 106), old Social scheduler (`/dashboard/social`, mock publishing), old Property flyers screen (`/dashboard/flyers`, "PDF generation coming soon"; to be retired, todo line 107).

### Inferences
- Measured against the ten named competitors, the visible CRM is thinner than every one of them, including Wise Agent and Cloze: no email or text from the product, no automation, no lead intake, no reporting. The honest comparison row for most CRM lines is "built but switched off and unproven" or "absent".
- The three largest structural gaps relative to lead-conversion CRMs (Follow Up Boss, Sierra, CINC, Real Geeks, Lofty, BoldTrail) are lead intake from paid sources, routing and speed-to-lead tooling (dialer, instant text), and a live IDX site. Two of those are ruled out or blocked by stated decisions (no instant AI reply, no dialling of bought lists, MLS approval per broker), so they are positioning choices as much as gaps.
- Contacts carry no stage and no owner. Any team or pipeline comparison fails at the data model, not only at the screen.

### Gaps
- Not verified in a browser. A hidden screen may be more or less complete than its code suggests; the to-do list says the six old-plan screen fixes were "tested with automated tests, not yet clicked through in a browser" (`docs/estate-vision-todo.md` lines 235-237, 245).
- `docs/phases/*.md` (the old phase specs) were not read in full; they describe intent, not state.
- The marketing pages (`src/app/(marketing)/features/page.tsx`) still list "IDX Property Search Portal", "Email & SMS Communication", "Drip Campaigns & Automation" and "Behavioral Intelligence & Alerts" as features. These pages are themselves hidden (`/features`, `/pricing` are 404 with the switch off) and should not be read as evidence of working features.

## 3. Listing-marketing and AI capabilities: what exists and in what state?

### Takeaway
This is the built, visible core: add a property by pasting a listing page or uploading a PDF or screenshot, have the assistant read each photo and draft the description, then make a flyer, social posts, picture posts, a promo video and reels from the approved words, with prices on the buttons and checks before export. Most of it has been exercised against tests or stand-ins rather than a real listing, the video maker runs only on the owner's Mac, and the open house QR, just-listed email and weekly seller report are not built into the property.

### Cited Findings

Property record and intake
- **WORKING** — Properties list, six stages, per-stage checklist, details, archive, seller link — `convex/properties.ts`; `src/components/dashboard/properties-list.tsx`, `property-workspace.tsx`; `docs/estate-vision-todo.md` line 10.
- **WORKING** — Listing import by paste or upload: paste the listing page text, or upload a PDF or screenshot (long screenshots are cut into pieces); the assistant captures stated facts and says what it could not find — `convex/propertyAssistantActions.ts` (`extractListing`), `src/components/dashboard/property-add-form.tsx` line 77; `docs/estate-vision-todo.md` lines 13-17. A pasted Zillow / Realtor.com / Redfin link yields the address only, free (`src/lib/listing-link.ts`). Real PDFs and long screenshots have not been tried against the real assistant (line 28).
- **WORKING** — Photos: upload, drag to reorder, remove; an optional tick box brings photos in from a pasted listing page ("it is my own listing and I have the rights"), tested on stand-in pages only — `convex/properties.ts` (`addPhotos`, `reorderPhotos`); `src/lib/listing-photos.ts`; `docs/estate-vision-todo.md` lines 14, 25, 215.
- **PLANNED** — Facts from a link or address alone (needs a paid property-data service or the MLS); county records fill-in (`src/lib/leepa.ts` is mock data); MLS number import (blocked on FGCMLS access); brand import from the agent's website; photographer's Dropbox/Drive link; forward-an-email intake; done-for-you setup — `docs/estate-vision-todo.md` lines 30-38.
- **DECIDED AGAINST** — Fetching a Zillow page automatically (terms forbid it); importing listings or photos from portals; rewriting other brokers' listings — `docs/estate-vision-todo.md` line 40; `docs/product/build-and-dont-build.md` line 107.

AI photo reading and description
- **WORKING** — The assistant reads each photo (room, fixed features) so "nothing gets invented later"; the agent can correct a reading — `convex/propertyAssistantActions.ts` (`readPhoto`), `convex/properties.ts` (`editPhotoReading`); `convex/lib/propertyStages.ts` lines 121-127.
- **WORKING** — Listing description drafted from facts and photo readings; nothing is used until approved; price shown first; $5 limit per property — `convex/propertyAssistantActions.ts` (`draftDescription`); `docs/estate-vision-todo.md` line 12. Measured cost about $0.03 per photo and $0.03 per draft (line 207). The first test "read accurate but dry"; tuning on a real 8-to-15 photo listing is still to do (line 206).
- **WORKING** — Writing style set once in Personalize: plain / warm / luxury, length, words never used, closing line, hashtags — `convex/personalize.ts`; `src/components/dashboard/personalize-form.tsx`; `docs/estate-vision-todo.md` lines 66-71. **PLANNED**: learn from the agent's edits, match past descriptions, Spanish (lines 68-73).

Flyers
- **WORKING** — Flyer editor on the property (Marketing stage): live page beside the controls, four layouts, choose and order photos, edit headline / description / bullets for this flyer only, toggle price, headshot and logo, open house banner, QR code from a pasted web address; free, made in the browser as a PDF; "use this layout for every new flyer" — `src/components/dashboard/property-flyer-editor.tsx`, `property-flyer-pdf.tsx`; `convex/propertyFlyer.ts`; `docs/estate-vision-todo.md` lines 91-95. Not yet tried with a real listing or printed (lines 92, 104).
- **WORKING** — Flyer wording check before download: blocks download when the brokerage name is missing (Florida rule 61J2-10.025), flags fair-housing wording and numbers that disagree with the property record; the agent ticks to go ahead and that decision is recorded — `convex/lib/adCheck.ts`; `convex/propertyFlyer.ts` (`acceptCheck`); `docs/estate-vision-todo.md` line 96. It is a phrase list, English only, not legally reviewed (line 97).

Social posts and "post check"
- **WORKING** — Written posts for Facebook, Instagram and a short post, for five occasions (just listed, open house, price change, under contract, sold), drawn from the approved description; tone, length, price on/off, emoji choices; "Why are you posting?" (Engage / Prompt / Inform); edit and save; type a change to one post for about $0.02 with undo; character counts per platform. Run once against the real assistant on a test house ($0.03 to write, $0.01 per change) — `convex/propertySocial.ts`; `convex/propertyAssistantActions.ts` (`draftSocialPosts`, `reviseSocialPost`); `src/components/dashboard/property-social-posts.tsx`; `docs/estate-vision-todo.md` lines 109-119. The agent copies and posts by hand.
- **WORKING (new, uncommitted)** — "A check before you post" on every post and on a reel's shots: free, computed on the page; checks the post against its purpose (ends with a question, one ask, price and bed/bath stated, first-line length, hashtags, links). "Advice only, nothing is blocked" — `src/lib/post-check.ts` lines 1-15; `src/components/dashboard/post-check-list.tsx`; used in `property-social-posts.tsx`, `property-reel-maker.tsx`, `property-flyer-editor.tsx`; `docs/estate-vision-todo.md` line 121. Note: this post check is about effectiveness, not compliance.
- **PLANNED** — The compliance wording check (brokerage name, fair housing, fact match) on picture posts, social posts and the description; a deeper assistant check for a few cents — `docs/estate-vision-todo.md` lines 98-99, 189, 288. Today only the flyer has it.
- **PARTIAL (mock) / parked** — Direct publishing to Facebook and Instagram: needs Meta approval; `src/lib/social.ts` is mock — `docs/estate-vision-todo.md` lines 128, 271.
- **DECIDED AGAINST** — AI-written testimonials; a buyer-facing chatbot with opinions on neighbourhoods, schools, safety or value — `docs/product/build-and-dont-build.md` lines 110-111. Social calendar is "only if demand shows up" (line 81).

Picture posts and design
- **WORKING** — Still picture posts for Facebook and Instagram in the agent's look: five occasions, square and 4:5, any property photo, free, drawn in the browser; the old price is never shown after a price change or sale — `src/components/dashboard/property-picture-posts.tsx`; `src/lib/picture-post.ts`; `docs/estate-vision-todo.md` line 183.
- **WORKING** — Personalize > Design: logo, headshot, two colours, five font styles, three picture layouts with a live sample; applied to flyers, picture posts and the QR sheet — `src/components/dashboard/personalize-design.tsx`; `docs/estate-vision-todo.md` lines 180, 184.
- **WORKING (assistant mocked in tests only)** — "Match the look of your old posts": the agent picks three to ten old posts, the assistant suggests colours, fonts and layout for about $0.15; colours are measured from the pictures; pictures are not kept. Not yet run with real posts — `convex/designActions.ts` (`learnLook`); `docs/estate-vision-todo.md` lines 181-182.

Promo video and reels
- **PARTIAL (works only while the owner's Mac is on; no real end-to-end run from a property page)** — Promo video per property made by the separate video maker: plan (about $3) then make (about $13), each price on its button; progress kept on the property; finished film and phone reels copied onto the property — `convex/propertyVideoActions.ts`, `convex/lib/videoWorker.ts`; `src/components/dashboard/property-video.tsx`; `docs/estate-vision-todo.md` lines 131-133. "The video maker only works while Colin's Mac is on. Before customers, it has to run on a server."
- **PARTIAL (same dependency)** — Film editor on the property: reorder scenes, leave photos out, rewrite a camera move, choose World Labs or Kling, remake a scene with price shown, pick another take, per-house rules, chat with an editor that says it is AI — `convex/propertyVideoStudioActions.ts`; `src/components/dashboard/property-video-studio.tsx`; `docs/estate-vision-todo.md` lines 135-138. Tested against a stand-in only; chat costs are not capped per property.
- **PARTIAL (same dependency)** — Reel maker: tick shots, suggested shots ranked by room with reasons, count follows the posting purpose (Engage 7, Prompt 5, Inform 9), pick one of four music tracks, "Film again" per shot with price — `convex/propertyReelActions.ts`; `src/components/dashboard/property-reel-maker.tsx`; `docs/estate-vision-todo.md` lines 116-122. Cannot change reel length or shot order (line 125). No property has a promo video yet, so it is covered by tests only (line 124).
- **PLANNED** — Voiceover; reel length choices, text looks, square and 4:5 versions, cover picture; automatic planning; servers and a queue; "ready" notification — `docs/estate-vision-todo.md` lines 123, 163-177. Music: silent export was chosen first but current reels may carry the video maker's own music; unresolved (lines 134, 324).
- **DECIDED AGAINST** — Trending audio or customer-uploaded commercial songs; photo edits that change the property (removing power lines, changing views, adding pools) — `docs/product/build-and-dont-build.md` lines 109, 112. Virtual staging is build-later item 17, "furniture only ... never a headline feature" (line 73).

Content overview
- **WORKING** — Content screen: every property with the status of its video, social posts and flyer, one click from each tool — `convex/content.ts`; `src/components/dashboard/content-list.tsx`; `docs/estate-vision-todo.md` line 148. Does not yet show the finished items themselves (line 149).

Open house QR
- **PARTIAL (built, hidden; not tied to a property)** — Standalone QR codes with scan counts and a printable sheet (`convex/qrcodes.ts`, `/dashboard/qrcodes`, `src/components/dashboard/qr-printable.tsx`); public sign-in page that creates a contact with optional texting consent (`src/app/(portal)/portal/open-house/[code]/page.tsx`, `convex/openHouse.ts`). Both hidden with the switch off.
- **PLANNED** — "Open house sign-in QR code tied to the property, visitors land in contacts" is marked coming soon in the Marketing checklist — `convex/lib/propertyStages.ts` lines 159-165; `docs/estate-vision-todo.md` lines 129, 193. Welcome email, phone matching and working without a QR code are to do (line 259). Ranked build-later 18 ("crowded with free tools").

Weekly seller report
- **PLANNED** — Build-first item 1: "Seller proof-of-work feed and weekly report ... Lead with showings, feedback and comparable sales." The "Seller update sent this week" step is marked coming soon — `docs/product/build-and-dont-build.md` line 45; `convex/lib/propertyStages.ts` lines 186-192; `docs/estate-vision-todo.md` lines 195, 200. Do not confuse with `convex/weeklyReport.ts`, which is an agent-facing stats email.

Launch kit as a whole
- **PARTIAL** — "Launch kit" is the Marketing stage of a property. Built pieces: flyer, social posts, picture posts, promo video, reels. Missing pieces: open house QR on the property, just-listed email (needs Resend), choosing which pieces are made for every listing — `docs/estate-vision-todo.md` lines 78, 89-130; `convex/lib/propertyStages.ts` lines 137-172. Stage tool map: Prep shows Photos and Description; Marketing shows Promo video, Social posts, Flyer; Live shows open house and price-change posts; Under contract and Closed show their posts — `src/components/dashboard/property-workspace.tsx` line 52; `convex/lib/propertyStages.ts` lines 407-408.
- **PLANNED** — Comparable sales review for Win the listing (coming soon; needs a property-data service) — `convex/lib/propertyStages.ts` lines 92-98; `docs/estate-vision-todo.md` line 192.

### Inferences
- The differentiators a writer can claim from code, not intent: (a) one property record feeds description, flyer, written posts, picture posts and video without retyping; (b) a price on every paid button and a per-property spend cap; (c) photo readings used as a fact base for the description; (d) a recorded brokerage-name / fair-housing / fact check on flyers; (e) recorded texting consent before any text can leave.
- Each of those is lightly proven. Repeated to-do lines say "try on a real listing". A comparison should describe them as built, not as customer-tested.
- The headline tool on the build list (weekly seller report) and the two launch-kit pieces that touch other people (open house sign-in, just-listed email) are not built. The product today produces assets the agent downloads or copies; it sends nothing to anyone.

### Gaps
- No real end-to-end video run from a property page has happened, so video quality and the true cost per listing are unverified (`docs/estate-vision-todo.md` lines 132, 157).
- The working tree has uncommitted edits to the social, reel, flyer and personalize files plus the new post-check files; these were read as current but have not been through a commit or (as far as the to-do list records) a browser click-through.

## 4. What is on the ranked build list and the do-not-build list, and why?

### Takeaway
The build list ranks 21 tools in three bands, led by the seller proof-of-work report, setup done for the agent, and a pre-publication fact and ad check; eight are Florida-specific. The do-not-build list has 22 entries, nearly all excluded for legal exposure (texting and calling law, unlicensed practice of law, fair housing, MLS rules, copyright, referral-fee law) or because agents rejected the idea.

### Cited Findings
All from `docs/product/build-and-dont-build.md` (last updated 3 December 2026). The ranking "is a judgment from the research, not a measurement. No agent in the research offered to pay for any of these" (line 10).

Build first (lines 43-50), with current state from section 3:
1. Seller proof-of-work feed and weekly report — PLANNED.
2. Setup done for the agent (import contacts, branding, listings) — PARTIAL: contact import and listing paste/upload are built; brand import and done-for-you setup are not.
3. Fact, photo and ad check before publishing — PARTIAL: on flyers only.
4. Price-reduction kit ("one evidenced price move ... not a drip of small cuts") — PARTIAL at most: price-change social and picture posts exist; no seller message or evidence pack.
5. Pricing presentation for the listing appointment — PLANNED; needs a data licence.
6. Daily "what needs you" list ("never call it an AI briefing") — PARTIAL: Today shows tasks and next property steps, not drafted items.

Build next (lines 56-63): 7 insurability brief and roof clock; 8 county-aware seller net sheet; 9 client-facing closing timeline page; 10 Florida stage checklists (flood disclosure, condo document clock, estoppel, wire warning); 11 flood and storm brief; 12 after-purchase tax estimate; 13 Cape Coral lot and house brief; 14 condo health report. All PLANNED. Items 7, 11-14 "may work better as one 'true cost and risk' page per property" (line 65).

Build later (lines 71-77): 15 broker review trail and guardrails console; 16 offer comparison sheet; 17 virtual staging with label and original kept; 18 open-house sign-in with same-day follow-up; 19 after-closing touches; 20 signed contract in, dates out; 21 fast touring agreement with expiry tracking. All PLANNED (18 partly built, hidden).

Only if demand shows up (line 81): social calendar, showing feedback form, storm mode, per-deal net income, community rules card, lender and title coordination page, seasonal and foreign owner plans, short-term rental rules card, connector for the agent's own AI assistant.

New ideas from Reddit (lines 85-91): buyer and seller guides; seller prep punch list; showing-tour schedule with drive times; monthly neighbourhood report for future sellers; price-reduction schedule agreed at listing; team-lead coaching report.

Do not build, with the stated reason (lines 98-119):
- AI voice calls, cloned-voice voicemail, voicemail drops — needs consent; class actions at $500 to $1,500 per call.
- Texting or auto-dialling expired, withdrawn or FSBO lists; importing bought lists — "the main way agents get sued"; carriers and the email provider ban bought lists.
- "Likely to sell" prediction scores — expensive, no proven accuracy.
- AI that drafts contract clauses or answers client questions about rights and deadlines — unlicensed practice of law, a felony in Florida.
- Own e-signature or blank forms library — Florida agents get both nearly free; forms need a licence.
- Holding deposit money or passing on wiring instructions — money-transmitter rules, wire fraud liability.
- Insurance quotes or comparisons; referral pay from insurers, lenders or title companies — insurance licence; federal referral-fee law.
- Lender- or title-paid subscriptions; sponsor banners on listing pages — matches a 2023 federal enforcement case; local MLS bans ads on listing pages.
- Showing, sorting or filtering buyer-agent pay across brokers — means losing all MLS data.
- Importing listings or photos from Zillow or other portals; rewriting other brokers' listings — copyright suits; MLS rules.
- Training AI on MLS data or keeping an AI index of other brokers' listings — banned without written approval.
- Photo edits that change the property — angriest reaction from agents and buyers; MLS fines.
- Buyer-facing chatbot with opinions on neighbourhoods, schools, safety or value — highest fair housing risk.
- AI-written or AI-polished testimonials — federal fake-review rule.
- Trending audio or customer-uploaded commercial songs — record labels sue advertisers.
- Mileage and bookkeeping — already solved cheaply.
- Full brokerage back office and commission accounting — established products; no demand found.
- Per-lead or per-closing fees — looks like unlicensed brokerage in Florida.
- Instant AI reply to new leads — agents reject it; consent risk.
- Licence and education tracker — state sites already do it.
- Inspection and repair helper — agents say it is not their job.
- Call or meeting recorders and note-takers — flatly refused by agents.

Removed (line 37): map view on property search.

Launch blockers named in the same file (lines 14-29): consent records (built), texting signup step (built, not sent to carriers), Twilio account (not created), MLS approval per broker per MLS, Florida contract forms unread (so no calculated deadlines), music licence for videos, comparable-sales data rights.

### Inferences
- Several features that competitors advertise as headline AI (AI lead responders in Lofty, BoldTrail, CINC, Sierra and Ylopo-style tools; predictive seller scores; AI voice and dialers; virtual staging) sit on Estate Vision's do-not-build list. A gap table should mark these "decided against, with reason", not "missing".
- The build list contains almost no classic CRM work (no routing, dialer, lead sources, reporting). The roadmap does not close the CRM gaps found in section 2; it widens the listing and Florida side instead.

### Gaps
- The list gives no dates, effort estimates or owner for any item.
- The "why" for the build ranking lives in the two reports; the short list gives one-line notes only.

## 5. What do the two earlier research reports conclude that bears on positioning?

### Takeaway
Both reports conclude that agents reject "another CRM" and unreviewed AI but value finished, checkable work, that $49 is not the obstacle (setup effort, trust and habit are), and that the opening is a low-cost product that turns one listing into a coordinated, checked package with Florida knowledge no national vendor will build. Neither found any agent offering to pay.

### Cited Findings
`reports/Estate Vision product legal tools.md`:
- 46% of agents use a CRM; barriers are learning curve (63%) and cost (59%); 45% of brokerage leaders say agents signed up for tools and never learned them (Part 1, citing NAR 2026 and Inman Intel). "The largest competitor for the Solo plan is not another product but non-use."
- 75% of AI-using agents already write listing descriptions with general AI, so "an AI listing description alone is not a reason to subscribe. The reason has to be the whole chain: photos in; description, flyer, posts, email, QR sign-in and seller report out, each one checked." 41% caught a factual error in AI output.
- Price bands: Wise Agent $49; Follow Up Boss $69/user plus $39 calling; Real Geeks $399 plus $500 setup; Sierra $360 to $425 for one user; BoldTrail, Lofty, CINC quote-only with 12-month auto-renewing terms. "No source found a low-cost product that turns one listing into a coordinated package"; each piece exists as an add-on.
- "Agents leave over contracts and billing first, product quality second" (Lofty 1.5/5 and BoldTrail's owner 1.4/5 on Trustpilot, auto-renewal and cancellation complaints).
- Florida Realtors gives forms free and e-signature for $84 a year, so sit on top with deadlines, checklists and seller reporting; the checklist's real rival is the human coordinator at $300 to $500 a closing.
- Conclusion: approval step, price shown first and compliance checks "are not overhead to hide. They are the product"; "no competitor found packages them for Florida"; launch timing is set by third parties (map licence, carrier approval, broker MLS signatures); the brokerage tier, contract reader and anything predictive are unproven; "Solo agents and small teams, sold on finished listing work with honest terms, are the customers the evidence supports today."

`reports/Estate Vision Reddit agent voices.md`:
- Confirms the above; best-supported idea is setup done for the agent; angriest topic is AI-altered photos; instant AI lead reply, after-closing drip and self-filling social calendar moved down.
- $49 "sits between the $20 chatbot and the $70 CRM"; agents balk at $150 for a CRM; they keep a tool because they own their data when changing brokerage, so "export and portability belong on the pricing page".
- Brokers resent paying per seat for agents who never log in: bill only active seats.
- A 14-day trial is ended by setup effort, not price.
- Seller report should lead with showings, feedback and comparable sales, not an activity tally.
- Sell through finished client-facing work and through brokers tired of idle seats; cold outreach and "AI-powered" language work against it.
- Limits: archive-sourced, unrepresentative, Florida agents nearly absent, and "no agent in any thread asked to buy any of the 33 tools or named a price they would pay".

### Inferences
- The reports' positioning depends on features that are not yet built or not yet switched on: the seller report, the wider pre-publication check, QR sign-in and listing email. The current build delivers the description-flyer-posts-video part of "the whole chain" only.
- Data portability is named as a buying reason, but no contact export screen was found among the reachable routes (the only export code is the unfinished Audiences export). This is a cheap gap to close.
- "Honest terms" (month to month, published price, easy cancel) is a stated advantage over Lofty, BoldTrail, CINC, Sierra and Real Geeks, but billing is not connected, so it is a plan, not a fact.

### Gaps
- Competitor prices and review scores in the reports were gathered on or before 3 December 2026 and were not rechecked here.
- Neither report tested the product with a real agent; willingness to pay is unknown by the reports' own statement.
- Only the summary, Part 1, pricing, seller-report and conclusion sections of each report were read for this inventory; the legal sections (Parts 2a to 2c) were skimmed by heading only.
