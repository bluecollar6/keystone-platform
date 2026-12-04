# REcolorado (Denver metro)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

REcolorado's own policy was read and is the basis of this sheet. Its text is nearly identical to the shared MLS Grid rule set (see [MLS Grid rules](../../national/mls-grid-rules.md)), and the MLS Grid IDX Rules still carry a REcolorado-only clause, but REcolorado says it is moving data delivery from MLS Grid to Bridge.

## Basics

- States and coverage: Colorado, Denver metro (from the notes' heading). Detailed coverage: Not found.
- Members: Not found
- MLS system: The site refers to "IntraMatrix" features, which the notes say implies a Matrix front end.
- Feed platform: Bridge Interactive (subscribers log in via the CONNECT dashboard). REcolorado's IDX page (updated July 10, 2025) says it is moving its data delivery platform from MLS Grid to Bridge. The MLS Grid developer docs still list "recolorado" as an originating system, and whether REcolorado data is still obtainable through MLS Grid in December 2026 was not established.
- Rules document and date: "IDX & VOW Policy, Revised April 2026" (PDF metadata dated June 17, 2026); "MLS Policy, Revised November 2026".
- State rules: see [state requirements](../../states/state-requirements.md). The Colorado row there rests on the 2017 baseline (rule since renumbered, not re-verified).

## Vendor licensing and fees

- Steps: create or log in to a Bridge account; create an application describing the product and use case (one feed per application); Data Access > Request Data Access > REcolorado > Apply; REcolorado reviews and supplies a licence agreement based on the use case; complete the agreement and questionnaire in Bridge; approval and integration.
- Feed types: IDX, Back Office (not for public sites), VOW, PDAP (three-party agreement with the office's Participant).
- "REcolorado® will respond to all IDX requests within three business days, barring extenuating circumstances" (IDX & VOW Policy).
- "Subscribers must complete an IDX data license prior to MLS providing access" and "must register all domain names accessing IDX content with the MLS"; they must give the MLS direct access for monitoring (section 1.3).
- Fees conflict between the notes' sources:

| Source | Fee as stated | Caveat |
|---|---|---|
| REcolorado data page | Not published; contact datalicensing@recolorado.com | First-party |
| Peregrine IT roundup (data-access notes) | IDX content $500 establishment fee then $150/month; VOW or all content $1,500 then $500/month | Third-party, September 2026 |
| iHomefinder REcolorado page | Pass-through of $15 per IDX URL per month plus a one-time $25 per URL | Old, unverified; search snippet, page not opened |

- The data-access notes estimate first-year cost at $2,300 and break-even at 4 Solo customers (estimates, built on the Peregrine IT figures).
- Bridge itself is reported not to charge vendors or brokerages for integration (third-party profile; search snippet).
- Free alternative: REcolorado "IDX Frame" (map search framed into the member's site).
- Notes inference: per-agent custom domains each need registering with REcolorado before going live.

## Attribution

- Section 1.4:

> "All listings displayed pursuant to IDX shall identify: 1. The listing brokerage name, the listing number, the attribution fields, and the status of the listing immediately adjacent to the property information."

> "Required items must be displayed in a readily visible color and typeface not smaller than the median used in the display of listing data. For example, no tiny text or gray text displayed on a gray background."

- Closed listings: "the name of the cooperating brokerage or the following disclaimer must also appear: 'Properties displayed may be listed or sold by various Subscribers in the MLS'".
- Thumbnails: no more than eight criteria; a thumbnail of another subscriber's listing "may not include contact information or branding of the Subscribers IDX site or brokerage".
- Map pop-ups need not carry the required elements if the consumer can click through to them or they appear elsewhere on the page.

## Disclaimer, copyright and logo

- Required text:

> "Based on information submitted to the MLS as of (date and time MLS data was obtained). All data is obtained from various sources and may not have been verified by broker or the MLS. Supplied open house information is subject to change without notice. All information should be independently reviewed and verified for accuracy. Properties may or may not be listed by the office/agent presenting the information."

- Consumer-use statement: IDX information is for consumers' personal non-commercial use, only to identify prospective properties for purchase, sale or lease, "deemed reliable but is not guaranteed by REcolorado®", and may be subject to an End User License agreement prescribed by REcolorado.
- If listings are filtered:

> "Some IDX listings have been excluded from this website"

- DMCA: two prescribed paragraphs must be conspicuously displayed (notices to dataintegrity@recolorado.com and tchapman@recolorado.com); a subscriber receiving a DMCA notice must tell the MLS within 24 hours. The paragraphs' wording is not reproduced in the notes.
- Anti-scraping notice: the site must prominently post that any use of data other than by a consumer looking to purchase, sell or lease real estate is prohibited.
- Logo: REcolorado's logo and name may only be used by authorised licensees (MLS Policy sections 12.2–12.3). A per-listing logo requirement was not found.

## Refresh

"at least once every twelve (12) hours to include new data and exclude data that has been removed" (IDX & VOW Policy).

## Limits and prohibited fields

- A consumer query "shall not be limited to fewer than five hundred (500) listings or fifty percent (50%), whichever is fewer, and no more than two thousand-five hundred (2,500) listings per search" (map pins exempt).
- Confidential fields (showing instructions, property security information) are prohibited; a full list is available from the MLS on request. Seller and occupant names, phones and emails are prohibited.
- Download cap: users may not download more than 500 listings per month from the MLS; only Participants may persistently store more than 500 (MLS Policy section 12.4; this applies to MLS system use, and the context was not fully read).

## Sold and pending display

- "IDX Subscribers are prohibited from displaying sold content that is more than three years old unless requested"; on request and vetting, sold data from January 1, 2012 forward may be allowed.
- "Display of Expired and Withdrawn listings is prohibited."
- On closed listings the cooperating brokerage name or the "Properties displayed may be listed or sold by various Subscribers in the MLS" disclaimer must appear (see Attribution).
- The MLS Grid IDX Rules (September 17, 2026) still carry a "For REcolorado Participants only" clause prohibiting closed listings over three years old, which matches REcolorado's own policy.

## Registration and VOW

- VOW rules are section 2 of the same policy. MLS content on a VOW must be refreshed "at least once every twelve (12) hours", and VOWs must deter scraping with measures such as firewalls. The remainder of the VOW section was not read in detail.
- The VOW feed is for data "behind a consumer registration or login".

## Co-mingling, AI, photos and lead forms

- Co-mingling is allowed with other MLS sources; "Listings obtained from other sources or MLSs must display the source from which each listing was obtained".
- Framing: "Subscribers may frame their websites with their own logos and navigation"; deceptive or unauthorised framing of brokerage websites is prohibited; co-branding is fine if the participant's logo is larger than any third party's.
- Deceptive metatags and keywords to divert traffic are prohibited.
- AVM and comments: disabled per listing at seller request.
- Normalisation with RESO-approved synonyms is expressly allowed; other modification is prohibited.
- Social media: IDX listings may be shared on a business Facebook page (not individual pages) with required fields.
- No use of listings for unsolicited advertising or spam.
- Logos and advertising on photos submitted to the MLS are prohibited (MLS Policy).
- AI, photo watermarking on display and lead-form placement: Not found.

## Unusual rules

- Prohibited language: the site may not say consumers can "search the MLS" or "access the MLS". REcolorado may object to domain names confusingly similar to its own or using "Multiple/Multi", "Listing/List", "Service/System". Deceptive domain names playing on competitors' names are barred.
- The leftover REcolorado clause in the MLS Grid IDX Rules sits oddly with the announced move to Bridge (the notes' observation).
- Notes inference: because REcolorado's policy text is nearly identical to the MLS Grid IDX Rules (same disclaimer, same 500/2,500 band, same DMCA paragraphs), one "MLS Grid-style" compliance template could serve NWMLS and REcolorado with MLS-specific overrides.

## Site configuration checklist

- Complete the IDX data licence and register every domain that will show IDX content (including each per-agent custom domain) with REcolorado before launch.
- Show the listing brokerage name, listing number, the attribution fields and the listing status immediately adjacent to the property information, at a typeface not smaller than the median, with no low-contrast text.
- On closed listings show the cooperating brokerage name or the "Properties displayed may be listed or sold by various Subscribers in the MLS" disclaimer.
- Keep thumbnails to eight criteria at most, with no site-owner contact information or branding on another subscriber's listing.
- Show the timestamped disclaimer ("Based on information submitted to the MLS as of ..."), the consumer-use statement naming REcolorado, the two DMCA paragraphs, and the posted anti-scraping notice.
- If listings are filtered by objective criteria, state "Some IDX listings have been excluded from this website".
- Refresh at least every 12 hours, removing data that has been removed.
- Cap results at 2,500 listings per search (map pins exempt).
- Do not display sold content more than three years old unless REcolorado has approved it on request.
- Do not display Expired or Withdrawn listings, confidential fields, or seller and occupant contact details.
- Label the source of every listing obtained from another source or MLS.
- Provide a per-listing switch to disable AVM and comments.
- Do not say consumers can "search the MLS" or "access the MLS"; avoid domain names using "Multiple/Multi", "Listing/List", "Service/System".
- Keep any third-party logo smaller than the participant's.

## Source depth and gaps

Source depth: rule text read.

- The fee schedule is not published by REcolorado; the only figures are third-party and conflict.
- Whether REcolorado data is still obtainable through MLS Grid in December 2026 was not established.
- Colorado Division of Real Estate advertising rules were not researched by the West notes.
- Member count and coverage were not found.
- The VOW section was not read in detail; the DMCA paragraph wording is not in the notes; the context of the 500-listing download cap was not fully read.

## Sources

- [REcolorado Data Delivery – Bridge](https://recolorado.com/data/)
- [REcolorado IDX page, updated July 10, 2025](https://www.recolorado.com/pros/idx)
- [REcolorado DataPolicy.pdf (IDX & VOW Policy, Revised April 2026)](https://cdn.recolorado.com/files/data/DataPolicy.pdf)
- [REcolorado MLS Rules and Regulations (MLS Policy, Revised November 2026)](https://cdn.recolorado.com/files/MLS-Rules-and-Regulations.pdf)
- [iHomefinder REcolorado page](https://www.ihomefinder.com/?p=10297) (old, unverified; search snippet, page not opened)
- [apis.io Bridge pricing profile](https://apis.io/plans/bridge-interactive/bridge-interactive-plans-pricing/) (third-party; search snippet)
- [MLS Grid IDX Rules, updated September 17, 2026](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [Peregrine IT: MLS IDX integration cost](https://peregrine-it.com/blog/mls-idx-integration-cost) (third-party; cited in the data-access notes)
- [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt) (originating-system list; cited in the data-access notes)
