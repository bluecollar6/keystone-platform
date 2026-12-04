# US MLS listing data access routes for a software vendor (state as of December 2026)

Research date: 2026-12-03. Scope: United States. Prices are quoted only where a source states them; anything marked "estimate" is my arithmetic on sourced figures. Many figures come from search-result summaries of the cited pages rather than a full read of the page; those are marked "(snippet)". Vendor-written comparison pages are marked "(vendor claim)".

Reading note on the first market: sources describe two separate Southwest Florida systems. "SWFLAMLS" (Naples/NABOR, Bonita Springs-Estero/CCOR, Matrix) is licensed through Bridge API. "Florida Gulf Coast MLS" (Royal Palm Coast REALTOR Association: Fort Myers and Cape Coral) is described separately. The sources disagree on how the two relate, see question 4 Gaps.

## 1. Which MLS data distribution platforms exist, which MLSs does each serve, and what does each charge the vendor?

### Takeaway
Three platforms carry most large US MLSs: Trestle (Cotality) with 105 MLSs, Bridge Interactive (Zillow) with 141 US and Canadian MLSs, and MLS Grid with 37 MLSs that include several of the largest; Spark (FBS) covers the Flexmls MLSs. A platform is transport and contract plumbing only: the vendor still needs a licence from each MLS, and the platform fee (zero on MLS Grid and Bridge, a monthly per-connection fee on Trestle, a reported $50 per MLS per month on Spark) is added to each MLS's own fee.

### Cited Findings

Trestle (Cotality, formerly CoreLogic)
- 105 "MLS organizations utilizing Trestle for data distribution" and 1,250 technology providers already using it; data refresh under 2 minutes; products are Trestle RESO (Web API), Trestle Direct (native Matrix data), Trestle MCP (AI access), Trestle Share, Trestle Location Insights — [Cotality Trestle product page](https://www.cotality.com/products/trestle)
- The marketplace page gives 105 active MLS organizations, "nearly 100" MLS markets and about 95% coverage of active US listing data (vendor claim) — [Cotality data marketplace](https://www.cotality.com/products/real-estate-data-marketplace)
- Cotality's comparison page gives "100+" MLSs, "nearly 1,000" technology providers (conflicts with 1,250 on the product page), 1,750 data fields, 82,000 lookup values, "100% RESO DD 2.0 certified" — [Cotality: Trestle vs MLS Grid](https://www.cotality.com/compare/cotality-trestle-vs-mls-grid)
- Fee model: brokers and technology providers pay Trestle service fees priced by number of data connections; data licence fees are set separately by each MLS; Trestle is free to the MLS (snippet) — [Cotality data marketplace](https://www.cotality.com/products/real-estate-data-marketplace); [Cotality: enhance MLS value](https://www.cotality.com/solutions/enhance-mls-value)
- Cotality's own pricing table did not render in my fetch ("No items found"). Stated prices come from third parties: Miami REALTORS lists Trestle at $30/month (broker, own data), $100/month (broker, MLS-wide feed) and $85/month per feed for vendors — [Miami REALTORS IDX and API pricing](https://www.miamirealtors.com/mls/webapi/pricing/)
- A third-party catalogue reports technology-provider connections at $125 to $250/month by tier (Small to X-Large) (snippet, unverified against Cotality) — [fitgap](https://us.fitgap.com/products/032513/corelogic-listing-management-platform); a 29 Sept 2026 pricing roundup reports $100 to $175 per technology-provider connection — [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost). These two conflict with each other and with Miami's $85.
- Older figure: $75 per MLS feed per month for tech vendors at launch (2017, outdated) (snippet) — [Inman 2017](https://www.inman.com/2017/03/24/corelogics-trestle-now-open-for-business-will-tech-vendors-bite/)
- CRMLS distributes through Trestle: brokers get two Trestle feeds free, further IDX feeds are $85/month through Trestle, and CRMLS's own IDX fee is $7 per website URL after the first two (snippet, third-party) — [MLS Import](https://mlsimport.com/california-regional-mls/)
- Rate limits: Trestle does not publish hard per-second limits according to a third-party catalogue (snippet, unverified) — [apis.io](https://apis.io/rate-limits/corelogic/corelogic-rate-limits/)

Bridge Interactive (Zillow Group, via ShowingTime+)
- 141 MLSs in the US and Canada integrated; about 1 million industry members get data access through Bridge; part of Zillow Group since 2016; "1st API to be certified platinum by RESO"; Bridge Agreement Management offers digital multi-party signing (page undated) — [ShowingTime: Bridge Interactive](https://showingtime.com/solutions/data-distribution)
- Bridge does not charge vendors: Miami REALTORS lists "Vendors – NO Additional Cost" for Bridge — [Miami REALTORS pricing](https://www.miamirealtors.com/mls/webapi/pricing/); a third-party catalogue says Bridge charges no service fee to vendors or brokerages, MLSs may charge their own licence fees (snippet) — [apis.io Bridge pricing](https://apis.io/plans/bridge-interactive/bridge-interactive-plans-pricing/)
- Access is invite-only per MLS; Zillow asks vendors to contact it for the current list of MLS integrations (snippet) — [Zillow Group developers: MLS listings](https://zillowgroup.com/developers/api/mls-broker-data/mls-listings)
- Older Bridge docs (v2019) listed 2,000 requests per application per 5 minutes and 60 requests per user per 60 seconds (snippet; the page now returns 404, so treat as historical) — [Bridge docs v2019.2.18](https://docs.bridgeapi.io/v2019.2.18/docs/rate-limits)
- SWFLAMLS (Naples, Bonita, Cape Coral boards in IDX Broker's feed) is delivered by Bridge API as a Web API feed — [IDX Broker SWFLN page](https://www.idxbroker.com/mls/southwest-florida-naples-mls-swfln)

MLS Grid
- 37 originating systems listed in the developer docs: actris (Unlock MLS, Austin), carolina (Canopy), eciar, flinthills, highland, hmls (Heartland, Kansas City), ires, irmls (Indiana Regional), lascruces, lbor, lsar, maris2 (MARIS, St. Louis), mfrmls (Stellar MLS, Florida), mibor (Indianapolis), mlsok, mred (Chicago), neirbr, nira, nocoast, northstar (Minnesota), nwmls (Washington), onekey2 (OneKey, New York), paar, pacmls, pikewayne, prairie, ranw, realtrac (Nashville), recolorado, rmlsa, rrar, sarmls, sckansas, scranton, somo, spartanburg, sunflower — [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- No platform fee: "users pay only the license fee their MLS requires"; MLS Grid collects each MLS's fee on its behalf; one standard licence agreement covers IDX, VOW and back-office feeds; every party with data access signs through the online portal — [MLS Grid FAQ](https://www.mlsgrid.com/faq)
- A broker belonging to several MLS Grid MLSs signs one agreement covering all their IDX listings — [MLS Grid FAQ](https://www.mlsgrid.com/faq)
- Some MLS Grid members also offer Trestle and Bridge: Unlock MLS (Austin) lets vendors pick MLS Grid, Trestle or Bridge after registering on MLS Grid, and requires "at least one active Unlock MLS subscriber ready to sign up" — [Unlock MLS data licensing](https://www.unlockmls.com/data-licensing). Stellar offers MLS Grid and Bridge — [Stellar MLS data delivery](https://www.stellarmls.com/data-delivery)
- One SEO-style blog claims MLS Grid is a "single agreement covering 500+ MLSs" (snippet) — [SaasDash](https://saasdash.ai/blog/proptech-saas-mls-integration-blockers); contradicted by the 37 systems in [MLS Grid's own docs](https://docs.mlsgrid.com/llms-full.txt). Treat the 500+ figure as wrong.

Spark API / FBS Flexmls
- FBS operates Flexmls for more than 120 MLSs (third-party catalogue, snippet) — [apis.io Spark](https://apis.io/providers/spark-platform/)
- Developer registration is free (snippet) — [Spark FAQ](https://sparkplatform.com/docs/overview/faq); an older (alpha) copy of the FAQ states API access costs $50 per month per MLS, with multiple keys for one MLS billed once (snippet, may be stale) — [Spark alpha FAQ](https://alpha.sparkplatform.com/docs/overview/faq)
- Live data needs an MLS-approved data plan bought through the Spark Datamart under an IDX, VOW or Private role; not every MLS offers plans, in which case the developer contacts the MLS (snippet) — [Spark set up access](https://sparkplatform.com/docs/overview/set_up_access)
- FBS scheduled RETS feeds not linked to a Spark developer account for suspension from 1 March 2026 (snippet) — [FBS notice](https://wpstage2.flexmls.com/platform/?p=14041)
- Example Flexmls MLS: realMLS (Northeast Florida) charges $72/year each for IDX, VOW, back-office and brokerage data licences; the vendor submits the request in Spark and the broker approves it by email — [realMLS data licensing](https://realmls.com/?p=548)

MLS Aligned
- Formed in 2018 by ARMLS, MetroMLS, MLSListings, RMLS and UtahRealEstate.com as a shared data platform; data stays under the control of MLSs, brokers and agents (snippet; 2018 press release) — [PRWeb 2018](https://www.prweb.com/releases/mls_aligned_five_leading_mlss_launch_a_single_platform_to_solve_data_problems_in_the_real_estate_industry/prweb15770806.htm)

Whole-market context
- 481 US MLSs as of 31 Dec 2025, below 500 for the first time (snippet) — [Real Estate Almanac 2026](https://www.realestatealmanac.com/multiple-listing-services/2026); a T3 Sixty release gives 484 (snippet) — [Yahoo Finance / T3 Sixty](https://finance.yahoo.com/news/mls-local-association-counts-fall-140000288.html)
- 20 MLSs (4% of the count) serve 50% of all MLS subscribers (snippet) — [Yahoo Finance / T3 Sixty](https://finance.yahoo.com/news/mls-local-association-counts-fall-140000288.html)
- Bright MLS reported as largest by subscribers at 101,100, the first change at the top since 2019 (snippet, from an earlier Almanac edition, probably 2025) — [PR Newswire / T3 Sixty](https://www.prnewswire.com/news-releases/record-gap-emerges-between-mls-subscribers-and-realtor-members-302472612.html). Older counts: CRMLS over 110,000 and Bright over 98,000 (Feb 2022) — [Business Wire 2022](https://www.businesswire.com/news/home/20220209005629/en/Two-Largest-Multiple-Listing-Services-in-the-Country-Form-Alliance); Stellar 75,000+ (Nov 2022 headline, snippet) — [Brevitas](https://brevitas.com/blog/top-multiple-listing-services-mls-in-the-united-states)
- RESO reported 62.1% of US MLS subscribers converted to Web API and 75.9% committed as of March 2026 (snippet; I could not open the leaderboard page itself) — [RESO](https://www.reso.org/?p=38782)

### Inferences
- With 20 MLSs holding half of all subscribers, "listing data for the majority of US agents" is a problem of roughly 20 to 25 licences, not 481. A RESO Web API client that speaks to Trestle, Bridge, MLS Grid and Spark reaches nearly all of them technically; the constraint is licensing, not integration.
- MLS Grid is the cheapest platform to stand on (no platform fee, one master agreement, one billing relationship) and its 37 members include Stellar, MRED, NWMLS, OneKey, NorthstarMLS, REcolorado, Canopy, MARIS, Unlock, Heartland, MIBOR and Realtracs. It is the natural second step after Southwest Florida.
- Platform counts overlap (Unlock and Stellar each appear on two or three platforms), so 105 + 141 + 37 + 120 cannot be added.

### Gaps
- No source gave agent or subscriber totals per platform except Bridge's "about 1 million industry members". Trestle's "95% of active US listing data" is a vendor claim that does not fit with 105 of 481 MLSs unless measured differently.
- Cotality's current Trestle price list for technology providers could not be read (the pricing block did not render); third-party figures range from $85 to $250 per connection per month.
- No current Bridge MLS list is public (invite-only). No current official Spark price list was found.
- Nothing found on Paragon/ICE, Rapattoni or Stratus (Realtyna) as vendor-facing data platforms: counts, fees and process are unsourced here.
- I found no evidence of what MLS Aligned offers vendors in 2026 or whether it is still active; the only source is from 2018.
- The 2026 ranked list of MLSs by subscribers (Real Estate Almanac tier pages) was not read; subscriber counts above are dated 2022 to 2025.

## 2. Which API aggregators normalise many MLSs behind one API?

### Takeaway
No aggregator found removes the per-MLS vendor licence for a multi-tenant SaaS that stores data: Repliers, SimplyRETS and Realtyna all require either the vendor's own licence per MLS or per-MLS approval of each site. Aggregators save engineering (normalisation, replication, media), not licensing; the only "no licence" mode found (Repliers Option B) forbids copying data into the vendor's database.

### Cited Findings

Repliers
- Integrated with over 50 MLSs across the US and Canada; additional MLSs can be integrated in 1 to 2 weeks (snippet) — [Repliers: US data](https://help.repliers.com/en/article/do-you-provide-data-in-the-united-states-of-america-szc6zm/)
- Standard plan 199 USD per month for a US MLS; plans are per single MLS; vendors pay by number of MLSs they are approved for, not by number of agents; no per-request billing — [Repliers pricing Q&A](https://help.repliers.com/en/article/qa-related-to-pricing-1hbxiq3/). A Sept 2026 roundup lists $199, $299 and $399 per month for one MLS plus a free preview plan — [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost)
- Vendor Option A (vendor holds its own MLS data feed, Repliers added as consultant/vendor): pay Repliers per MLS regardless of subscriber count; each MLS includes 1M API requests per month, overage billed linearly per extra 1M; suited to many low-priced subscribers — [Repliers vendor guide](https://help.repliers.com/en/article/guide-to-partnering-with-repliers-as-a-real-estate-technology-vendor-1uz5iyz/)
- Vendor Option B (Repliers holds the feed): pay per subscriber per month; Repliers handles compliance and licensing; access is granted to the subscriber, not the vendor; "Data may not be copied into your own database"; each MLS must be checked for support — [Repliers vendor guide](https://help.repliers.com/en/article/guide-to-partnering-with-repliers-as-a-real-estate-technology-vendor-1uz5iyz/)
- Repliers warns that MLS licence costs are fixed per market, so a market with too few customers can cost more than it earns; it advises starting with a few priority markets — [Repliers vendor guide](https://help.repliers.com/en/article/guide-to-partnering-with-repliers-as-a-real-estate-technology-vendor-1uz5iyz/)
- A vendor licence must be obtained independently from each MLS and Repliers does not assist with those applications; an agent's or broker's own licence cannot be used to power a product for other agents (snippet) — [Repliers: MLS data licensing](https://help.repliers.com/en/article/understanding-mls-data-licensing-for-using-our-apis-12fknh6/)
- Repliers announced a partnership with HAR.com in April 2026 (snippet) — [RISMedia](https://www.rismedia.com/2026/04/16/repliers-partners-with-the-har-com-to-expand-real-time-mls-data-access/)

SimplyRETS
- Provides no coverage of its own: the customer supplies RETS or RESO Web API credentials from each MLS; works with any standard feed; a separate feed per MLS, normalised into one API; will sign a vendor or data access agreement where an MLS requires one — [SimplyRETS FAQ](https://simplyrets.com/faq)
- Limits: no more than 5 concurrent API requests, plus a daily request limit by account type; one-time setup fee per feed, charged after QA — [SimplyRETS FAQ](https://simplyrets.com/faq)
- Prices: $49, $99 or $199 per month and a $99 one-time connection fee per feed (Sept 2026 roundup) — [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost); multi-MLS add-on tiers of $25, $50 or $100 per month (snippet) — [SimplyRETS](https://simplyrets.com/). A search snippet mentioned a $199 connection fee, which conflicts with $99.

Realtyna MLS Router / RealtyFeed
- 150+ MLSs across the USA and Canada; RESO Web API 2.0 certified; data refresh every 10 minutes or less; image CDN; plans listed at $1 (Pro), $49 (Smart), $149 (Ultra), $499 (Mega), billing period not stated; an FAQ on the same page mentions $99/month — [Realtyna MLS Router](https://realtyna.com/mls-router-api)
- Each website must be approved by its MLS; replication is available only at the approving MLS's discretion; reselling is prohibited — [Realtyna MLS Router](https://realtyna.com/mls-router-api)
- Search summary of other Realtyna pages: from $99/month plus per-MLS data fees, a $950 activation fee waived for already-supported MLSs, tiered by MLS count (snippet) — [Realtyna](https://realtyna.com/mls-solution-on-realtyfeed-platform-and-mls-router)

Constellation1 / Constellation Data Labs
- RESO-style OData listings API (Property, Member, Office, Media, OpenHouse); marketing claims 25M+ listings and 100% US listing coverage with a 5-minute average refresh (vendor claim, snippet) — [Constellation Data Labs](https://www.cdatalabs.com/products/listing-aggregation); its bhhs.com deployment was described as 25 million listings from more than 300 MLSs (snippet) — [PRWeb](https://www.prweb.com/releases/berkshire-hathaway-homeservices-chooses-constellation1-to-power-bhhs-com-877517153.html); Redfin used it for market expansion in 2022 — [RISMedia 2022](https://www.rismedia.com/2022/04/22/redfin-partners-constellaion1-power-market-expansion/)

ListHub (Move / Realtor.com)
- A syndication network, not an IDX source: brokers opt in to send their own listings to publishers; described as about 600 MLSs but only for brokers who choose to share; a dated estimate put a national feed at about $7k/month (snippet; article could not be opened, date about 2015) — [Medium: national MLS data](https://medium.com/@patpohler/is-it-possible-to-get-national-mls-data-52ab5ccd89d8)
- Older claim of hosting 90% of MLS-sourced listings (snippet, old) — [HousingWire](https://www.housingwire.com/articles/50019-listhub-hosts-90-of-the-nations-mls-sourced-listings/)

ATTOM and RentCast (property-data vendors, not IDX)
- ATTOM added MLS information through Clear Capital in 2017, claimed 85% national coverage then (snippet) — [PR Newswire 2017](https://www.prnewswire.com/news-releases/attom-data-solutions-adds-nationwide-mls-information-powered-by-clear-capital-analytics-to-its-licensing-suite-300423384.html)
- RentCast API tiers reported at $74, $199 and $449 per month with per-request overage; listing data is a scheduled snapshot, not a live MLS feed (snippet, third-party reviews) — [aiandrealtors review](https://aiandrealtors.com/review-rentcast)

### Inferences
- For this product (agent IDX sites plus a CRM that stores listings, saved searches and alerts in Convex), Repliers Option B and any "plugin only" mode is unsuitable because data may not be copied into the vendor's database. Repliers Option A or SimplyRETS fit technically, but both add $49 to $399 per MLS per month on top of the MLS's own licence fee and replace work the product's RESO client already does.
- An aggregator pays for itself only where the MLS has no modern platform (non-RESO, RETS-only or bespoke) or where engineering time for normalisation is scarcer than cash.
- ListHub, ATTOM, RentCast and Datafiniti-type sources do not grant IDX display rights tied to a participant broker, so they cannot be the basis for agent IDX search. This is an inference from how they are described; no source said so in those words.

### Gaps
- No sourced facts found for Datafiniti, HomeJunction (as an API), Zillow Group public listing APIs for vendors, or a Realtor.com vendor API. Constellation1 pricing and licence model (whether the vendor still needs each MLS's licence) not found.
- Repliers' and Realtyna's current US-only MLS lists were not obtained; both counts mix US and Canada.
- Repliers Option B per-subscriber price not published.

## 3. Which white-label IDX providers can be embedded or used through an API?

### Takeaway
IDX Broker, iHomefinder, Showcase IDX and Buying Buddy cover the most MLSs (hundreds each, counts disputed) and hold the vendor licences themselves, but their retail prices ($49 to $169 per agent per month) are at or above this product's $49 Solo price, and none was found to permit bulk copying of listings into a third party's database.

### Cited Findings
- IDX Broker: Core $60, Engage $99, Elite $149 per month (Sept 2026) — [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost). Developer partner programme: $100 one-time sign-up; client setup fee ($100) waived under a partner account; Core $110/month for 3 to 10 agents and $300 for 201 to 250 agents; each extra MLS $30/month on top of MLS fees; API free with a key, limited to 500 calls per hour per key on Platinum and 300 on Lite (snippet) — [IDX Broker developer prices](https://developers.idxbroker.com/partnership/prices/); [IDX Broker API](https://developers.idxbroker.com/idx-broker-api/)
- IDX Broker for the Southwest Florida Naples feed (boards: Bonita, NABOR, Cape Coral): $250 MLS setup fee, $21/month data management fee, Bridge API feed, sold data for 36 months — [IDX Broker SWFLN](https://www.idxbroker.com/mls/southwest-florida-naples-mls-swfln)
- IDX Broker coverage claims conflict: "over 650 boards across the US and Canada" (blog, snippet) — [Infina](https://infina.ai/news/broker-idx-guide/); "more than 550 MLS data sets" per a competitor (snippet) — [Showcase IDX comparison](https://showcaseidx.com/showcase-idx-vs-idx-broker-vs-ihomefinder/); "over 1,500 MLS data sets" in another reseller post (snippet) — [Agent Image](https://www.agentimage.com/blog/ihomefinder-vs-idx-broker-which-idx-real-estate-solution-is-best-for-you)
- iHomefinder: over 600 MLS boards (reseller claim, snippet) — [Agent Image](https://www.agentimage.com/blog/ihomefinder-vs-idx-broker-which-idx-real-estate-solution-is-best-for-you); plan prices not published, extra MLS $25/month (one agent) or $50/month (two or more) — [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost); Essentials cited at $169/month on other iHomefinder pages (snippet) — [iHomefinder](https://www.ihomefinder.com/blog/agent-and-broker-resources/best-idx-providers/); some boards charge direct fees paid to the board, not through iHomefinder — [iHomefinder additional IDX fees](https://www.ihomefinder.com/resources/idx-coverage/additional-idx-service-fees)
- Showcase IDX: from $94.95 or $124.95 per month, no setup fee, MLS pass-through typically $0 to $33/month — [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost); coverage "400+ MLSs" per a vendor-tied guide (snippet) — [Luxury Presence](https://www.luxurypresence.com/blogs/showcase-idx-pricing/); its own older page says 71 MLS markets, 950K agents, 19 of the 20 largest MLSs (page cites 2021 figures, snippet) — [Showcase IDX](https://showcaseidx.com/showcase-idx-vs-idx-broker-vs-ihomefinder/)
- Showcase IDX in Southwest Florida: NABOR charges a $250 new-agreement setup fee and a $15/month pass-through; Royal Palm Coast (Fort Myers) $5/month (snippet) — [Showcase IDX NABOR](https://showcaseidx.com/mls-coverage/naples-area-board-of-realtors-mls-nabor-mls-naples-mls-2/); [Showcase IDX Royal Palm Coast](https://showcaseidx.com/mls-coverage/royal-palm-coast-realtor-association-ftmyers)
- Buying Buddy: $49 or $77 per month, no setup fee — [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost)
- Realtyna MLS On The Fly (Organic IDX family): $99/month for Tier 1 MLSs and $850 one-time setup — [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost)

### Inferences
- At 300 to 500 API calls per hour per key, the IDX Broker API cannot replicate an MLS; it is built for lead and saved-search sync and for rendering the vendor's hosted pages, not for populating another database.
- White-label IDX at retail costs more than the $49 Solo tier, so it only works as a pass-through add-on or with a negotiated wholesale rate. It is a way to offer long-tail MLSs without a licence, not the main route.
- SEO: hosted or framed IDX pages live on the IDX vendor's system (subdomain or script-injected), so the agent's own domain gains less indexable listing content than with replicated data rendered by the product. No source measured this; it is a reasoned expectation.

### Gaps
- No source confirmed whether any of these providers contractually allows listings to be copied into the vendor's own database or CRM. IDX Broker's developer price page did not render in full.
- Buying Buddy, iHomefinder and Home Junction MLS counts and API terms not found. Wholesale or OEM pricing for any provider not found.
- No sourced SEO comparison (indexing of IDX subdomain pages against native pages) found.

## 4. What is the usual licensing process per MLS, and what does it cost?

### Takeaway
The pattern is constant: the vendor registers (often on the platform), signs the MLS's or platform's data licence, then each participating broker (and sometimes the agent) countersigns for their own site, the MLS approves, and the product is subject to display-rule review and audits. Fees vary by two orders of magnitude, from $72 a year (realMLS) to $7,500 a year per product (Stellar) and $12,000 to $18,000 a year (ARMLS vendor product).

### Cited Findings

Process
- MLS Grid sequence (Canopy, Heartland): vendor creates an MLS Grid account, adds a subscription matching the data use, digitally signs the MLS Grid Master Data License Agreement, adds the participant (broker) and subscriber (agent) as a customer, they sign after the vendor, and the MLS gives final approval — [Canopy MLS data licensing](https://go.canopymls.com/data); [Heartland MLS data feeds](https://kcrar.com/kcrar-members/heartland-mls/data-feeds-and-vendor-inquiries/)
- Canopy compliance review: new vendors must provide sample URLs and screenshots; brokerage branding must be more prominent than agent or team branding; vendors must disclose printed-material and statistics uses; non-participant licences need Board of Directors approval — [Canopy MLS data licensing](https://go.canopymls.com/data)
- Stellar: MLS Grid or Bridge API access "requires a three party agreement between the Broker, Vendor … and Stellar MLS"; a vendor needs a separate agreement for each broker it works with; applicants must demonstrate a working product (a sample data set is available during development); vendor products require at least one active Stellar broker client, routine audit checks and a quarterly list of shared clients — [Stellar MLS data delivery](https://www.stellarmls.com/data-delivery)
- Unlock MLS (Austin): vendor must have at least one active subscriber ready to sign; pricing is disclosed only after MLS Grid staff verify the application — [Unlock MLS data licensing](https://www.unlockmls.com/data-licensing)
- Spark/Flexmls MLSs: the vendor submits the request in Spark, the broker approves through an email link — [realMLS data licensing](https://realmls.com/?p=548)
- Timelines (secondary, non-authoritative blogs): 2 to 4 weeks for IDX access through a sponsoring broker; 4 to 8 weeks through Bridge; 8 to 16 weeks for a CoreLogic vendor agreement; 90 to 180 days for a direct licence at a single regional MLS; 3 to 18 months for analytics or AVM licences (snippet) — [SaasDash](https://saasdash.ai/blog/proptech-saas-mls-integration-blockers); [theneuralbase](https://theneuralbase.com/ai-for-real-estate/learn/beginner/mls-data-ecosystem/)

Fee examples (vendor-facing unless stated)

| MLS | Platform | Vendor fee as stated | Source |
|---|---|---|---|
| Stellar MLS (FL) | MLS Grid, Bridge | Vendor product $7,500/year, plus $2,500 per additional product. Broker back office or VOW $450 per office per year, capped at $7,500. No Stellar fee listed for IDX itself | [Stellar](https://www.stellarmls.com/data-delivery) |
| Miami REALTORS (FL) | Bridge, Trestle | Vendor IDX Plus by client count per year: 1-10 $1,310; 11-25 $2,948; 26-50 $5,242; 51-100 $6,825; 101-200 $10,763; 401-500 $22,575; 901-1000 $42,263; 1001-3000 $61,425; 3001-9999 $102,375. Vendor VOW/back office: 1-10 $1,703 up to $133,088. Trestle adds $85/month per vendor feed; Bridge adds nothing | [Miami REALTORS](https://www.miamirealtors.com/mls/webapi/pricing/) |
| SWFLAMLS Naples feed (FL) | Bridge | $250 setup and $21/month (as passed through by IDX Broker); NABOR $250 agreement setup and $15/month (as passed through by Showcase IDX) | [IDX Broker](https://www.idxbroker.com/mls/southwest-florida-naples-mls-swfln); [Showcase IDX](https://showcaseidx.com/mls-coverage/naples-area-board-of-realtors-mls-nabor-mls-naples-mls-2/) |
| realMLS (NE Florida) | Spark, RETS | $72/year per licence type (IDX, VOW, back office, brokerage data) | [realMLS](https://realmls.com/?p=548) |
| Canopy MLS (NC/SC) | MLS Grid | IDX, VOW or back office: $500 setup, $100/month each. Non-participant licence $1,000 setup, $1,200/quarter | [Canopy](https://go.canopymls.com/data) |
| Heartland MLS (Kansas City) | MLS Grid | IDX or VOW $100 setup, $175/month. Back office $325 setup, $400/month | [Heartland](https://kcrar.com/kcrar-members/heartland-mls/data-feeds-and-vendor-inquiries/) |
| NorthstarMLS (MN) | MLS Grid | New vendor: $1,000 development fee plus $500 startup fee. Monthly by customers using the data: 1 user $125; 2-9 $250; 10-100 $400; 101+ $500 | [NorthstarMLS](https://northstarmls.com/?p=661) |
| OneKey MLS (NY) | MLS Grid | $250/month for the feed plus $20/month per licence (snippet; page returned 403) | [OneKey](https://support.onekeymls.com/hc/en-us/articles/27251536794644-Data-Delivery-Resources) |
| ARMLS (AZ) | — | Vendor product $1,000 to $1,500/month. Brokers: five feeds free, extra feeds $150/month each | [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost) |
| REcolorado (CO) | MLS Grid | IDX content $500 establishment fee then $150/month. VOW or all content $1,500 then $500/month | [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost) |
| MLS PIN (New England) | — | Vendor $525/month. Broker $100/month | [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost) |
| Bright MLS (Mid-Atlantic) | — | $1,000/year per product or feed, or $7,500/year per product plus $200 per brokerage above 20 (snippet; document dated January 2018, so stale) | [PGCAR / Bright](https://pgcar.com/realtor_resources/docs/Bright-MLS-IDX-Billing-Details.pdf) |
| CRMLS (CA) | Trestle | $85/month via Trestle per IDX feed beyond a broker's two free feeds; $7 per website URL after the first two (snippet, third-party; broker-side, vendor licence fee not found) | [MLS Import](https://mlsimport.com/california-regional-mls/) |
| IRMLS (Indiana) | MLS Grid | Web API vendor account: $250 one-time setup, $600/year (snippet) | [UPSTAR](https://upstarindiana.com/idx-information/) |
| MLSListings (Silicon Valley) | — | Approved IDX vendors billed quarterly, "around $100 a month on up" by customer count and feed type (snippet) | [MLSListings IDX FAQ](https://support.mlslistings.com/s/article/IDX-FAQ) |
| BSCMLS | — | $200/month data feed fee (snippet) | [BSCMLS IDX policy](https://bscmls.com/idx-policy) |

- A secondary blog puts large-MLS commercial licences at $5,000 a year (small regional) to $200,000+ a year (CRMLS, Bright) depending on commercial scope, and direct Web API setup at $2,500 to $5,000 per board (snippet, unverified and not matched by any fee schedule above) — [SaasDash](https://saasdash.ai/blog/proptech-saas-mls-integration-blockers)

### Inferences
- Three fee shapes exist: flat per product (Stellar, Bright, ARMLS, MLS PIN), flat per feed with setup (Canopy, Heartland, REcolorado, IRMLS), and scaled by client count (Miami, Northstar, OneKey). The scaled ones start cheap and are the easiest to enter with few customers; Stellar and ARMLS carry the heaviest entry cost.
- Every MLS that publishes a process requires an existing local broker or subscriber client before it will approve the vendor (Stellar and Unlock say so outright). A market cannot be licensed speculatively; each new MLS needs a first customer in hand, which sets the order of expansion.
- Per-broker countersignature means onboarding has an unavoidable manual step per customer per MLS. The product needs an onboarding state for "awaiting broker signature / MLS approval".

### Gaps
- No published vendor fee schedule found for HAR, NTREIS, MRED, NWMLS, FMLS, Realcomp, or CRMLS's vendor licence. Bright's only figure is from 2018.
- No official fee schedule or vendor agreement found for the Florida Gulf Coast MLS (Royal Palm Coast) or for SWFLAMLS directly; figures above are pass-through fees quoted by IDX vendors. Sources conflict on naming: one calls the combined Fort Myers/Cape Coral feed "Southwest Florida MLS (formerly SunshineMLS)" on Matrix RETS, another says SWFLAMLS Matrix data is licensed "exclusively via BridgeAPI" through CCOR — [DMR Media](https://www.dmrmedia.org/mls-integrations/southwest-florida-mls); [MLS Import: Bonita Springs-Estero](https://mlsimport.com/bonita-springs-estero-realtors/). Which body licenses which feed must be confirmed with the MLS.
- No MLS published an approval timeline. All timeline figures are from non-authoritative blogs.
- Audit frequency and penalties per MLS not found beyond Stellar's "routine audit checks" and quarterly client list.

## 5. Does any national or multi-MLS licence exist?

### Takeaway
No national licence exists. The closest things are MLS Grid's single master agreement (one contract and one rule set, but still per-MLS subscription, fee and approval across its 37 MLSs) and reciprocal data shares between MLSs, which extend what subscribers can see, not what a vendor is licensed to display.

### Cited Findings
- MLS Grid: "one standard license agreement" for IDX, VOW and back-office; one set of rules and display guidelines; each MLS still approves each request and sets its own fee — [MLS Grid FAQ](https://www.mlsgrid.com/faq); [Canopy](https://go.canopymls.com/data)
- Trestle and Bridge provide contract automation (digital multi-party signing, MLSs may use standard contracts or their own), not a shared licence — [Cotality Trestle](https://www.cotality.com/products/trestle); [ShowingTime Bridge](https://showingtime.com/solutions/data-distribution)
- CRMLS has reciprocal data-sharing agreements with Bright MLS and Stellar MLS, giving "nearly 300,000 real estate professionals" access to listing data outside their home MLS (snippet) — [HousingWire](https://www.housingwire.com/articles/california-regional-stellar-bright-mls-data-sharing-agreements-real-estate-agents/)
- CRMLS withdrew from CARETS in favour of reciprocal data shares with any California MLS; no fees in the MLSListings–CRMLS share (snippet, older) — [RE Technology](https://retechnology.com/articles/california-mls-data-sharing-update)
- Other 2025–2026 shares reported: FMLS–MARIS, MRED–NoCoast, Stellar–MIBOR, a three-MLS multi-state exchange (Sept 2026), Columbus–Northwest Ohio on Flexmls from 4 May 2026 (snippets, headlines only) — [HousingWire FMLS–MARIS](https://www.housingwire.com/articles/fmls-maris-data-sharing/); [HousingWire MRED–NoCoast](https://www.housingwire.com/articles/mred-nocoast-mls-partner-to-expand-midwest-market-access/); [Real Estate News Nov 2026](https://www.realestatenews.com/2026/11/05/redistribute-expands-broker-access-stellar-mibor-share-data); [RISMedia Sept 2026](https://www.rismedia.com/2026/09/23/three-mlss-announce-multi-state-access-data-exchange-initiative/); [Columbus REALTORS](https://columbusrealtors.com/news/columbus-and-northwest-ohio-agree-to-mls-data-partnership)
- Realcomp (Michigan) lists MichRIC among its data-sharing partners (snippet) — [Realcomp data sharing](https://realcomp.com/Products-Services/Services-Products/DataSharing)
- REdistribute (CRMLS a partner) sells MLS data to institutional users and returns revenue to MLSs; CRMLS began redistributing listing-data revenue to brokerages in April 2026 (snippet) — [Real Estate News March 2026](https://www.realestatenews.com/2026/03/20/crmls-to-give-revenue-back-a-tech-upgrade-for-beachesmls)
- MLS Aligned (ARMLS, MetroMLS, MLSListings, RMLS, UtahRealEstate.com, 2018) was a shared data platform, not a vendor licence (snippet) — [PRWeb 2018](https://www.prweb.com/releases/mls_aligned_five_leading_mlss_launch_a_single_platform_to_solve_data_problems_in_the_real_estate_industry/prweb15770806.htm)

### Inferences
- Data shares do not help a vendor directly: IDX rights follow the participant broker's home MLS, so whether shared listings may be shown on that broker's IDX site depends on each share's terms. This needs checking share by share; no source addressed it.
- Consolidation (481 MLSs, down from about 580 to 645 in older counts) steadily reduces the number of licences needed for a given share of agents.

### Gaps
- Whether reciprocal shares (CRMLS–Bright–Stellar and others) carry IDX display rights for vendors was not found.
- REdistribute is for institutional, non-display data; whether it licenses to SaaS vendors for IDX was not established.
- Nothing found on any Bright or Stellar "partnership" licence for vendors beyond the shares above.

## 6. How do established competitors report their MLS coverage, and how long did it take them?

### Takeaway
Only BoldTrail/kvCORE has a widely repeated figure (600+ MLS boards, from third-party pages); the others publish no count and price extra feeds at $10 to $25 per board per month. No source gave the time any of them took to reach that coverage.

### Cited Findings
- BoldTrail (kvCORE): "600+" MLS boards or integrations, per a competitor's blog and two comparison guides (snippet; not from BoldTrail itself) — [Luxury Presence](https://www.luxurypresence.com/blogs/real-estate-lead-management-software/); [Robinflow](https://www.robinflow.com/guides/boldtrail-pricing-guide). BoldTrail passes MLS feed fees of $10 to $25 per board to subscribers (snippet) — [Robinflow](https://www.robinflow.com/guides/boldtrail-pricing-guide)
- Real Geeks: IDX feeds at $10 per MLS board per month on a $399/month base plus $500 setup (snippet) — [Real Analytica](https://realanalytica.com/alternatives/real-geeks)
- Sierra Interactive: one MLS feed included per tier, additional feeds $25 each; multi-state coverage is a recurring complaint from expanding teams (snippet) — [AI Tools Bakery](https://aitoolsbakery.com/blog/sierra-interactive-alternatives/)
- Placester: IDX/MLS integration adds $25/month per feed on a $59/month base (snippet) — [Luxury Presence](https://www.luxurypresence.com/blogs/idx-website-builders-realtors/); Placester publishes an MLS directory — [Placester MLS directory](https://placester.com/mls-directory)
- Lofty: "hundreds of MLS feeds across the US and Canada", updated hourly (guide about four years old, snippet) — [RealEstateBees](https://realestatebees.com/guides/software/idx/websites/)
- Redfin, a national brokerage, used Constellation1's aggregated feed for market expansion in 2022 instead of building every feed itself — [RISMedia 2022](https://www.rismedia.com/2022/04/22/redfin-partners-constellaion1-power-market-expansion/)

### Inferences
- Competitors treat an MLS feed as a small per-board pass-through ($10 to $25/month) to the customer. That is the market's accepted pricing shape and suggests an "additional MLS" add-on rather than absorbing licence fees into the base plan.
- 600+ boards exceeds the 481 MLSs now operating, so the BoldTrail figure counts boards or associations, or is stale. Coverage counts across the industry are not comparable.

### Gaps
- No coverage count found for CINC, Luxury Presence, Sierra Interactive, Real Geeks or Placester, and no first-party figure for BoldTrail or Lofty.
- No source on how long any competitor took to reach its coverage. No engineering blog describing the licensing process at a named proptech company was found; the only "experience" material was from SEO-style blogs.

## 7. What is a realistic phased plan and cost model?

### Takeaway
Direct licensing through MLS Grid, Bridge and Trestle is the cheaper route for a product that already has a RESO client, because every aggregator fee found is added to, not substituted for, the MLS licence. Fixed cost per market, not engineering, decides the order: enter a market only when a first broker customer exists, starting with the cheap client-scaled MLSs and treating Stellar ($7,500/year) and ARMLS ($12,000+/year) as markets that need about 13 and 20+ Solo customers respectively to break even.

### Cited Findings
- Per-market licence costs are fixed, so thin markets lose money; start with priority markets — [Repliers vendor guide](https://help.repliers.com/en/article/guide-to-partnering-with-repliers-as-a-real-estate-technology-vendor-1uz5iyz/)
- 20 MLSs serve 50% of subscribers (snippet) — [Yahoo Finance / T3 Sixty](https://finance.yahoo.com/news/mls-local-association-counts-fall-140000288.html)
- Aggregator add-on cost per MLS: Repliers $199 to $399/month; SimplyRETS $49 to $199/month plus $99 connection — [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost)
- Platform cost: MLS Grid none — [MLS Grid FAQ](https://www.mlsgrid.com/faq); Bridge none — [Miami REALTORS](https://www.miamirealtors.com/mls/webapi/pricing/); Trestle $85/month per vendor feed at Miami — [Miami REALTORS](https://www.miamirealtors.com/mls/webapi/pricing/)
- Per-MLS vendor fees: see the table in question 4.

### Inferences (all figures below are estimates built from the sourced fees above)
- Annual first-year vendor cost per market, from published schedules: realMLS $72; IRMLS $850; SWFLAMLS about $500 (if the $250 + $21/month pass-through reflects the MLS's fee); Miami $1,310 at 1 to 10 clients (+$1,020 if via Trestle); Canopy $1,700; Heartland $2,200; REcolorado $2,300; NorthstarMLS $3,000 to $4,500 in year one; OneKey $3,000 plus $240 per licence; MLS PIN $6,300; Stellar $7,500; ARMLS $12,000 to $18,000.
- Break-even customers per market at the Solo price ($49/month = $588/year revenue, ignoring all other costs): realMLS 1; SWFLAMLS 1; Miami 3; Canopy 3; Heartland 4; REcolorado 4; Northstar 5 to 8; MLS PIN 11; Stellar 13; ARMLS 21 to 31. At a realistic contribution margin these numbers roughly double.
- Top-10 direct: the ten sourced schedules above that belong to large MLSs sum to roughly $40,000 to $50,000 a year (estimate). For the top 25 and top 50 I could not source enough fee schedules; extrapolating a $2,000 to $7,500 per-MLS range gives roughly $50,000 to $190,000 a year for 25 and $100,000 to $375,000 for 50 (wide estimate, low confidence), before client-scaled tiers grow.
- Aggregator route on the same footprint: Repliers Option A adds $2,388 to $4,788 per MLS per year on top of each licence (about +$24,000 to $48,000 for 10 MLSs); SimplyRETS adds $588 to $2,388 per MLS per year. Neither removes a licence, so an aggregator never "pays for itself" on fees; it pays only if it replaces more than that amount of engineering time per MLS per year (normalising local fields, media replication, monitoring).
- Suggested order: (1) Southwest Florida via Bridge (both local systems once confirmed), using the first broker customers as the required sponsor; (2) Florida breadth on low-entry-cost MLSs (Miami via Bridge at $1,310 for 1 to 10 clients, realMLS via Spark at $72); (3) Stellar via MLS Grid once about 13+ customers are committed, which also puts the MLS Grid master agreement in place; (4) other MLS Grid members where a customer appears (Canopy, Heartland, REcolorado, Northstar, OneKey, MRED, NWMLS), since each is a subscription added to an existing account; (5) Trestle MLSs (CRMLS and others) and Bright, HAR, NTREIS, FMLS as demand justifies; (6) long tail through a white-label IDX or Repliers Option B as a clearly labelled reduced-feature tier (no database copy, so no CRM listing intelligence).
- Charging an "additional MLS" add-on of $10 to $25 per month, as competitors do, moves much of the client-scaled fee (Miami, Northstar, OneKey) onto the customer.

### Gaps
- Fee schedules for many top-25 MLSs (CRMLS vendor licence, Bright current, HAR, NTREIS, MRED, NWMLS, FMLS, Realcomp) were not found, so the top-25 and top-50 totals are extrapolations, not sums.
- No sourced engineering-effort figure per MLS integration; one blog cites 2 to 4 weeks of engineering per affected integration during platform migrations (snippet) — [SaasDash](https://saasdash.ai/blog/proptech-saas-mls-integration-blockers).
- Which of the top 20 MLSs by subscribers sit on which platform was only partly established (MLS Grid list is complete; Trestle and Bridge lists are not public).

## 8. Practical technical matters

### Takeaway
Plan for replication, not live query: MLS Grid forbids live querying and requires the vendor to copy and host all media, with published limits of 2 requests/second, 7,200/hour, 40,000/day and 4 GB/hour. Field coverage beyond the RESO Data Dictionary core differs per MLS and arrives as prefixed local fields.

### Cited Findings
- MLS Grid is replication-only: "We do not support real time data access at this time." Initial import filters on `MlgCanView eq true`; ongoing sync queries `ModificationTimestamp gt` the greatest stored value without the `MlgCanView` filter so removals are received; records set to false must be deleted and disappear from the feed after 7 days — [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- MLS Grid rate limits: 2 requests per second; 7,200 requests per hour; 40,000 requests per 24 hours; 4 GB downloaded per hour (media excluded); a grace period of up to 48 hours can be granted for a large initial import; sustained excess suspends the token (HTTP 429) until usage falls back — [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- MLS Grid paging: default 500 records per request, maximum 1,000 with `$expand`; Property can expand Media, Rooms and UnitTypes; lookups should be pulled no more than once a day — [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- MLS Grid media: the vendor must keep its own copy of all media; MLS Grid media URLs are for download only and must not be used on websites; URLs are signed, single-use and expire after one hour; changed media gets a new MediaKey. From 8 September 2026 media is served from media.mlsgrid.com, with an optional MLS Grid CDN (non-expiring URLs, first 1 TB per month free, then $0.02 per GB) — [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- MLS Grid local fields carry an MLS prefix (for example `MFR_` for Stellar, `ACT_` for Unlock); key and MlsId values are also prefixed and the prefix must be stripped for display and re-added for queries; docs reference RESO Data Dictionary 2.1 — [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- Trestle: refresh under 2 minutes; 1,750 fields and 82,000 lookup values across its MLSs; Trestle RESO (standardised) and Trestle Direct (native Matrix fields) are separate products — [Cotality Trestle](https://www.cotality.com/products/trestle); [Cotality comparison](https://www.cotality.com/compare/cotality-trestle-vs-mls-grid)
- Bridge: historical limits of 2,000 requests per application per 5 minutes (snippet; page now 404) — [Bridge docs v2019](https://docs.bridgeapi.io/v2019.2.18/docs/rate-limits)
- Aggregator limits for comparison: Repliers 1M requests per MLS per month — [Repliers vendor guide](https://help.repliers.com/en/article/guide-to-partnering-with-repliers-as-a-real-estate-technology-vendor-1uz5iyz/); SimplyRETS 5 concurrent requests — [SimplyRETS FAQ](https://simplyrets.com/faq); IDX Broker API 300 to 500 calls per hour (snippet) — [IDX Broker API](https://developers.idxbroker.com/idx-broker-api/)
- Standards status: RESO's May 2026 monthly notes MLSs still newly certifying on Data Dictionary 2.0, with the DD 2.1 and Web API Core 2.0.0/2.1.0 certification suite in final testing — [RESO Monthly May 2026](https://www.reso.org/blog/reso-monthly-05-2026/)
- Sold-data availability differs by MLS: the SWFLAMLS Naples feed exposes sold data for 36 months — [IDX Broker SWFLN](https://www.idxbroker.com/mls/southwest-florida-naples-mls-swfln)

### Inferences
- The product's storage choice matters for cost: MLS Grid requires vendor-hosted media, so photo storage and egress for a large MLS (Stellar, MRED) will exceed Convex file storage economics; the Backblaze B2 fallback in the project stack, or MLS Grid's CDN (1 TB free), is the likely answer.
- At 40,000 requests per day and 1,000 records per request, an initial import of a large MLS fits within one to a few days; the 48-hour grace period exists for this.
- The per-org listing duplication planned for MVP is at odds with replication licences that are per vendor per MLS: one replica per MLS, shared across tenants and filtered by each broker's entitlement, matches how the feeds are licensed and metered. This is an architectural inference, not a sourced rule.
- A field-mapping layer per MLS is unavoidable: DD core fields are common, but local fields, lookup values and sold-data depth differ per MLS.

### Gaps
- Current Trestle quotas and Bridge rate limits and replication-endpoint rules were not found in first-party documentation (Trestle's listing docs were not located; the Bridge page is gone).
- Spark API replication limits and media rules not found.
- No source compared RESO Data Dictionary field coverage across named MLSs; RESO Analytics and the certification map were not accessible in this session.
- Media rules for Trestle, Bridge and Spark (hotlinking allowed or copy required) not found.
