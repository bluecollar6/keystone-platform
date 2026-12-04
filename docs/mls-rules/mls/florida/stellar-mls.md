# Stellar MLS (My Florida Regional MLS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

Stellar is governed by the MLS Grid rule set. Stellar's Article 19 is the MLS Grid IDX rules republished article by article. Read [MLS Grid rules](../../national/mls-grid-rules.md) first; this file lists only what is local to Stellar.

## Basics

- States/coverage: Florida. Orlando, Tampa and Sarasota.
- Members: about 59,000 members and 300,000+ listings (vendor-reported by Showcase IDX). An older headline gives 75,000+ (Nov 2022, snippet).
- MLS system: Matrix (the site refers to Matrix maintenance).
- Feed platform: MLS Grid and Bridge. "MLS Grid and Bridge API are our Web API solutions for IDX". MLS Grid member code `mfrmls`; local fields carry the `MFR_` prefix.
- Rules document and date: online at rules.stellarmls.com. Article 19 is "Stellar MLS IDX Rules and Regulations" (19.01-19.35) and Article 20 is VOW. Articles show "Last updated Sep 27, 2026" (19.22: "Nov 3, 2026").
- Data shares: CRMLS has a reciprocal data-sharing agreement with Stellar (snippet). A Stellar-MIBOR share was reported in November 2026 (snippet, headline only). Whether shares carry IDX display rights for vendors was not found.
- State rules: [Florida](../../states/florida.md); [state table](../../states/state-requirements.md).

## Vendor licensing and fees

- Agreement: "A three-party agreement between the Broker, Vendor (in-house developer), and Stellar MLS." A vendor needs a separate agreement for each broker it works with.
- MLS Grid route: the vendor registers at app.mlsgrid.com and must demonstrate "a fully working application or product". A sample data set is available during development.
- Bridge route: complete the Data Delivery Questionnaire.
- The participant must have "executed a MLS GRID IDX Master Data License Agreement" (Article 19.06).
- Vendor products require at least one active Stellar broker client, are "subject to routine data audit checks", and must supply a quarterly list of shared clients.
- Approval timeline: not stated.

| Licence | Fee |
|---|---|
| IDX via MLS Grid or Bridge | No Stellar fee listed |
| Firm Internal Use | "$450 annually per office, capped at $7,500" |
| VOW | "$450 per office annually, capped at $7500" |
| Vendor Product | "$7500 per product annually and $2500 for each additional product" |

- Estimate from the access-routes notes: at $7,500 a year Stellar needs about 13 Solo customers to break even, ignoring all other costs.

## Attribution

See MLS Grid rules. Local points:

- Stellar's Article 19.22 requires listing brokerage name, listing number and status "immediately adjacent to the property information", the cooperating brokerage name or the prescribed disclaimer on sold listings, and the median-typeface rule. It omits the "email or phone provided by the Member Participant" wording that is in the September 2026 MLS Grid master rules. Notes inference: building to the MLS Grid version (which includes listing broker contact) satisfies both.
- The site owner must show "the name and email or phone number of the brokerage firm under which the Member Participant operates" (Article 19.13).
- Thumbnails: at most eight criteria, no site-owner contact or branding (Article 19.10).

## Disclaimer, copyright and logo

See MLS Grid rules for the exact text; nothing local found in the notes. The MLS Grid disclaimer with date and time stamp, the "Listings courtesy of [MLS] as distributed by MLS GRID" source line, the MLS Grid logo on the first page where listings appear, and the DMCA paragraphs all apply (Articles 19.23, 19.24, 19.30).

Sold-listing disclaimer quoted in Article 19.22:

> Properties displayed may be listed or sold by various participants in the MLS

## Refresh

Every 12 hours (Article 19.11). See MLS Grid rules.

## Limits and prohibited fields

- Minimum 500 or 50%; maximum 2,500 per search (Article 19.26).
- Only fields designated by MLS Grid. "Vendors may request a comprehensive list of confidential fields from the MLS Grid for each MLS." (Article 19.19). Stellar's confidential-field list was not found.

## Sold and pending display

- Stellar's Article 19.27 text: "The display of expired, withdrawn, and sold listings may be prohibited by the Member Participant's applicable Governing Documents... If expired, withdrawn, or sold listings are available in MLS GRID Data for IDX, the display of those listings authorized." This wording includes "sold" and differs from the September 2026 MLS Grid master text.
- On sold listings, show the cooperating brokerage name or the disclaimer above.
- Years of sold data in the Stellar IDX feed: Not found.

## Registration and VOW

- A VOW "must reside behind a login and be non-accessible to the public". VOW data is subject to periodic audits.
- Otherwise see MLS Grid rules (VOW Rules).

## Co-mingling, AI, photos and lead forms

See MLS Grid rules. Local points:

- Co-mingling is allowed with source labelling (Article 19.16). AVM and comments are switched off at seller request (19.14). No "search the MLS" wording (19.32). No spam use (19.18).
- Stellar has separate listing photo rules ([Stellar photo rules](https://www.stellarmls.com/photorules)); their content is not in the notes.
- AI: the MLS Grid AI Use Addendum applies. Nothing Stellar-specific was found.

## Unusual rules

- Stellar is the heaviest entry cost among the Florida MLSs with published fees ($7,500 per vendor product per year).
- A working product must be demonstrated before approval, and a quarterly client list is required.
- Whether display rules on the Bridge route are identical to the MLS Grid rules was not found.

## Site configuration checklist

- Apply the full MLS Grid profile (see [MLS Grid rules](../../national/mls-grid-rules.md)): attribution with listing brokerage name, listing number, listing broker email or phone, and status next to the property information; the timestamped disclaimer; the "Listings courtesy of Stellar MLS as distributed by MLS GRID" style source line; the MLS Grid logo on the first page where listings appear; the two DMCA paragraphs; 12-hour refresh; 500 minimum and 2,500 maximum results per search; thumbnail limits; no "search the MLS" wording; scraping notice; per-listing AVM and comment switch.
- Include the listing broker's email or phone even though Stellar's own 19.22 omits it.
- On sold listings show the cooperating brokerage or the "Properties displayed may be listed or sold by various participants in the MLS" disclaimer.
- Show the site owner's brokerage name and its email or phone.
- Strip the `MFR_` prefix from local fields and keys for display.
- Keep any VOW behind a login.
- Maintain a list of shared clients that can be supplied to Stellar quarterly.
- Apply the Florida brokerage-name rule (see [Florida](../../states/florida.md)).

## Source depth and gaps

Source depth: rule text read.

- Years of sold data in the Stellar IDX feed, Stellar's confidential-field list, and Bridge-route display rules (whether identical to MLS Grid rules) were not found.
- Stellar's "Operating Policies and Procedures as of 04-25-2025" PDF was downloaded but not analysed.
- Approval timeline is not stated.
- Adoption of delayed-marketing listings at Stellar was not confirmed.

## Sources

- [Stellar Data Delivery](https://www.stellarmls.com/data-delivery)
- [Stellar rules](https://rules.stellarmls.com/) and [Article 19 index](https://rules.stellarmls.com/category/article-19-stellar-mls-idx-rules-and-regulations)
- [Article 19.06](https://rules.stellarmls.com/article/article-1906-control-and-branding); [19.10](https://rules.stellarmls.com/article/article-1910-criteria-for-thumbnail-display); [19.11](https://rules.stellarmls.com/article/article-1911-refresh-of-mls-grid-data-downloads); [19.13](https://rules.stellarmls.com/article/article-1913-identifying-member-participants-brokerage-firm); [19.14](https://rules.stellarmls.com/article/article-1914-third-party-comments-and-automated-value-estimates); [19.16](https://rules.stellarmls.com/article/article-1916-co-mingling-of-data); [19.18](https://rules.stellarmls.com/article/article-1918-unauthorized-idx-advertising); [19.19](https://rules.stellarmls.com/article/article-1919-display-of-fields-of-data); [19.22](https://rules.stellarmls.com/article/article-1922-identifying-the-listing-brokerage); [19.23](https://rules.stellarmls.com/article/article-1923-identifying-the-source-of-idx-listings); [19.24](https://rules.stellarmls.com/article/article-1924-consumer-use-of-idx-listings); [19.25](https://rules.stellarmls.com/article/article-1925-map-display-of-idx-listings); [19.26](https://rules.stellarmls.com/article/article-1926-limit-on-number-of-listings-displayed); [19.27](https://rules.stellarmls.com/article/article-1927-display-of-off-market-or-sold-listings); [19.30](https://rules.stellarmls.com/article/article-1930-required-dmca-notice); [19.32](https://rules.stellarmls.com/article/article-1932-prohibited-language); [19.35](https://rules.stellarmls.com/article/article-1935-service-fees-charges-and-fines)
- [Stellar photo rules](https://www.stellarmls.com/photorules)
- [Showcase IDX: Stellar](https://showcaseidx.com/mls-coverage/stellar-mls-stellar/) (vendor-reported)
- [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- [HousingWire: CRMLS, Stellar, Bright data sharing](https://www.housingwire.com/articles/california-regional-stellar-bright-mls-data-sharing-agreements-real-estate-agents/) (snippet); [Real Estate News, Nov 2026](https://www.realestatenews.com/2026/11/05/redistribute-expands-broker-access-stellar-mibor-share-data) (snippet)
- [Fla. Admin. Code R. 61J2-10.025](https://www.law.cornell.edu/regulations/florida/Fla-Admin-Code-Ann-R-61J2-10-025)
