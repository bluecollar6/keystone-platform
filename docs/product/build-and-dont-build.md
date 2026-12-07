# Estate Vision: what to build and what not to build

Last updated: 3 December 2026

This is the short working list. It comes from two research reports:

- `reports/Estate Vision product legal tools.md` (product, legal, ranked tools)
- `reports/Estate Vision Reddit agent voices.md` (what agents and clients say, revised ranking)

The order below is the revised ranking after the Reddit pass. It is a judgment from the research, not a measurement. No agent in the research offered to pay for any of these, so "build" means the need is well evidenced. This is research, not legal advice.

## Clear these before texting is switched on

| Item | Status |
|---|---|
| Records of consent | Built 3 December 2026. An unticked, optional texting box on the contact form and open house sign-in stores the exact words shown. No text is sent to a contact without it. A STOP reply or the agent can withdraw it. Still to do: a way for an existing client who never used a form to agree (for example a link they open). |
| Texting signup step | Built 3 December 2026, in onboarding and under Settings, Texting. It collects and checks the carrier application and keeps texting off until approved. Still to do: sending the application to the carriers, which needs a Twilio account. |
| Twilio account | Not created yet. Needed before any text can be sent. |

## Problems for a later date

These only matter when the feature next to them is built.

| Problem | When it matters | Notes |
|---|---|---|
| Listing data approval | When agent websites show other brokers' listings, or when listings are pulled in automatically from the MLS | Not needed for listings the agent enters or uploads themselves. When it is needed, each customer's broker must sign with each local MLS, and it must be confirmed which MLS each county's agents use (Florida Gulf Coast, Naples, Coconut Coast, possibly Stellar). |
| Florida contract forms | Before any deadline is calculated automatically | Decided 3 December 2026: build the deadline tracker now with the agent entering or confirming every date. Do not add calculated defaults until the current forms have been read. |
| Music for videos | Before videos export with sound | Decided 3 December 2026: build silent export first. The video is cut to a beat and exported with no sound, the screen says so plainly, and the agent adds the song inside Instagram or TikTok. Not decided: whether to buy a royalty-free library for built-in music. Never ship music with no licence at all. |
| Comparable sales for pricing tools | When the pricing presentation is built | Sold prices come from the MLS. Ask the MLS whether an agent may bring their own comparable sales into the tool. |

## Removed features

Kept here so the decision and the reason are not lost.

| Feature | Removed | What it was | Why | If it ever comes back |
|---|---|---|---|---|
| Map view on property search | 3 December 2026 | A List / Map switch on the client search page and a "Location" map on each listing page. It was never built: both only showed "Mapbox GL JS integration coming soon". | Not needed for the product. Mapbox's terms also require a separate paid licence for real estate products. | Choose a map provider whose terms allow real estate use, and check the price first. Listings already store latitude and longitude. |

## Build

### Build first

| # | Tool | Stage | Notes |
|---|---|---|---|
| 1 | Seller proof-of-work feed and weekly report | Live | Lead with showings, feedback and comparable sales. Activity log second. |
| 2 | Setup done for the agent | Onboarding | Import contacts, branding and listings. The agent should see finished work in the first session and never type a listing twice. |
| 3 | Fact, photo and ad check before publishing | Marketing | Check every claim against the listing record. Brokerage name and fair housing checks run silently. |
| 4 | Price-reduction kit | Live | One evidenced price move with a seller message and relaunch. Not a drip of small cuts. |
| 5 | Pricing presentation for the listing appointment | Win the listing | Needs a data licence that covers pricing reports. Every page says it is not an appraisal. |
| 6 | Daily "what needs you" list | All | Built from property stages, each item already drafted. Never call it an AI briefing. |

### Build next

| # | Tool | Stage | Notes |
|---|---|---|---|
| 7 | Insurability brief and roof clock (Florida) | Prep | Gathers facts and documents for a licensed insurance agent. Never quotes or compares policies. |
| 8 | County-aware seller net sheet (Florida) | Win the listing | Confirm who customarily pays for title in each county with two local title companies. |
| 9 | Client-facing closing timeline page | Under contract | The agent controls what the client sees. |
| 10 | Florida stage checklists | All | Flood disclosure, condo document clock, estoppel clock, buyer affidavit, wire warning. Tracks delivery; never decides what the law requires. |
| 11 | Flood and storm brief (Florida) | Prep | Neighbourhood-level only; public data does not go down to the single house. |
| 12 | After-purchase tax estimate (Florida) | Buyer side | Wait for a tax adviser to confirm the Amendment 3 rules. Label as an estimate with a date. |
| 13 | Cape Coral lot and house brief (Florida) | Win the listing, prep | Permits, utility assessments, wildlife layer. Say "mapped as of this date", never "no owls". |
| 14 | Condo health report (Florida) | Win the listing, under contract | Hard to build; data is scattered. Never say a building can or cannot get a loan. |

Items 7, 11, 12, 13 and 14 may work better as one "true cost and risk" page per property.

### Build later

| # | Tool | Notes |
|---|---|---|
| 15 | Broker review trail and guardrails console | For the Brokerage plan. Thin evidence so far. |
| 16 | Offer comparison sheet | Agents do this by hand in spreadsheets. Cheap to build. |
| 17 | Virtual staging with label and original kept | Furniture only. A safeguard, never a headline feature. |
| 18 | Open-house sign-in with same-day follow-up | Crowded with free tools. |
| 19 | After-closing touches | A few personal-sounding messages the agent approves, plus the homestead filing reminder. |
| 20 | Signed contract in, dates out | Date extraction that the agent confirms. Nothing more. |
| 21 | Fast touring agreement with expiry tracking | Replaces the buyer agreement tracker idea. |

### Only if demand shows up

Social calendar, showing feedback form, storm mode, per-deal net income, community rules card, lender and title coordination page, seasonal and foreign owner plans, short-term rental rules card, connector for the agent's own AI assistant.

### New ideas from Reddit worth adding

| Idea | Stage |
|---|---|
| Buyer guide and seller guide for the first meeting | Win the listing |
| Seller prep punch list and photo-day checklist | Prep |
| Showing-tour schedule with drive times | Buyer side |
| Monthly neighbourhood report for owners who will sell later | Before the listing |
| Price-reduction schedule agreed at listing | Win the listing |
| Report that tells a team lead whom to coach | Team plan |

## Do not build

| Do not build | Why |
|---|---|
| AI voice calls, cloned-voice voicemail, voicemail drops | Needs consent; live class actions at $500 to $1,500 per call. |
| Texting or auto-dialling expired, withdrawn or for-sale-by-owner lists; importing bought lists | The main way agents get sued. Carriers and the email provider ban bought lists. |
| "Likely to sell" prediction scores | Expensive products with no proven accuracy. |
| AI that drafts contract clauses or answers a client's questions about rights and deadlines | Practising law without a licence is a felony in Florida. Agent approval does not fix it. |
| Our own e-signature or blank forms library | Florida agents get both nearly free; forms need a licence. |
| Holding deposit money or passing on wiring instructions | Money-transmitter rules and wire fraud liability. |
| Insurance quotes or comparisons; referral pay from insurers, lenders or title companies | Needs an insurance licence; federal referral-fee law. |
| Lender- or title-paid subscriptions; sponsor banners on listing pages | Matches a 2023 federal enforcement case; the local MLS bans ads on listing pages. |
| Showing, sorting or filtering buyer-agent pay across brokers | Means losing all MLS data. |
| Importing other brokers' listings or photos from Zillow or other portals; rewriting other brokers' listings | Copyright suits; MLS rules. Changed by Colin on 2026-12-07: an agent may bring in their **own** listing from a pasted Zillow, Redfin or Realtor.com link after ticking "this is my own listing and I have the right to use its photos". One link, one page, pasted by a person; never a search page, never on a schedule. Zillow's terms still forbid automated page requests, so have a lawyer confirm before real customers, and replace it with the MLS feed when that arrives. |
| Training AI on MLS data or keeping an AI index of other brokers' listings | Banned without written approval. |
| Photo edits that change the property (removing power lines, changing views, fixing damage, adding pools) | The angriest reaction from agents and buyers; MLS fines. |
| A buyer-facing chatbot that gives opinions on neighbourhoods, schools, safety or value | Highest fair housing risk. |
| AI-written or AI-polished testimonials | Federal fake-review rule. |
| Trending audio or customer-uploaded commercial songs | Record labels sue advertisers. |
| Mileage and bookkeeping | Already solved cheaply by tools agents like. |
| Full brokerage back office and commission accounting | Established products exist; no demand found. |
| Per-lead or per-closing fees | Looks like unlicensed brokerage in Florida. Keep a flat subscription. |
| Instant AI reply to new leads | Agents reject it; consent risk. |
| Licence and education tracker | Agents say state sites already do it. |
| Inspection and repair helper | Agents say it is not their job. |
| Call or meeting recorders and note-takers | Flatly refused by agents. |

## Rules every feature follows

- AI drafts, a person approves, and the price is shown before anything costs money.
- Drafts must sound like the agent, not like a machine.
- Every exported ad carries the brokerage's licensed name.
- Marketing tools touch only the agent's own listings.
- No text goes out without recorded consent from the contact; STOP is honoured at once.
- Cancelling or leaving a team never deletes a broker's records (five-year duty).
