# Data access routes: platforms, aggregators, white-label IDX, fees

Research notes dated 3 December 2026. Scope: United States. See [README](../README.md).

How to read the figures: prices are quoted only where a source states them. "(snippet)" means the figure comes from a search-result summary of the cited page, not a full read. "(vendor claim)" marks vendor-written comparison pages. "Estimate" means the researcher's arithmetic on sourced figures. Each MLS's own fee schedule and licence agreement govern.

A platform is transport and contract plumbing only. The vendor still needs a licence from each MLS, and the platform fee is added to each MLS's own fee. No national licence exists.

## Distribution platforms

| Platform | Owner | MLSs served | Platform fee to vendor | Notes |
|---|---|---|---|---|
| Trestle | Cotality (formerly CoreLogic) | 105 "MLS organizations utilizing Trestle for data distribution" | Per data connection per month; current Cotality price list could not be read. Third-party figures: $85/month per vendor feed (Miami REALTORS); $125 to $250/month by tier (fitgap, snippet, unverified); $100 to $175 per connection (Peregrine IT, 29 Sept 2026). These conflict. Older: $75 per MLS feed per month at launch (2017, outdated, snippet). HiCentral's page says plans from $100/month (snippet). | Refresh under 2 minutes. Products: Trestle RESO (Web API), Trestle Direct (native Matrix data), Trestle MCP (AI access), Trestle Share, Trestle Location Insights. Data licence fees are set separately by each MLS; Trestle is free to the MLS (snippet). |
| Bridge Interactive | Zillow Group, via ShowingTime+ | 141 MLSs in the US and Canada | None: Miami REALTORS lists "Vendors – NO Additional Cost"; a third-party catalogue agrees (snippet) | Access is invite-only per MLS; no current MLS list is public. Bridge Agreement Management offers digital multi-party signing. |
| MLS Grid | MLS Grid | 37 originating systems | None: "users pay only the license fee their MLS requires" | One master agreement and one rule set. See [mls-grid-rules.md](mls-grid-rules.md). |
| Spark API | FBS (Flexmls) | FBS operates Flexmls for more than 120 MLSs (third-party catalogue, snippet) | Developer registration is free (snippet). An older (alpha) FAQ states $50 per month per MLS, multiple keys for one MLS billed once (snippet, may be stale). No current official price list was found. | Live data needs an MLS-approved data plan bought through the Spark Datamart under an IDX, VOW or Private role. Not every MLS offers plans. FBS scheduled RETS feeds not linked to a Spark developer account for suspension from 1 March 2026 (snippet). |

Further detail:

- Trestle provider counts conflict: 1,250 technology providers on the product page and "nearly 1,000" on the comparison page. The marketplace page gives "nearly 100" MLS markets and about 95% coverage of active US listing data (vendor claim). The comparison page gives 1,750 data fields, 82,000 lookup values and "100% RESO DD 2.0 certified".
- Trestle does not publish hard per-second rate limits according to a third-party catalogue (snippet, unverified).
- Bridge: about 1 million industry members get data access through Bridge; part of Zillow Group since 2016; "1st API to be certified platinum by RESO" (page undated). Older Bridge docs (v2019) listed 2,000 requests per application per 5 minutes and 60 requests per user per 60 seconds (snippet; the page now returns 404, so treat as historical).
- Platform counts overlap (Unlock and Stellar each appear on two or three platforms), so 105 + 141 + 37 + 120 cannot be added.
- MLS Aligned was formed in 2018 by ARMLS, MetroMLS, MLSListings, RMLS and UtahRealEstate.com as a shared data platform (snippet; 2018 press release). No evidence was found of what it offers vendors in 2026 or whether it is still active.
- Trestle and Bridge provide contract automation (digital multi-party signing; MLSs may use standard contracts or their own), not a shared licence.
- Nothing was found on Paragon/ICE, Rapattoni or Stratus (Realtyna) as vendor-facing data platforms.

Technical notes for platforms other than MLS Grid:

- Trestle RESO (standardised) and Trestle Direct (native Matrix fields) are separate products.
- Current Trestle quotas, Bridge rate limits and replication-endpoint rules, Spark replication limits, and media rules for Trestle, Bridge and Spark (hotlinking allowed or copy required) were not found.
- RESO's May 2026 monthly notes MLSs still newly certifying on Data Dictionary 2.0, with the DD 2.1 and Web API Core 2.0.0/2.1.0 certification suite in final testing ([RESO Monthly May 2026](https://www.reso.org/blog/reso-monthly-05-2026/)). RESO reported 62.1% of US MLS subscribers converted to Web API and 75.9% committed as of March 2026 (snippet; the leaderboard page was not opened).

## Market context

- 481 US MLSs as of 31 Dec 2025, below 500 for the first time (snippet, Real Estate Almanac 2026). A T3 Sixty release gives 484 (snippet).
- 20 MLSs (4% of the count) serve 50% of all MLS subscribers (snippet).
- Bright MLS was reported as largest by subscribers at 101,100 (snippet, from an earlier Almanac edition, probably 2025). Older counts: CRMLS over 110,000 and Bright over 98,000 (Feb 2022); Stellar 75,000+ (Nov 2022 headline, snippet).

## API aggregators

No aggregator found removes the per-MLS vendor licence for a multi-tenant SaaS that stores data.

| Aggregator | Coverage | Price | Licensing position |
|---|---|---|---|
| Repliers | Over 50 MLSs across the US and Canada; additional MLSs in 1 to 2 weeks (snippet) | Standard plan 199 USD per month for a US MLS, per single MLS. A Sept 2026 roundup lists $199, $299 and $399 per month for one MLS plus a free preview plan. Option B per-subscriber price not published. | Option A: vendor holds its own MLS feed and adds Repliers as consultant; pay per MLS regardless of subscriber count; 1M API requests per MLS per month, overage billed linearly. Option B: Repliers holds the feed; pay per subscriber; "Data may not be copied into your own database"; each MLS must be checked for support. A vendor licence must be obtained independently from each MLS and Repliers does not assist; an agent's or broker's own licence cannot power a product for other agents (snippet). |
| SimplyRETS | None of its own: the customer supplies RETS or RESO Web API credentials from each MLS | $49, $99 or $199 per month and a $99 one-time connection fee per feed (Sept 2026 roundup). Multi-MLS add-on tiers of $25, $50 or $100 per month (snippet). A snippet mentioned a $199 connection fee, which conflicts with $99. | Will sign a vendor or data access agreement where an MLS requires one. No more than 5 concurrent API requests plus a daily limit by account type. |
| Realtyna MLS Router / RealtyFeed | 150+ MLSs across the USA and Canada | Plans listed at $1 (Pro), $49 (Smart), $149 (Ultra), $499 (Mega), billing period not stated; an FAQ on the same page mentions $99/month. Other pages: from $99/month plus per-MLS data fees, a $950 activation fee waived for already-supported MLSs (snippet). | Each website must be approved by its MLS; replication only at the approving MLS's discretion; reselling prohibited. RESO Web API 2.0 certified; refresh every 10 minutes or less. |
| Constellation1 / Constellation Data Labs | Marketing claims 25M+ listings and 100% US listing coverage with a 5-minute average refresh (vendor claim, snippet); its bhhs.com deployment was described as 25 million listings from more than 300 MLSs (snippet) | Not found | Not found (whether the vendor still needs each MLS's licence). |
| ListHub (Move / Realtor.com) | Described as about 600 MLSs but only for brokers who choose to share | A dated estimate put a national feed at about $7k/month (snippet; article not opened, date about 2015) | A syndication network, not an IDX source. |
| ATTOM, RentCast | Property-data vendors | RentCast API tiers reported at $74, $199 and $449 per month (snippet, third-party reviews) | Not IDX. RentCast listing data is a scheduled snapshot, not a live MLS feed. ATTOM claimed 85% national coverage in 2017 (snippet). |

Other notes: Repliers announced a partnership with HAR.com in April 2026 (snippet). Repliers warns that MLS licence costs are fixed per market, so a market with too few customers can cost more than it earns. Redfin used Constellation1 for market expansion in 2022.

Notes inferences:

- Repliers Option B and any "plugin only" mode is unsuitable for a product that stores listings, saved searches and alerts, because data may not be copied into the vendor's database. Repliers Option A or SimplyRETS fit technically, but both add $49 to $399 per MLS per month on top of the MLS's own licence fee.
- An aggregator pays for itself only where the MLS has no modern platform or where engineering time for normalisation is scarcer than cash.
- ListHub, ATTOM, RentCast and Datafiniti-type sources do not grant IDX display rights tied to a participant broker. No source said so in those words.

## White-label IDX providers

Retail prices are at or above this product's $49 Solo price, and none was found to permit bulk copying of listings into a third party's database.

| Provider | Price | Coverage claim | API / notes |
|---|---|---|---|
| IDX Broker | Core $60, Engage $99, Elite $149 per month (Sept 2026). Developer partner programme: $100 one-time sign-up; client setup fee ($100) waived under a partner account; Core $110/month for 3 to 10 agents and $300 for 201 to 250 agents; each extra MLS $30/month on top of MLS fees (snippet). | Conflicting: "over 650 boards" (blog, snippet); "more than 550 MLS data sets" per a competitor (snippet); "over 1,500 MLS data sets" in a reseller post (snippet). | API free with a key, limited to 500 calls per hour per key on Platinum and 300 on Lite (snippet). |
| iHomefinder | Plan prices not published; extra MLS $25/month (one agent) or $50/month (two or more); Essentials cited at $169/month (snippet). Some boards charge direct fees paid to the board. | Over 600 MLS boards (reseller claim, snippet). | Not found. |
| Showcase IDX | From $94.95 or $124.95 per month, no setup fee, MLS pass-through typically $0 to $33/month. | "400+ MLSs" per a vendor-tied guide (snippet); its own older page says 71 MLS markets, 950K agents, 19 of the 20 largest MLSs (2021 figures, snippet). | Its per-MLS pages are the source of most "vendor pass-through" figures in the MLS files. Its support page says pass-through fees "vary from $5/month up to $30/month depending on the MLS". |
| Buying Buddy | $49 or $77 per month, no setup fee. | Not found. | Not found. |
| Realtyna MLS On The Fly (Organic IDX family) | $99/month for Tier 1 MLSs and $850 one-time setup. | Not found. | Not found. |

Southwest Florida through these providers: IDX Broker's Southwest Florida Naples feed (boards: Bonita, NABOR, Cape Coral) carries a $250 MLS setup fee, a $21/month data management fee, a Bridge API feed and sold data for 36 months. Showcase IDX reports NABOR at a $250 new-agreement setup fee and $15/month pass-through, and Royal Palm Coast (Fort Myers) at $5/month (snippet).

Notes inferences: at 300 to 500 API calls per hour per key the IDX Broker API cannot replicate an MLS. White-label IDX works only as a pass-through add-on or with a negotiated wholesale rate, and is a way to offer long-tail MLSs without a licence. Hosted or framed IDX pages give the agent's own domain less indexable listing content; no source measured this.

## Licensing process

The pattern is constant: the vendor registers (often on the platform), signs the MLS's or platform's data licence, then each participating broker (and sometimes the agent) countersigns for their own site, the MLS approves, and the product is subject to display-rule review and audits.

- MLS Grid sequence: see [mls-grid-rules.md](mls-grid-rules.md).
- Canopy compliance review: new vendors must provide sample URLs and screenshots; brokerage branding must be more prominent than agent or team branding; vendors must disclose printed-material and statistics uses; non-participant licences need Board of Directors approval.
- Stellar: a three-party agreement between broker, vendor and Stellar; a separate agreement for each broker; applicants must demonstrate a working product (a sample data set is available during development); vendor products require at least one active Stellar broker client, routine audit checks and a quarterly list of shared clients.
- Unlock MLS: the vendor must have at least one active subscriber ready to sign; pricing is disclosed only after MLS Grid staff verify the application.
- Spark/Flexmls MLSs: the vendor submits the request in Spark and the broker approves through an email link.
- Timelines (secondary, non-authoritative blogs, snippet): 2 to 4 weeks for IDX access through a sponsoring broker; 4 to 8 weeks through Bridge; 8 to 16 weeks for a CoreLogic vendor agreement; 90 to 180 days for a direct licence at a single regional MLS; 3 to 18 months for analytics or AVM licences. No MLS published an approval timeline in the access-routes notes.

Notes inferences: every MLS that publishes a process requires an existing local broker or subscriber client before it will approve the vendor, so a market cannot be licensed speculatively. Per-broker countersignature means the product needs an onboarding state for "awaiting broker signature / MLS approval".

## Fee table

Vendor-facing unless stated. Figures are exactly as the access-routes notes give them. Where a regional rule sheet gives a different or fuller figure, the MLS file says so.

| MLS | Platform | Vendor fee as stated | Source |
|---|---|---|---|
| Stellar MLS (FL) | MLS Grid, Bridge | Vendor product $7,500/year, plus $2,500 per additional product. Broker back office or VOW $450 per office per year, capped at $7,500. No Stellar fee listed for IDX itself. | [Stellar](https://www.stellarmls.com/data-delivery) |
| Miami REALTORS (FL) | Bridge, Trestle | Vendor IDX Plus by client count per year: 1-10 $1,310; 11-25 $2,948; 26-50 $5,242; 51-100 $6,825; 101-200 $10,763; 401-500 $22,575; 901-1000 $42,263; 1001-3000 $61,425; 3001-9999 $102,375. Vendor VOW/back office: 1-10 $1,703 up to $133,088. Trestle adds $85/month per vendor feed; Bridge adds nothing. | [Miami REALTORS](https://www.miamirealtors.com/mls/webapi/pricing/) |
| SWFLAMLS Naples feed (FL) | Bridge | $250 setup and $21/month (as passed through by IDX Broker); NABOR $250 agreement setup and $15/month (as passed through by Showcase IDX). | [IDX Broker](https://www.idxbroker.com/mls/southwest-florida-naples-mls-swfln); [Showcase IDX](https://showcaseidx.com/mls-coverage/naples-area-board-of-realtors-mls-nabor-mls-naples-mls-2/) |
| realMLS (NE Florida) | Spark, RETS | $72/year per licence type (IDX, VOW, back office, brokerage data). | [realMLS](https://realmls.com/?p=548) |
| Canopy MLS (NC/SC) | MLS Grid | IDX, VOW or back office: $500 setup, $100/month each. Non-participant licence $1,000 setup, $1,200/quarter. | [Canopy](https://go.canopymls.com/data) |
| Heartland MLS (Kansas City) | MLS Grid | IDX or VOW $100 setup, $175/month. Back office $325 setup, $400/month. | [Heartland](https://kcrar.com/kcrar-members/heartland-mls/data-feeds-and-vendor-inquiries/) |
| NorthstarMLS (MN) | MLS Grid | New vendor: $1,000 development fee plus $500 startup fee. Monthly by customers using the data: 1 user $125; 2-9 $250; 10-100 $400; 101+ $500. | [NorthstarMLS](https://northstarmls.com/?p=661) |
| OneKey MLS (NY) | MLS Grid | $250/month for the feed plus $20/month per licence (snippet; page returned 403). | [OneKey](https://support.onekeymls.com/hc/en-us/articles/27251536794644-Data-Delivery-Resources) |
| ARMLS (AZ) | — | Vendor product $1,000 to $1,500/month. Brokers: five feeds free, extra feeds $150/month each. | [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost) |
| REcolorado (CO) | MLS Grid | IDX content $500 establishment fee then $150/month. VOW or all content $1,500 then $500/month. | [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost) |
| MLS PIN (New England) | — | Vendor $525/month. Broker $100/month. | [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost) |
| Bright MLS (Mid-Atlantic) | — | $1,000/year per product or feed, or $7,500/year per product plus $200 per brokerage above 20 (snippet; document dated January 2018, so stale). | [PGCAR / Bright](https://pgcar.com/realtor_resources/docs/Bright-MLS-IDX-Billing-Details.pdf) |
| CRMLS (CA) | Trestle | $85/month via Trestle per IDX feed beyond a broker's two free feeds; $7 per website URL after the first two (snippet, third-party; broker-side, vendor licence fee not found). | [MLS Import](https://mlsimport.com/california-regional-mls/) |
| IRMLS (Indiana) | MLS Grid | Web API vendor account: $250 one-time setup, $600/year (snippet). | [UPSTAR](https://upstarindiana.com/idx-information/) |
| MLSListings (Silicon Valley) | — | Approved IDX vendors billed quarterly, "around $100 a month on up" by customer count and feed type (snippet). | [MLSListings IDX FAQ](https://support.mlslistings.com/s/article/IDX-FAQ) |
| BSCMLS | — | $200/month data feed fee (snippet). | [BSCMLS IDX policy](https://bscmls.com/idx-policy) |

Points to note against the regional rule sheets:

- The access-routes notes list REcolorado under MLS Grid with Peregrine IT fee figures. The REcolorado rule sheet says fees are not published by REcolorado and that it is moving its data delivery from MLS Grid to Bridge. See [REcolorado](../mls/west/recolorado.md).
- The access-routes notes describe the SWFLAMLS Naples feed as licensed through Bridge. The FGCMLS rule sheet says FGCMLS feeds are available only through Trestle. The two systems are separate and the sources disagree on how they relate. See [FGCMLS](../mls/florida/fgcmls.md) and [NABOR](../mls/florida/nabor-swfla-mls.md).
- A secondary blog puts large-MLS commercial licences at $5,000 a year (small regional) to $200,000+ a year (CRMLS, Bright), and direct Web API setup at $2,500 to $5,000 per board (snippet, unverified and not matched by any fee schedule above).
- No published vendor fee schedule was found for HAR, NTREIS, MRED, NWMLS, FMLS, Realcomp, or CRMLS's vendor licence in the access-routes notes. (The southern notes did find an FMLS schedule; see [FMLS](../mls/south/fmls.md).)

Notes inference: three fee shapes exist. Flat per product (Stellar, Bright, ARMLS, MLS PIN), flat per feed with setup (Canopy, Heartland, REcolorado, IRMLS), and scaled by client count (Miami, Northstar, OneKey).

## Multi-MLS licences and data shares

- MLS Grid's single master agreement is the closest thing to a multi-MLS licence, but each MLS still approves each request and sets its own fee.
- Reciprocal data shares extend what subscribers can see, not what a vendor is licensed to display. CRMLS has reciprocal data-sharing agreements with Bright MLS and Stellar MLS, giving "nearly 300,000 real estate professionals" access outside their home MLS (snippet). CRMLS withdrew from CARETS in favour of reciprocal shares with any California MLS; no fees in the MLSListings–CRMLS share (snippet, older).
- Other 2025–2026 shares reported (snippets, headlines only): FMLS–MARIS, MRED–NoCoast, Stellar–MIBOR, a three-MLS multi-state exchange (Sept 2026), Columbus–Northwest Ohio on Flexmls from 4 May 2026. Realcomp lists MichRIC among its data-sharing partners (snippet).
- REdistribute (CRMLS a partner) sells MLS data to institutional users and returns revenue to MLSs; CRMLS began redistributing listing-data revenue to brokerages in April 2026 (snippet).
- Whether reciprocal shares carry IDX display rights for vendors was not found. Notes inference: IDX rights follow the participant broker's home MLS, so this needs checking share by share.

## How competitors report coverage

- BoldTrail (kvCORE): "600+" MLS boards or integrations, per a competitor's blog and two comparison guides (snippet; not from BoldTrail itself). It passes MLS feed fees of $10 to $25 per board to subscribers (snippet).
- Real Geeks: IDX feeds at $10 per MLS board per month on a $399/month base plus $500 setup (snippet).
- Sierra Interactive: one MLS feed included per tier, additional feeds $25 each (snippet).
- Placester: IDX/MLS integration adds $25/month per feed on a $59/month base (snippet).
- Lofty: "hundreds of MLS feeds across the US and Canada", updated hourly (guide about four years old, snippet).
- No source gave the time any competitor took to reach its coverage.

Notes inference: competitors treat an MLS feed as a small per-board pass-through ($10 to $25/month), which suggests an "additional MLS" add-on. 600+ boards exceeds the 481 MLSs now operating, so coverage counts across the industry are not comparable.

## Cost model (all estimates)

Every figure in this section is an estimate built by the researcher from the sourced fees above.

Annual first-year vendor cost per market, from published schedules:

| Market | First-year cost (estimate) | Break-even Solo customers at $588/year (estimate, ignoring all other costs) |
|---|---|---|
| realMLS | $72 | 1 |
| SWFLAMLS | About $500 (if the $250 + $21/month pass-through reflects the MLS's fee) | 1 |
| IRMLS | $850 | Not given |
| Miami | $1,310 at 1 to 10 clients (+$1,020 if via Trestle) | 3 |
| Canopy | $1,700 | 3 |
| Heartland | $2,200 | 4 |
| REcolorado | $2,300 | 4 |
| NorthstarMLS | $3,000 to $4,500 in year one | 5 to 8 |
| OneKey | $3,000 plus $240 per licence | Not given |
| MLS PIN | $6,300 | 11 |
| Stellar | $7,500 | 13 |
| ARMLS | $12,000 to $18,000 | 21 to 31 |

At a realistic contribution margin the break-even numbers roughly double (estimate).

- Top-10 direct: the ten sourced schedules that belong to large MLSs sum to roughly $40,000 to $50,000 a year (estimate).
- Top 25 and top 50: not enough fee schedules were sourced. Extrapolating a $2,000 to $7,500 per-MLS range gives roughly $50,000 to $190,000 a year for 25 and $100,000 to $375,000 for 50 (wide estimate, low confidence), before client-scaled tiers grow.
- Aggregator route on the same footprint: Repliers Option A adds $2,388 to $4,788 per MLS per year on top of each licence (about +$24,000 to $48,000 for 10 MLSs); SimplyRETS adds $588 to $2,388 per MLS per year (estimates). Neither removes a licence.

## Suggested market order

This is the notes' inference, not a sourced plan.

1. Southwest Florida via Bridge (both local systems once confirmed), using the first broker customers as the required sponsor. Note the FGCMLS rule sheet says FGCMLS feeds run through Trestle; which body licenses which feed must be confirmed.
2. Florida breadth on low-entry-cost MLSs: Miami via Bridge at $1,310 for 1 to 10 clients, realMLS via Spark at $72.
3. Stellar via MLS Grid once about 13+ customers are committed, which also puts the MLS Grid master agreement in place.
4. Other MLS Grid members where a customer appears (Canopy, Heartland, REcolorado, Northstar, OneKey, MRED, NWMLS), since each is a subscription added to an existing account.
5. Trestle MLSs (CRMLS and others) and Bright, HAR, NTREIS, FMLS as demand justifies.
6. Long tail through a white-label IDX or Repliers Option B as a clearly labelled reduced-feature tier (no database copy, so no CRM listing intelligence).

Charging an "additional MLS" add-on of $10 to $25 per month, as competitors do, moves much of the client-scaled fee (Miami, Northstar, OneKey) onto the customer (notes inference).

Architecture inferences from the notes: plan for replication, not live query. MLS Grid requires vendor-hosted media, so photo storage for a large MLS will exceed Convex file storage economics; Backblaze B2 or MLS Grid's CDN is the likely answer. One replica per MLS, shared across tenants and filtered by each broker's entitlement, matches how feeds are licensed and metered, which is at odds with per-org listing duplication. A field-mapping layer per MLS is unavoidable. Sold-data depth differs by MLS (the SWFLAMLS Naples feed exposes 36 months).

## Gaps

- Cotality's current Trestle price list; a current Bridge MLS list; a current official Spark price list.
- Agent or subscriber totals per platform (only Bridge's "about 1 million industry members").
- Which of the top 20 MLSs sit on which platform (the MLS Grid list is complete; Trestle and Bridge lists are not public).
- Whether any white-label provider contractually allows listings to be copied into the vendor's database; wholesale or OEM pricing.
- Constellation1 pricing and licence model; Datafiniti, HomeJunction, Zillow Group and Realtor.com vendor APIs.
- Official fee schedules for FGCMLS and SWFLAMLS, and which body licenses which Southwest Florida feed. Sources conflict on naming: one calls the combined Fort Myers/Cape Coral feed "Southwest Florida MLS (formerly SunshineMLS)" on Matrix RETS, another says SWFLAMLS Matrix data is licensed "exclusively via BridgeAPI" through CCOR ([DMR Media](https://www.dmrmedia.org/mls-integrations/southwest-florida-mls); [MLS Import: Bonita Springs-Estero](https://mlsimport.com/bonita-springs-estero-realtors/)).
- Audit frequency and penalties per MLS beyond Stellar's.
- No sourced engineering-effort figure per MLS integration; one blog cites 2 to 4 weeks per affected integration during platform migrations (snippet).

See [gaps.md](../gaps.md) for the consolidated list.

## Sources

- [Cotality Trestle product page](https://www.cotality.com/products/trestle); [Cotality data marketplace](https://www.cotality.com/products/real-estate-data-marketplace); [Cotality: Trestle vs MLS Grid](https://www.cotality.com/compare/cotality-trestle-vs-mls-grid); [Cotality: enhance MLS value](https://www.cotality.com/solutions/enhance-mls-value)
- [Miami REALTORS IDX and API pricing](https://www.miamirealtors.com/mls/webapi/pricing/)
- [fitgap](https://us.fitgap.com/products/032513/corelogic-listing-management-platform); [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost); [Inman 2017](https://www.inman.com/2017/03/24/corelogics-trestle-now-open-for-business-will-tech-vendors-bite/); [apis.io Trestle rate limits](https://apis.io/rate-limits/corelogic/corelogic-rate-limits/)
- [ShowingTime: Bridge Interactive](https://showingtime.com/solutions/data-distribution); [apis.io Bridge pricing](https://apis.io/plans/bridge-interactive/bridge-interactive-plans-pricing/); [Zillow Group developers: MLS listings](https://zillowgroup.com/developers/api/mls-broker-data/mls-listings); [Bridge docs v2019.2.18 (now 404)](https://docs.bridgeapi.io/v2019.2.18/docs/rate-limits)
- [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt); [MLS Grid FAQ](https://www.mlsgrid.com/faq); [Unlock MLS data licensing](https://www.unlockmls.com/data-licensing); [Stellar MLS data delivery](https://www.stellarmls.com/data-delivery); [SaasDash](https://saasdash.ai/blog/proptech-saas-mls-integration-blockers)
- [apis.io Spark](https://apis.io/providers/spark-platform/); [Spark FAQ](https://sparkplatform.com/docs/overview/faq); [Spark alpha FAQ](https://alpha.sparkplatform.com/docs/overview/faq); [Spark set up access](https://sparkplatform.com/docs/overview/set_up_access); [FBS notice](https://wpstage2.flexmls.com/platform/?p=14041); [realMLS data licensing](https://realmls.com/?p=548)
- [PRWeb 2018 (MLS Aligned)](https://www.prweb.com/releases/mls_aligned_five_leading_mlss_launch_a_single_platform_to_solve_data_problems_in_the_real_estate_industry/prweb15770806.htm)
- [Real Estate Almanac 2026](https://www.realestatealmanac.com/multiple-listing-services/2026); [Yahoo Finance / T3 Sixty](https://finance.yahoo.com/news/mls-local-association-counts-fall-140000288.html); [PR Newswire / T3 Sixty](https://www.prnewswire.com/news-releases/record-gap-emerges-between-mls-subscribers-and-realtor-members-302472612.html); [Business Wire 2022](https://www.businesswire.com/news/home/20220209005629/en/Two-Largest-Multiple-Listing-Services-in-the-Country-Form-Alliance); [Brevitas](https://brevitas.com/blog/top-multiple-listing-services-mls-in-the-united-states); [RESO](https://www.reso.org/?p=38782)
- Repliers: [US data](https://help.repliers.com/en/article/do-you-provide-data-in-the-united-states-of-america-szc6zm/); [pricing Q&A](https://help.repliers.com/en/article/qa-related-to-pricing-1hbxiq3/); [vendor guide](https://help.repliers.com/en/article/guide-to-partnering-with-repliers-as-a-real-estate-technology-vendor-1uz5iyz/); [MLS data licensing](https://help.repliers.com/en/article/understanding-mls-data-licensing-for-using-our-apis-12fknh6/); [RISMedia on HAR.com](https://www.rismedia.com/2026/04/16/repliers-partners-with-the-har-com-to-expand-real-time-mls-data-access/)
- [SimplyRETS FAQ](https://simplyrets.com/faq); [SimplyRETS](https://simplyrets.com/)
- [Realtyna MLS Router](https://realtyna.com/mls-router-api); [Realtyna](https://realtyna.com/mls-solution-on-realtyfeed-platform-and-mls-router)
- [Constellation Data Labs](https://www.cdatalabs.com/products/listing-aggregation); [PRWeb (bhhs.com)](https://www.prweb.com/releases/berkshire-hathaway-homeservices-chooses-constellation1-to-power-bhhs-com-877517153.html); [RISMedia 2022](https://www.rismedia.com/2022/04/22/redfin-partners-constellaion1-power-market-expansion/)
- [Medium: national MLS data](https://medium.com/@patpohler/is-it-possible-to-get-national-mls-data-52ab5ccd89d8); [HousingWire (ListHub)](https://www.housingwire.com/articles/50019-listhub-hosts-90-of-the-nations-mls-sourced-listings/); [PR Newswire 2017 (ATTOM)](https://www.prnewswire.com/news-releases/attom-data-solutions-adds-nationwide-mls-information-powered-by-clear-capital-analytics-to-its-licensing-suite-300423384.html); [aiandrealtors review (RentCast)](https://aiandrealtors.com/review-rentcast)
- IDX Broker: [developer prices](https://developers.idxbroker.com/partnership/prices/); [API](https://developers.idxbroker.com/idx-broker-api/); [SWFLN page](https://www.idxbroker.com/mls/southwest-florida-naples-mls-swfln); coverage claims via [Infina](https://infina.ai/news/broker-idx-guide/), [Showcase IDX comparison](https://showcaseidx.com/showcase-idx-vs-idx-broker-vs-ihomefinder/), [Agent Image](https://www.agentimage.com/blog/ihomefinder-vs-idx-broker-which-idx-real-estate-solution-is-best-for-you)
- iHomefinder: [best IDX providers](https://www.ihomefinder.com/blog/agent-and-broker-resources/best-idx-providers/); [additional IDX fees](https://www.ihomefinder.com/resources/idx-coverage/additional-idx-service-fees)
- Showcase IDX: [Luxury Presence guide](https://www.luxurypresence.com/blogs/showcase-idx-pricing/); [NABOR](https://showcaseidx.com/mls-coverage/naples-area-board-of-realtors-mls-nabor-mls-naples-mls-2/); [Royal Palm Coast](https://showcaseidx.com/mls-coverage/royal-palm-coast-realtor-association-ftmyers); [pass-through fees](https://support.showcaseidx.com/hc/en-us/articles/360003529171-IDX-MLS-Pass-Thru-Fees-Compliance)
- Process and fees: [Canopy MLS data licensing](https://go.canopymls.com/data); [Heartland MLS data feeds](https://kcrar.com/kcrar-members/heartland-mls/data-feeds-and-vendor-inquiries/); [NorthstarMLS](https://northstarmls.com/?p=661); [OneKey](https://support.onekeymls.com/hc/en-us/articles/27251536794644-Data-Delivery-Resources); [PGCAR / Bright](https://pgcar.com/realtor_resources/docs/Bright-MLS-IDX-Billing-Details.pdf); [MLS Import (CRMLS)](https://mlsimport.com/california-regional-mls/); [UPSTAR](https://upstarindiana.com/idx-information/); [MLSListings IDX FAQ](https://support.mlslistings.com/s/article/IDX-FAQ); [BSCMLS IDX policy](https://bscmls.com/idx-policy); [theneuralbase](https://theneuralbase.com/ai-for-real-estate/learn/beginner/mls-data-ecosystem/)
- Data shares: [HousingWire (CRMLS, Stellar, Bright)](https://www.housingwire.com/articles/california-regional-stellar-bright-mls-data-sharing-agreements-real-estate-agents/); [RE Technology](https://retechnology.com/articles/california-mls-data-sharing-update); [HousingWire FMLS–MARIS](https://www.housingwire.com/articles/fmls-maris-data-sharing/); [HousingWire MRED–NoCoast](https://www.housingwire.com/articles/mred-nocoast-mls-partner-to-expand-midwest-market-access/); [Real Estate News Nov 2026](https://www.realestatenews.com/2026/11/05/redistribute-expands-broker-access-stellar-mibor-share-data); [RISMedia Sept 2026](https://www.rismedia.com/2026/09/23/three-mlss-announce-multi-state-access-data-exchange-initiative/); [Columbus REALTORS](https://columbusrealtors.com/news/columbus-and-northwest-ohio-agree-to-mls-data-partnership); [Realcomp data sharing](https://realcomp.com/Products-Services/Services-Products/DataSharing); [Real Estate News March 2026](https://www.realestatenews.com/2026/03/20/crmls-to-give-revenue-back-a-tech-upgrade-for-beachesmls)
- Competitors: [Luxury Presence](https://www.luxurypresence.com/blogs/real-estate-lead-management-software/); [Robinflow](https://www.robinflow.com/guides/boldtrail-pricing-guide); [Real Analytica](https://realanalytica.com/alternatives/real-geeks); [AI Tools Bakery](https://aitoolsbakery.com/blog/sierra-interactive-alternatives/); [Luxury Presence (Placester)](https://www.luxurypresence.com/blogs/idx-website-builders-realtors/); [Placester MLS directory](https://placester.com/mls-directory); [RealEstateBees](https://realestatebees.com/guides/software/idx/websites/)
- [RESO Monthly May 2026](https://www.reso.org/blog/reso-monthly-05-2026/)
