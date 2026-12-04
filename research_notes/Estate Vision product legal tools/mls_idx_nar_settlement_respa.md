# MLS data rules, NAR settlement practice changes and RESPA for a Southwest Florida real estate platform (as of 3 December 2026)

Research notes, not legal advice. Reading guide for the report writer:

- "FGCMLS Rules" means the Florida Gulf Coast MLS Rules and Regulations stamped "Updated: 10/26, Certified by NAR: 02/25", which I read in full (46 pages). The association's page labels this file "Official Rules and Regulations for 2027", so some clauses may only take effect on 1 January 2027. The previous edition (approved October 2025) could not be opened, so I could not compare them.
- The NAR handbook page for IDX Policy Statement 7.58 would not render (navigation only, on three attempts). The IDX and VOW rules below are therefore quoted from the FGCMLS Rules, which reproduce the NAR model rules, not from NAR's own page.
- The session's web-search budget ran out before I finished. Topics affected are listed under "Gaps" in each section. Where a finding rests only on a search-result summary and I did not open the page, it is marked "(search summary only)".

## 1. Which MLSs cover Southwest Florida, and who supplies their technology and data feeds

### Takeaway
Lee County (Fort Myers, Cape Coral) is served by Florida Gulf Coast MLS (FGCMLS), owned by the Royal Palm Coast Realtor Association; it runs on Cotality's Matrix and licenses vendor feeds through Cotality's Trestle. Collier County is served by the Naples board's Southwest Florida MLS. I found no 2025 or 2026 merger or rename among the Southwest Florida MLSs, but could not confirm the current vendor or status for Naples, Bonita Springs-Estero or Marco Island.

### Cited Findings
- FGCMLS is "Florida Gulf Coast Multiple Listing Service, Inc."; only listings in the Royal Palm Coast Realtor Association service area must be submitted to it, and only Florida property may be entered — [FGCMLS Rules, s. 1.12 and 1.1.b](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- FGCMLS vendor feeds: "Trestle is the online application that Technology Providers must use to obtain the RETS or WEB API data"; feeds follow the RESO Data Dictionary. The page still lists RETS beside Web API and says nothing about retiring RETS — [RPCRA Data Licensing](https://rpcra.org/mls/mls-information/data-licensing.html)
- FGCMLS members use Matrix (the data-licensing page links an "IDX Configuration in Matrix" guide for free framed IDX) — [RPCRA Data Licensing](https://rpcra.org/mls/mls-information/data-licensing.html)
- An RPCRA press release describes an "enhanced Matrix system" launch and calls it one of Cotality's most significant 2025 deployments (search summary only) — [RPCRA press release](https://rpcra.org/content/docs/FGC-MLS-Announces-Launch-of-Enhanced-Matrix-System-Press-Release.pdf)
- A vendor integration page describes a "Southwest Florida MLS" feed covering the Naples, Bonita Springs-Estero and Royal Palm Coast boards, and says the Cape Coral and Fort Myers boards merged into Royal Palm Coast (search summary only; vendor page, undated) — [DMR Media](https://www.dmrmedia.org/mls-integrations/southwest-florida-mls)
- Naples-area market reports use Southwest Florida MLS data for Collier County excluding Marco Island (search summary only) — [Florida Weekly](https://www.floridaweekly.com/naples/business-real-estate/naples-area-real-estate-market-shows-steady-sales-trends/article_b7e1e156-6cc0-4158-9c4b-74e16e1582d6.html)
- Stellar MLS and BeachesMLS launched a reciprocal data share in October 2025; BeachesMLS Matrix users see Stellar listings across Central, Northern and Southwest Florida (search summary only) — [RISMedia](https://www.rismedia.com/2025/10/14/stellar-mls-and-beachesmls-launch-data-share/)
- Stellar extended into Hernando County in September 2026 and is described as serving more than 19 counties across Central, Southwest and North Florida (search summary only) — [HousingWire](https://www.housingwire.com/articles/stellar-mls-hernando-county/)
- Stellar and MIBOR (Indiana) began a data share on 4 November 2026 through RPR (search summary only) — [Real Estate News](https://www.realestatenews.com/2026/11/05/redistribute-expands-broker-access-stellar-mibor-share-data)
- Miami Realtors and RWorld (Broward, Palm Beaches and St. Lucie Realtors, operator of BeachesMLS) merged in spring 2026, creating the largest local association in the US (search summary only; no Southwest Florida body involved) — [Real Estate News](https://realestatenews.com/2026/04/20/mega-merger-in-florida-creates-largest-local-association-in-us)
- The Southeast MLS Alliance (launched October 2023) added Jacksonville's realMLS as its fifth member in April 2026. The article does not link FGCMLS or the Naples board to the alliance — [Real Estate News](https://www.realestatenews.com/2026/04/14/2-texas-associations-to-merge-mls-alliance-expands-in-florida)
- FGCMLS, the Naples Area Board of Realtors and Royal Palm Coast Realtor Association were defendants in a steering lawsuit filed by Jorge Zea in August 2025; a federal judge approved dismissal of NAR and the remaining defendants on 13 April 2026, with leave to amend by 27 April — [Real Estate News](https://www.realestatenews.com/2026/04/14/2-texas-associations-to-merge-mls-alliance-expands-in-florida)

### Inferences
- A platform that wants full Southwest Florida coverage needs at least two separate licences (FGCMLS for Lee, the Naples MLS for Collier) and possibly Stellar for Charlotte and Sarasota. Each is a separate contract and a separate rule set.
- "Gulf Coast MLS" is also the name of an unrelated MLS in Mobile, Alabama; vendor directories mix the two up.

### Gaps
- Not confirmed: the Naples MLS's current system and feed provider, and whether Bonita Springs-Estero and Marco Island still run separate MLSs or data shares. Ask each board.
- Not confirmed: whether FGCMLS has a data share with the Naples MLS, Stellar or Miami in 2026, and whether FGCMLS has a RETS shut-off date.
- Sources conflict on whether the Naples MLS includes Marco Island.

## 2. How a technology vendor gets and keeps an IDX, VOW or back-office feed

### Takeaway
The MLS never licenses a vendor on its own account: the vendor's rights derive from each broker it serves. At FGCMLS the vendor applies through Trestle and the application needs three signatures (office broker, FGCMLS staff, technology provider). FGCMLS publishes no fee amounts or approval time.

### Cited Findings
- FGCMLS: IDX and VOW data are available to any FGCMLS Realtor member; "most members use third-party companies" and the third party, not the member, starts the application; the application requires signatures from the office broker, FGCMLS staff and the technology provider — [RPCRA Data Licensing](https://rpcra.org/mls/mls-information/data-licensing.html)
- FGCMLS fees: "Setup fees and costs vary by the type of data requested"; no amounts published; pricing questions go to mlstrestle@rpcra.org — [RPCRA Data Licensing](https://rpcra.org/mls/mls-information/data-licensing.html)
- IDX fees "shall be as established annually by the Board of Directors" — [FGCMLS Rules s. 18.4](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- A broker must notify the MLS before displaying IDX data and "must give the MLS direct access for purposes of monitoring/ensuring compliance" — [FGCMLS Rules s. 18.2.1](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Agents may display IDX data only "subject to their Participant's consent and control" (the participant is the broker) — [FGCMLS Rules s. 18.3.5](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- The right to display other brokers' listings is limited to a broker's office(s) holding participatory rights in this MLS — [FGCMLS Rules s. 18.3.10](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- The MLS must offer a broker a single data feed for its licensed uses and must provide it to the broker's "designee", who "may use the single data feed only to facilitate that participant's licensed uses on behalf of that participant" — [FGCMLS Rules s. 18.6](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- VOW vendors are "Affiliated VOW Partners": no independent MLS rights, access "derivative of the rights of the Participant" — [FGCMLS Rules s. 19.1(c)](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Broker Back Office feed: covers all listings of all participants plus roster data; permitted uses are brokerage management systems, CRM and transaction tools exposing data only to the broker, its agents and "their bona fide clients", agent productivity reports and market statistics; brokers cannot opt their listings out; the MLS may require the designee to sign a licence and may charge fees — [FGCMLS Rules s. 20](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- IDX operators must use security such as firewalls and "maintain an audit trail of consumer activity" to hand to the MLS on a suspected breach — [FGCMLS Rules s. 18.3.14, 18.3.15](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- November 2026 NAR changes: feed access is separated from MLS participation; IDX, VOW, back-office and syndication feeds become separate services over which local MLSs have more discretion, with criteria that are "reasonable, objective, and equally applied"; MLSs may recover feed costs; uses not explicitly permitted by a participation or data licence agreement are prohibited. The article gives no effective date — [Real Estate News](https://www.realestatenews.com/2026/11/09/nar-approves-new-mls-policies-to-boost-local-control)
- NAR policy changes normally take effect 1 January after approval and MLSs then have 60 days to adopt them — [FGCMLS Rules s. 7.3](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Fee benchmarks from other Florida MLSs (search summaries only): Naples board $250 one-time agreement fee plus $15 a month pass-through, per an IDX vendor's page — [Showcase IDX](https://showcaseidx.com/mls-coverage/naples-area-board-of-realtors-mls-nabor-mls-naples-mls-2/); Miami $85 a month per feed for vendors — [Miami Realtors](https://www.miamirealtors.com/mls/webapi/pricing/); Stellar does not charge for its standard IDX feed — [Stellar MLS](https://www.stellarmls.com/manage-my-listings/idx-faqs)
- A 2020 copy of the Naples vendor licence shows the board licensing the vendor to receive a feed with fees in a "Schedule B" (search summary only; amounts not seen) — [TorchX copy](https://torchx.com/wp-content/uploads/2020/04/FL-NAMLS.pdf)

### Inferences
- Each customer brokerage needs its own authorisation. A solo agent cannot sign alone: the agent's broker must sign.
- When an agent moves brokerage the old broker's authorisation no longer covers them. The platform should suspend that agent's listing display until the new broker signs, and should store broker authorisation per agent with an expiry or revocation state.
- The platform as described needs more than IDX: a CRM, saved-search alerts sent to clients and CMAs fit the back-office and VOW definitions, not IDX-only display (s. 18.2.2 limits IDX data to display).
- From January 2027 FGCMLS can tighten feed eligibility and write explicit data-use limits into its agreements, so the licence text will matter more than NAR's model rules.

### Gaps
- No published FGCMLS fee schedule, approval timeline, audit frequency or rule on agent transfers. Ask mlstrestle@rpcra.org for the vendor agreement, the fee schedule and the "Listing Display Requirements" document.
- Trestle's own contract terms and Cotality's charges to vendors were not retrieved.

## 3. IDX and VOW display rules (NAR model rules as adopted by FGCMLS)

### Takeaway
The display rules are specific and auditable: name the listing firm, agent and contact on every listing, refresh at least every 12 hours, never show confidential fields or alter another broker's listing data, and honour seller opt-outs. FGCMLS also bans advertising and co-branding on pages that show IDX listings, which directly limits sponsor placements.

### Cited Findings
All from [FGCMLS Rules](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf) unless noted.
- Scope: IDX lets brokers authorise "limited electronic display and delivery" of their listings by other brokers on "websites, mobile apps, and audio devices" under the broker's control — s. 18
- Consent is presumed; a broker who opts out of IDX on a blanket basis may not display other brokers' listings — s. 18.1
- Refresh: "not less frequently than every twelve (12) hours" for IDX — s. 18.2.5; VOW at least every three days — s. 19.9
- Attribution: each IDX display must name the brokerage operating it "in a readily visible color and typeface" — s. 18.2.7; every listing must identify the listing firm and the listing broker's email or phone "in a reasonably prominent location" in type "not smaller than the median used in the display of listing data" — s. 18.2.12; every listing must identify the listing agent — s. 18.3.4
- Firm and agent websites must show the firm's name and state(s) of licensure — s. 16.19
- Disclaimer: sites must say IDX information is "exclusively for consumers' personal, non-commercial use", may be used only to identify properties the consumer may wish to buy, and "is deemed reliable but is not guaranteed accurate by the MLS" — s. 18.3.8
- Fields: only MLS-designated fields may be shown; "Confidential fields intended only for other MLS participants and users (e.g., showing instructions, property security information, etc.) may not be displayed" — s. 18.3.1; listing agreement type may not be shown — s. 18.3.1.1; seller's or occupant's name, phone and email may not be shown — s. 18.3.13
- Sold data: display of "expired, withdrawn, terminated, and sold listings" is prohibited, but "If 'sold' information is publicly accessible, display of 'sold' listings may not be prohibited" — s. 18.3.12; the rules also state "Florida is currently a disclosure state" — s. 2.5 Note 2
- No modification: "Participants shall not modify or manipulate information relating to other participants' listings"; data from other sources may appear on the same page only if "clearly separated" with the source "clearly identified in the immediate proximity" — s. 18.2.11
- Co-mingling: listings from several MLSs' IDX feeds may appear in one search result if the broker (or subscriber, where allowed) "holds participatory rights in those MLSs" — s. 18.2.10
- Seller opt-outs: sellers may withhold the listing or its address from all internet display — s. 18.2.3 and 19.6 (with a prescribed opt-out form kept for at least a year); at the seller's request, third-party comments or reviews and automated value estimates shown "in immediate conjunction with the listing" must be disabled — s. 18.2.8 and 19.7
- Corrections: the site must offer a contact route for accuracy complaints and correct or remove false added information on the listing broker's request — s. 18.2.9; within 48 hours on a VOW — s. 19.8
- Selection: listings may be filtered only on objective criteria (location, price, type) — s. 18.2.4; brokers "must not ... filter out or restrict MLS listings ... based on the existence or level of compensation offered to the cooperating broker or the name of a brokerage or agent" — s. 5.1
- Advertising: "Advertising (including co-branding) on pages displaying IDX-provided listings is prohibited" — s. 18.3.16; the fine table lists "Branding In Photos or Remarks (Also Section 18.3.16)" at $100 — Appendix 1
- No onward distribution of any part of the MLS database — s. 18.2.6
- Site operators may not imply that they are an MLS or that consumers "can search MLS databases" — s. 4.4
- Result caps: the IDX clause is garbled in the FGCMLS text ("fewer than one hundred (500) listings or five percent (50%)") — s. 18.3.9; the VOW cap is 500 current listings per inquiry — s. 19.19
- VOW registration: before any search, the broker must establish a lawful broker-consumer relationship, collect a name and verified email, issue a unique username and password that expires, and obtain click-through agreement to terms of use covering personal non-commercial use, bona fide interest, no redistribution and acknowledgement of the MLS's copyright; registrant records must be kept at least 180 days after password expiry — s. 19.3
- VOW terms of use may not impose a financial obligation or create a representation agreement; any such agreement must be separate and "may not be accepted solely by mouse click" — s. 19.3(e)
- VOW sites must show a privacy policy — s. 19.11; make reasonable efforts to prevent scraping — s. 19.5; and may not show expired or withdrawn listings, agreement type, seller or occupant contact details or broker-only remarks — s. 19.15
- Coming Soon (new FGCMLS status launching "December 3"): no showings or open houses, maximum 14 days, IDX-eligible, included in listing emails, market reports and CMAs. Delayed Marketing listings (14 days) are not in IDX — [RPCRA Coming Soon page](https://rpcra.org/fgcmls-coming-soon.html)
- NAR removed, effective January 2026, the optional local rule limiting IDX display rights to Realtors only — [BAM](https://nowbam.com/mls-access-is-now-up-to-local-discretion-17-additional-mls-policy-changes-from-nar/)

### Inferences
- Lender or title sponsor banners, logos or co-branding cannot sit on FGCMLS listing-search or listing-detail pages. They would need to be on separate pages, and RESPA still applies (section 6).
- Sold listings can probably be shown in Lee County because Florida sale prices are public record, but FGCMLS decides which fields are in the IDX feed.
- An AI-rewritten description or enhanced photo of another broker's listing on a public page is a likely breach of the no-modification rule.
- A home-value estimate widget beside a listing needs a per-listing off switch driven by an MLS flag.
- Saved searches and email alerts fit IDX "delivery" or VOW; alerts must drop listings when they leave Active status within the refresh window.

### Gaps
- NAR's own current text of Policy Statement 7.58 was not read; check it for 2026 amendments beyond those above.
- The FGCMLS "Listing Display Requirements" document (logo, exact disclaimer wording, copyright notice) was not obtained.
- The Coming Soon page does not state the launch year and calls the 14 days a "proposed" maximum.
- Ask FGCMLS: which fields are in the IDX feed, whether sold and pending listings may be displayed, and what s. 18.3.9 actually requires.

## 4. Uses of MLS data that need a licence beyond IDX, and MLS positions on AI

### Takeaway
IDX data may be used only for display. CMAs, valuations and statistics are allowed to brokers under separate rules; advertising another broker's listing needs that broker's consent; and from 2027 any use not written into the licence is prohibited. FGCMLS has no published AI rule, while Bright and Metro MLS (Milwaukee) now treat AI training as a separately licensed or banned use.

### Cited Findings
- "MLS participants may not use IDX-provided listings for any purpose other than display as provided for in these rules" — [FGCMLS Rules s. 18.2.2](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- "A listing shall not be advertised by any participant other than the listing broker without the prior consent of the listing broker" — [FGCMLS Rules s. 2.7](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Valuation: any MLS content in feeds available for brokerage purposes "must also be available to participants for valuation purposes, including automated valuations"; the MLS may require a third-party licence and cost recovery; "Any other use of such information is unauthorized" — [FGCMLS Rules s. 12.2](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Market statistics in public advertising may not be prohibited but must show the period and a notice such as "Based on information from the Florida Gulf Coast Multiple Listing Service, Inc. for the period (date) through (date)" — [FGCMLS Rules s. 13.1, 13.4](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Client copies: brokers may give prospective buyers a "reasonable" number of listing copies; MLS information may not be passed "to any unauthorized individual, office, or firm" — [FGCMLS Rules s. 12.2](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Photos and remarks: "Unauthorized copying of photos is a violation subject to fine and removal of pictures" (copying for valuation is allowed); fine for using listing photographs without permission $750; a new listing may not reuse a prior broker's remarks or photos without written permission, fine $250 — [FGCMLS Rules s. 11, 1.1.1a, Appendix 1](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- The rules recommend IDX hosts qualify for the DMCA safe harbour and note statutory damages "as high as $150,000 per work" — [FGCMLS Rules s. 11 note](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Virtual staging or digital enhancement must be disclosed in public remarks (fine $250); photos featuring people are not allowed (adopted 07/26); misleading images are prohibited (fine $750) — [FGCMLS Rules s. 1.8a, 1.8b, 16.20, Appendix 1](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- No clause in the FGCMLS Rules mentions artificial intelligence, machine learning or model training — [FGCMLS Rules](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf); the data-licensing page states no AI restriction — [RPCRA Data Licensing](https://rpcra.org/mls/mls-information/data-licensing.html)
- NAR, November 2026: uses not explicitly permitted by a participation or data licence agreement are prohibited; an optional policy lets an MLS take up to a 50% undivided copyright interest in listing content, with broker opt-out — [Real Estate News](https://www.realestatenews.com/2026/11/09/nar-approves-new-mls-policies-to-boost-local-control)
- Bright MLS treats AI training as a separate addendum to its data agreements, found major AI platforms surfacing its photos and descriptions without permission, and planned an MCP server for subscribers by mid-September 2026 — [RISMedia](https://www.rismedia.com/2026/09/03/how-ai-tools-are-exposing-mls-data-and-your-brokerage-to-risk/)
- Metro MLS (Milwaukee): data "may not be used for AI training or machine learning in any way without Metro MLS's express written permission" (search summary only) — [NAR](https://www.nar.realtor/news/aexperience/make-it-a-policy-to-protect-mls-data-from-ai-misuse)
- CRMLS backs NexusRE, a governance layer that applies permission rules to each AI query; Cotality's Trestle Defender embeds broker attribution in photo files — [RISMedia](https://www.rismedia.com/2026/09/03/how-ai-tools-are-exposing-mls-data-and-your-brokerage-to-risk/)
- CRMLS's chief executive said California's regulator told him brokerages are responsible for AI tools that answer real estate questions, treating the tool as an unlicensed assistant under the brokerage's control (second-hand report, California) — [RISMedia](https://www.rismedia.com/2026/09/03/how-ai-tools-are-exposing-mls-data-and-your-brokerage-to-risk/)
- Northwest MLS: "If an AI tool is utilizing NWMLS data, it must do so through a proper, licensed data feed with clear terms of use." The Council of MLSs is drafting best practices on whether MLS data "can be retained and used to train those models" — [HousingWire](https://www.housingwire.com/articles/mls-listing-data-ai-governance/)
- Doorify MLS (North Carolina) uses a "license, not a lawsuit" agreement that defines prohibited AI uses and bars edits that change a "material fact". NAR's IDX and VOW frameworks pre-date AI — [Real Estate News](https://www.realestatenews.com/2026/02/23/ai-and-real-estate-data-whos-making-the-rules)
- NAR's March 2026 brokerage AI policy kit says vendor AI tools should run under contracts that bar the vendor from training on brokerage or client data (search summary only) — [NAR kit, Bay East copy](https://bayeast.org/wp-content/uploads/NAR-Brokerage-AI-Policy-Kit-March-2026.pdf)

### Inferences
- Use by use, on the FGCMLS text:
  - CMAs and seller reports: allowed for the broker's clients via back-office or valuation feed.
  - Automated valuation: allowed but may need a third-party licence, and is subject to seller opt-out on listing pages.
  - Market reports: allowed with the source and period notice.
  - Email alerts: allowed as IDX delivery or VOW.
  - Social auto-posting, ads or videos using another broker's listing or photos: not allowed without that listing broker's consent. Limit these to the customer's own listings.
  - AI training on MLS remarks or photos: not authorised by anything in the rules; treat as prohibited without written MLS permission.
  - AI-generated descriptions: safe only for the customer's own listings.
- Sending MLS records to a third-party AI model is arguably "onward distribution". The platform should use no-training, no-retention API terms and be ready to show them to the MLS.

### Gaps
- Stellar MLS, CRMLS's own rules and MLS Grid licence terms on AI were not found (searches returned nothing specific, then the budget ran out).
- Ask FGCMLS in writing: whether an AI assistant may read IDX or back-office data to answer consumer questions, whether embeddings count as a derivative work, and whether photos may be processed by AI vision models.

## 5. NAR settlement practice changes and later developments through 2026

### Takeaway
Since 17 August 2024 no offer of buyer-broker compensation may appear in the MLS or in any platform built from MLS data, and an agent working with a buyer must have a signed written agreement before touring a home. The settlement was affirmed on appeal in August 2026. FGCMLS fines both breaches up to $15,000 with suspension.

### Cited Findings
- FGCMLS: "Participants, Subscribers, or their sellers may not make offers of compensation to buyer brokers and other buyer representatives in the MLS" — [FGCMLS Rules s. 5.4](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- "Use of MLS data or data feeds to directly or indirectly establish or maintain a platform of offers of compensation from multiple brokers ... is prohibited and must result in the MLS terminating that Participant's access to any MLS data and data feeds" — [FGCMLS Rules s. 5.1, 5.4](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- The MLS may not support any non-MLS mechanism for compensation offers, "including by providing listing information to an internet aggregator's website for such purpose" — [FGCMLS Rules s. 5.1](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- A link in MLS remarks may not, "with a single click", show an offer of compensation; fine $1,000 — [FGCMLS Rules s. 1.18, Appendix 1](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Own listings: per NAR Settlement FAQ 53 (as of May 2025), a broker may communicate offers of compensation on its own website "for only listings of your own brokerage"; offers may also be marketed on social media and company websites outside the MLS — [Florida Realtors FAQ](https://floridarealtors.org/law-ethics/nar-settlement-faqs)
- Written buyer agreement: required before touring; must state the amount or rate of compensation "objectively ascertainable and not open-ended", bar the broker from receiving more than the agreed amount from any source, and state conspicuously that fees "are not set by law and are fully negotiable" — [FGCMLS Rules s. 24](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- "Touring" means entering the house and includes a live virtual tour; "home" means one to four residential units; a range or "whatever the seller is offering" is not allowed; a listing agent hosting an open house, or an agent acting only for the seller, does not need a buyer agreement — [Florida Realtors FAQ](https://floridarealtors.org/law-ethics/nar-settlement-faqs)
- Florida Realtors forms: Property Pre-Touring Agreement, Showing Agreement (tied to named properties) and Exclusive Buyer Brokerage Agreement (four versions); revised forms posted 9 July 2024, delivered through Form Simplicity — [Florida Realtors FAQ](https://floridarealtors.org/law-ethics/nar-settlement-faqs)
- Brokers must tell sellers and buyers that compensation is negotiable and get the seller's written authority, with amount or rate, before any payment to a buyer's representative — [FGCMLS Rules s. 5.2](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Seller concessions: the listing agent "must record the amount of the concession in the appropriate fields"; fine $500 for omitting them on a sold listing — [FGCMLS Rules s. 2.2.a, Appendix 1](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Services may not be advertised as "free" unless the broker receives no compensation from any source; fine $750 — [FGCMLS Rules s. 4.5, Appendix 1](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Fines: compensation in the MLS $1,000, then $2,500, then up to $15,000 with 60-day suspension; no written buyer agreement $500, then $1,000, then up to $15,000 with 60-day suspension — [FGCMLS Rules Appendix 1](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Appeals: the Eighth Circuit affirmed final approval of NAR's nationwide settlement on 19 August 2026; one objector appeal (Hao Zhe Wang) was still pending at 30 November 2026. Brokerage settlements in Gibson/Umpa (about $110.6 million) were affirmed on 1 September 2026; about $711 million sat in settlement accounts with no payout date — [Inman, 1 Dec 2026](https://www.inman.com/2026/12/01/sitzer-burnett-gibson-moehrl-burton-lawsuits/)
- Still open: Gibson class certification against Berkshire Hathaway Energy and Crye-Leike (argument 13 January 2027); Moehrl stayed; buyer-side cases (Tuccori, Batton I and II, Lutz) on a separate track with Tuccori settlements awaiting final approval — [Inman, 1 Dec 2026](https://www.inman.com/2026/12/01/sitzer-burnett-gibson-moehrl-burton-lawsuits/)
- Florida: homebuyer antitrust class actions against HomeServices of America and Douglas Elliman in Florida federal court; buyers opposed proposed settlements in April and May 2026 and the Douglas Elliman/HomeServices case was paused in June 2026 (search summaries only; paywalled) — [Law360](https://www.law360.com/articles/2493439)
- Clear Cooperation: FGCMLS requires a publicly marketed listing to be submitted within one business day; fines $750, $1,000, $1,500, then 30-day suspension — [FGCMLS Rules s. 1.01, Appendix 1](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- March 2025: NAR kept Clear Cooperation and added "Multiple Listing Options for Sellers", creating "delayed marketing exempt listings" held out of IDX and syndication with a signed seller disclosure (search summary only) — [RISMedia](https://www.rismedia.com/2025/03/25/breaking-nar-not-alter-clear-cooperation-adds-new-exempt-designation/)
- FGCMLS delayed marketing: 14 days out of IDX and syndication, listing still filed with the MLS (amended 04/26) — [FGCMLS Rules s. 1.22](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Compass v. Zillow: Compass sued in June 2025 over Zillow's Listing Access Standards; a judge denied a preliminary injunction in February 2026 — [Florida Realtors](https://www.floridarealtors.org/news-media/news-articles/2026/02/judge-rejects-compass-bid-block-zillow-rule); Compass dismissed the suit without prejudice in March 2026 after Zillow dropped its 24-hour timeline and the requirement that listings appear on Zillow, keeping a rule that listings be broadly accessible to the public (search summary only) — [Inman](https://www.inman.com/2026/03/18/compass-drops-antitrust-lawsuit-against-zillow/)
- Zillow sued Chicago's MRED and Compass on 12 May 2026 alleging a conspiracy to cut off its listing data; MRED suspended Zillow's feeds on 20 May (search summary only) — [Inman](https://www.inman.com/2026/07/06/clash-of-the-titans-looking-back-at-the-zillow-compass-legal-battle/)

### Inferences
- Product rules:
  - No compensation field on any page fed by MLS data, and no search, sort or filter by compensation or by brokerage name.
  - A compensation note may appear only on the customer brokerage's own listings on its own site, entered by the broker and not sourced from the MLS. A cross-broker directory of offers risks loss of all feeds.
  - Showing scheduling (including live video tours) should check for a signed buyer agreement and record its date, compensation term and expiry.
  - A VOW sign-up click must not double as a buyer agreement (s. 19.3(e)).
  - Seller concessions are a distinct field from broker compensation.
- The MRED episode shows an MLS can switch off a large portal's feed quickly; treat feed loss as a business-continuity risk.
- The platform should respect Delayed Marketing and Coming Soon flags from the feed.

### Gaps
- NAR's settlement FAQ was not opened directly; FAQ 53 is cited through Florida Realtors (page last updated 26 June 2025).
- No DOJ statement on buyer agreements or Clear Cooperation was retrieved.
- A September 2026 ruling denying Zillow longer-term relief against MRED and Compass appeared in a search summary whose source I could not identify; the case's current status is unknown.
- The outcome of the Florida HomeServices and Douglas Elliman settlements is unknown.
- For a Florida attorney: whether Florida law requires any buyer-agreement or brokerage-relationship disclosure earlier than "before touring".

## 6. RESPA section 8 and Florida licensing limits on referral fees, unlicensed assistants and AI

### Takeaway
RESPA section 8 bars giving or receiving anything of value for referring mortgage, title or other settlement business; free software subscriptions paid for by a lender were the core of the CFPB's 2023 Freedom Mortgage case. Federal enforcement has receded since 2025 but private class actions continue. Separately, Florida bars paying unlicensed persons for referrals or brokerage acts, so a software company cannot take per-lead or per-closing fees without a brokerage licence.

### Cited Findings
- CFPB advisory opinion (issued 7 February 2023, effective 13 February 2023, 88 FR 9162): a digital comparison-shopping platform operator violates section 8 when it non-neutrally uses or presents information about settlement service providers, that presentation steers the consumer, and the operator receives a payment that is at least partly for that referral activity. A provider paying a higher fee than others can be evidence of an illegal referral fee. The page does not show it as withdrawn — [CFPB](https://www.consumerfinance.gov/rules-policy/final-rules/real-estate-settlement-procedures-act-regulation-x-digital-mortgage-comparison-shopping-platforms-and-related-payments-to-operators/)
- The CFPB withdrew 67 guidance documents on 12 May 2025 but did not rescind the 2023 mortgage comparison-platform opinion (search summary only) — [Consumer Finance Monitor](https://www.consumerfinancemonitor.com/2025/05/16/cfpb-rescinds-67-guidance-documents/)
- Freedom Mortgage and Realty Connect USA Long Island, consent orders 17 August 2023: Freedom paid a $1.75 million penalty and Realty Connect $200,000. About 100 agents who accepted free access to subscription services made more than 400 mortgage referrals from 2017 to 2022; Freedom paid $6,000 a month under a marketing services agreement for services the CFPB said were not performed, and hosted events for agents. Neither admitted the allegations (search summary of CFPB and trade reports) — [CFPB](https://www.consumerfinance.gov/about-us/newsroom/cfpb-penalizes-freedom-mortgage-and-realty-connect-for-illegal-kickbacks/)
- Rocket Homes: the CFPB sued on 23 December 2024 alleging agents were pressured to steer clients to Rocket Mortgage and that the "ability to receive future referrals" was itself a thing of value; the CFPB dismissed with prejudice on 27 February 2025 (search summary only) — [CFPB](https://www.consumerfinance.gov/enforcement/actions/rocket-homes-real-estate-llc-et-al/)
- Zillow co-marketing: the CFPB closed its investigation in 2018 without charges, and a federal judge that year found the programme did not violate RESPA in a securities case (search summary only) — [Inside Mortgage Finance](https://www.insidemortgagefinance.com/articles/211822-cfpb-closes-investigation-of-zillow-another-industry-win-on-respa)
- Zillow Home Loans class action (W.D. Wash. 2:25-cv-01818-JLR): alleges Zillow requires "Zillow Preferred" agents to steer buyers to Zillow Home Loans in exchange for leads. The judge dismissed in July 2026 with leave to amend; a third amended complaint was filed 17 August 2026; Zillow moved in September 2026 to dismiss with prejudice. No ruling found (search summaries only) — [Real Estate News](https://www.realestatenews.com/2026/09/22/zillow-asks-court-to-toss-respa-case-for-good); [complaint](https://infobytes.orrick.com/wp-content/uploads/CONSOLIDATED-THIRD-AMENDED-CLASS-ACTION-COMPLAINT-08.17.2026.pdf)
- Florida, s. 475.25(1)(h): a licensee may be disciplined for sharing a commission with, or paying a fee or other compensation to, an unlicensed person for referring business or performing brokerage services; exception for brokers licensed in another state or country (paraphrase) — [Fla. Stat. 475.25](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0400-0499/0475/Sections/0475.25.html)
- Florida, s. 475.01(1)(a): "broker" includes anyone who, for compensation, "advertises or holds out to the public" that they are in the business, "takes any part in the procuring of sellers, purchasers, lessors, or lessees", or "directs or assists in the procuring of prospects or in the negotiation or closing of any transaction which does, or is calculated to, result in a sale" — [Fla. Stat. 475.01](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0400-0499/0475/Sections/0475.01.html)
- Florida Realtors: licensees may not compensate someone for real estate services who lacks a licence (s. 475.42(1)(d)); the s. 475.011 exemption is narrow, covering an apartment complex paying a tenant a referral fee of up to $50 (search summary only) — [Florida Realtors](https://floridarealtors.org/law-ethics/library/unlicensed-assistants); [Fla. Stat. 475.011](https://www.flsenate.gov/Laws/Statutes/2021/475.011)
- Permitted activities of an unlicensed assistant, as reported in 2013 from the state regulator's list, include: answer the phone and forward calls; submit listings to an MLS; assemble closing documents; "Write ads for approval of the licensee and the supervising broker"; prepare flyers for approval; "Schedule appointments for licensee to show a listed property"; "Gather information for a Comparative Market Analysis"; attend an open house "only for security or to hand out informational materials"; and answer questions about a listing only from employer-approved printed information, objectively — [Jacksonville Daily Record, 2013](https://www.jaxdailyrecord.com/news/2013/jul/12/guidelines-unlicensed-assistants)
- A VOW broker or licensed agent "must be willing and able to respond knowledgeably to inquiries from Registrants" — [FGCMLS Rules s. 19.4](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)

### Inferences
- Lender or title company pays for an agent's subscription: this matches the Freedom Mortgage facts and is the highest-risk design. If allowed at all, it would need a written agreement, fair-market-value payment for advertising actually delivered, and no link to referral volume.
- Sponsored placement of a lender on agent pages: flat-fee advertising is the defensible form. Pay-per-lead, ranking by payment or a "preferred lender" presented as neutral falls within the 2023 opinion's steering test. FGCMLS also bans the placement on IDX pages (s. 18.3.16).
- Sharing buyer leads with a lender for payment: treat as a referral fee unless counsel clears it.
- Platform pricing should stay a flat subscription. A per-closing or per-lead fee from agents looks like compensation for procuring prospects under s. 475.01 and like a payment to an unlicensed person under s. 475.25(1)(h).
- An AI chatbot most safely mirrors the unlicensed-assistant list: factual answers drawn from the listing record, appointment scheduling and hand-off to the licensee; no opinions on value, negotiation or offer advice.
- Reduced CFPB activity does not remove exposure: private suits continue and the law has a multi-year look-back.

### Gaps
- Not retrieved this session: the statute text of 12 U.S.C. 2607 (penalties, the exception for payment for services actually performed), Regulation X, and the CFPB's 2020 marketing-services-agreement FAQs ([CFPB blog](https://www.consumerfinance.gov/about-us/blog/cfpb-provides-clearer-rules-road-respa-marketing-service-agreements) appeared in results but was not opened).
- The regulator's current unlicensed-assistant list was not retrieved (the Florida Realtors page is login-walled); the 2013 list may have changed and contains no stated prohibitions.
- No Florida source addresses AI chatbots. The California regulator's view is second-hand.
- For a Florida attorney: whether any sponsor arrangement is workable under RESPA; whether a platform fee tied to leads or closings needs a brokerage licence; whether a chatbot's answers are attributed to the customer broker for licensing and advertising purposes; Florida's own anti-kickback rules for title and mortgage businesses (not researched).

## 7. Property data outside the MLS

### Takeaway
Lee County Property Appraiser data is public, partly free to download, and its data-sales page states no commercial-use restriction, only a no-warranty disclaimer. Owners in protected categories can have their home address withheld on written request, and the platform must not republish those. Commercial vendor terms were not researched.

### Cited Findings
- Lee County Property Appraiser free downloads: online reports, tax roll data and GIS parcel data; other products are ordered by request form, email or phone against a price list — [LEEPA Data Sales](https://www.leepa.org/Systems/DataSales.aspx); [price list](https://www.leepa.org/Docs/DataMapServicesPrices.pdf)
- The data-sales page states no restriction on commercial use or resale; the office "makes no warranties, expressed or implied, including those of merchantability or fitness for a particular purpose" and disclaims liability for lost profits — [LEEPA Data Sales](https://www.leepa.org/Systems/DataSales.aspx)
- The site links an "Exemption from Public Records Disclosure" page (content not read) — [LEEPA Data Sales](https://www.leepa.org/Systems/DataSales.aspx)
- County GIS parcel layers are described as for "general planning purposes" with approximate boundaries (search summary only) — [Lee County GIS metadata](https://gisftpdata.leegov.com/FGDBs/LandRecords/ParcelData.htm)
- Under s. 119.071(4)(d), a property appraiser must keep a qualifying person's home address exempt on written request, and a list of those who requested exemption cannot include the exempt addresses, per Florida Attorney General opinions 2014-07 and 2008-29 (search summary only) — [Florida Attorney General](https://www.myfloridalegal.com/node/1551); [Florida Attorney General](https://www.myfloridalegal.com/node/1835)
- FGCMLS requires separation and source labelling when non-MLS data sits beside MLS data — [FGCMLS Rules s. 18.2.11](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- FGCMLS lists tax records as a "Basic" MLS service, and the listing must carry the current owner's name — [FGCMLS Rules s. 23, 1.1.b](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)

### Inferences
- Owner names in the MLS feed are not displayable (s. 18.3.13), but owner names taken from the county roll are public record. Showing them on consumer pages is a product and privacy choice, and protected owners must be excluded.
- County data should be refreshed regularly so that newly exempted addresses drop out; a stale copy can expose a protected address.
- Parcel lines from county GIS should carry an "approximate" notice.

### Gaps
- Not researched (budget): Chapter 119's position on commercial use and bulk requests, Collier County Property Appraiser terms, and licence terms for ATTOM, Cotality, Regrid, Estated and RentCast.
- The 2021 bills on removing exempt information from appraiser records (HB 781, SB 844) appeared in results; enactment not checked.
- For a Florida attorney: liability for republishing an address that became exempt after download.

## 8. Fines and consequences

### Takeaway
FGCMLS can fine up to $15,000 per finding, suspend for 30 days to a year, or terminate for up to three years, and the broker is ultimately responsible for agents' and vendors' breaches. Its fine table sets amounts for listing-input and settlement breaches but, apart from branding, not for IDX display breaches.

### Cited Findings
- Sanctions available: warning, reprimand, training, "appropriate, reasonable fine not to exceed $15,000", suspension of 30 days to one year, termination with no reapplication for up to three years — [FGCMLS Rules s. 7](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Repeat offences: second is double the fine, third is triple plus a compliance class, fourth is a 14-day suspension; the look-back is 12 months; more than three administrative sanctions in a year triggers a hearing that the broker must attend — [FGCMLS Rules Appendix 1 notes, s. 7 Note 2](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Broker liability: an agent's breach "can subject the Participant to the same or other disciplines"; unpaid agent fines fall on the broker within three days and non-payment "may result in service interruption" — [FGCMLS Rules s. 7.2, Appendix 1 Note 4](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Selected amounts: unauthorised use of listing photographs $750; misleading remarks, images or data $750; credential sharing $750; undisclosed virtual staging $250; branding in photos or remarks $100 — [FGCMLS Rules Appendix 1](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- Unauthorised use of listing content: the complaining broker notifies the MLS within 60 days; the accused has 10 days to remove the content or prove authority; court action only after this process — [FGCMLS Rules s. 9.3](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- NAR's model schedule treats IDX and VOW display rules as their own violation category with escalation to substantial fines, suspension and termination (search summary only) — [NAR Handbook Appendix 4](https://www.nar.realtor/handbook-on-multiple-listing-policy/appendix-4-mls-schedule-of-fines-for-administrative-sanctions)
- Other MLSs (search summaries only): Rhode Island $500 per occurrence for failing to show the listing office name — [RI Realtors](https://www.rirealtors.org/clientuploads/documents/mls/MLS-Fines.pdf); Miami misuse of remarks $2,500, $7,500, $15,000 — [Miami Realtors](https://miamirealtors.zendesk.com/hc/en-us/articles/37486599533595-MLS-Fines)

### Inferences
- The fine lands on the customer (agent and broker), not on the vendor. The vendor's exposure is contractual: loss of the feed under its licence and customer claims.
- The largest risks are loss of all data feeds for running a compensation-offer platform (mandatory termination) and copyright claims over photos.
- A compliance checklist the MLS can inspect (attribution, refresh log, opt-out flags, audit trail) is the practical defence, because s. 18.2.1 gives the MLS direct monitoring access.

### Gaps
- FGCMLS's vendor agreement (termination, indemnity and audit clauses) was not obtained.
- No reported example of an FGCMLS IDX display fine or vendor feed termination was found.
