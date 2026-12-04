# Arizona Regional MLS (ARMLS), Phoenix

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States and coverage: Arizona, Phoenix (from the notes' heading). Detailed coverage: Not found.
- Members: Not found
- MLS system: Not found
- Feed platform: Direct. Feeds are "available via Web API to those who are entitled to a feed"; the page shows a RESO Certified Platinum badge and names no third-party platform. The data-access notes list ARMLS as a founding member of MLS Aligned (2018 press release, snippet); whether MLS Aligned is still active was not established.
- Rules document and date: "ARMLS Rules & Regulations, Last Updated: May 28, 2026"; IDX rules are section 23. The ARMLS VOW Rules and the Content Access Policy were not read.
- State rules: see [state requirements](../../states/state-requirements.md). The state table has a verified Arizona row (Ariz. Admin. Code R4-28-502).

## Vendor licensing and fees

- Steps (broker or vendor): submit the intake form (email verification, ContractSafe-hosted), then ARMLS review, agreement, feed provisioning and integration.
- Fees published on the ARMLS data feeds page:

| Item | Fee as stated |
|---|---|
| IDX and back-office feeds | "five free feeds per brokerage; additional feeds are $150/month each" |
| VOW | $150/month, billed to broker or subscriber |
| Brokerage own-listings feed | Free |
| Vendor feeds | "typically $1,000–$1,500 per product per month, depending on the dataset" |

- The data-access notes turn the vendor figure into an estimate of $12,000 to $18,000 a year, and estimate break-even at 21 to 31 Solo customers at $49/month (both are estimates).
- Vendors must be approved and listed on ARMLS's products page. A consultant serving several subscribers can become an "ARMLS Preferred Vendor" to use one feed across clients.
- Agreement type: Content License Agreement. IDX penalties are governed by that agreement, not the ARMLS Penalty Policy (rule 23.5).
- Participants must notify ARMLS of intent to display and give direct access for monitoring (23.2.1).
- Contacts: contracts@armls.com, (480) 894-4006; api@armls.com.
- Approval timeline and formal live-site review: not stated on the page.
- Notes inference: a SaaS platform serving many ARMLS agents would probably be priced as a vendor ($1,000–$1,500 per product per month) unless each brokerage uses one of its five free feeds; this needs confirming with contracts@armls.com.

## Attribution

- 23.2.12:

> "All listings displayed pursuant to IDX shall identify the listing firm, and the email or phone number provided by the listing Participant in a reasonably prominent location and in a readily visible color and typeface not smaller than the median used in the display of listing data."

- 23.2.13: thumbnails and texts of 200 characters or less are exempt only when linked directly to a display with all required disclosures.
- Listing agent name: not required by the text read.

## Disclaimer, copyright and logo

- 23.3.4: sites shall state:

> "All information should be verified by the recipient and none is guaranteed as accurate by ARMLS"

- 23.3.3:

> "All listings displayed pursuant to IDX shall show ARMLS as the source of the information."

- Copyright notice wording, logo or icon, and last-updated timestamp: Not found in section 23.

## Refresh

"at least once every twelve (12) hours" (23.2.5).

## Limits and prohibited fields

- Only ARMLS-designated fields may be displayed; confidential fields (showing instructions, property security information) are prohibited; listing-agreement type may not be shown (23.3.1, 23.3.1.1).
- Seller and occupant names, phone numbers and emails are prohibited (23.3.6).
- Maximum results per search: Not found in section 23.

## Sold and pending display

- "Display of Coming Soon, expired, and cancelled listings is prohibited." (23.3.5)
- Sold-data years: Not found in section 23.

## Registration and VOW

- Any ARMLS subscriber may operate a VOW if compliant; the fee is $150/month.
- VOW rule text: not read.

## Co-mingling, AI, photos and lead forms

- Co-mingling is permitted with other MLS IDX feeds where the participant holds participatory rights in those MLSs; a single search and single results page are allowed (23.2.10).
- Indexing: the display-only rule "does not require Participants to prevent indexing of IDX listings by recognized search engines" (23.2.2).
- Framing: a participant who opts out on a blanket basis "may not download, frame or display" others' data (23.1).
- AVM and comments: disabled per listing on seller request (23.2.8). The feed page adds: "AVMs are considered back-office tools, though aggregated results may be displayed publicly".
- Back-office feeds: "Data must NOT be displayed publicly" and not distributed externally.
- No modification of other participants' listing data; other-source data must be clearly separated and sourced (23.2.11).
- Photos and watermarks, lead forms, AI: Not found.

## Unusual rules

- 23.3.7:

> "The Participant's brokerage name must be visible on the front page of the online display and each subsequent page of the online display, without the necessity of scrolling down, regardless of the screen size of the display."

- 23.3.8: a team name must make clear the team is part of the brokerage; a large team name with a much smaller brokerage symbol "is not sufficient".
- 23.3.9: the brokerage name "must be spelled out in its entirety" (no "SE" for "Southeast Valley").
- 23.3.10: a franchise office must be identified; "simply displaying the franchise name alone is not sufficient".
- Notes inference: the site header must keep the full licensed brokerage name visible without scrolling at every breakpoint, including mobile; a collapsing header that hides the brokerage name on small screens would breach 23.3.7.

## Site configuration checklist

- Show the listing firm and the listing participant's email or phone on every listing at a typeface not smaller than the median listing-data type. Cards of 200 characters or less may omit them only if they link directly to a compliant display.
- Show ARMLS as the source on all listings and state "All information should be verified by the recipient and none is guaranteed as accurate by ARMLS".
- Refresh at least every 12 hours.
- Do not display Coming Soon, expired or cancelled listings.
- Display only ARMLS-designated fields; exclude confidential fields, listing-agreement type and seller or occupant contact details.
- Keep the participant's brokerage name visible on every page without scrolling at every screen size, spelled out in full, with the franchise office identified where applicable.
- Where a team name is shown, make clear the team is part of the brokerage; do not pair a large team name with a much smaller brokerage mark.
- Provide a per-listing switch to disable AVM and comments at the seller's request.
- Never display back-office feed data publicly.
- Keep other-source data clearly separated and sourced; do not modify other participants' listing data.

## Source depth and gaps

Source depth: rule text read.

- The VOW rules and the Content Access Policy were not read.
- Sold-data depth and any per-search cap were not found.
- ADRE (Arizona Department of Real Estate) advertising rules were not researched by the West notes.
- Coverage, member count and MLS system vendor were not found.
- Whether a multi-tenant platform is priced as a vendor or can ride on brokerages' free feeds needs confirming with ARMLS.

## Sources

- [ARMLS IDX policy PDF](https://armls.com/docs/armls-idx-policy.pdf)
- [ARMLS Rules & Regulations](https://armls.com/docs/armls-rules-regulations.pdf.pdf)
- [ARMLS VOW Rules](https://armls.com/docs/ARMLS-VOW-Rules.pdf) (not read)
- [ARMLS Content Access Policy](https://armls.com/docs/content-access-policy.pdf) (not read)
- [ARMLS Data Feeds & Vendor Info](https://armls.com/data-feeds-vendor-info)
- [Peregrine IT: MLS IDX integration cost](https://peregrine-it.com/blog/mls-idx-integration-cost) (cited in the data-access notes for the same fee figures)
