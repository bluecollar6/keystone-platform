# Houston REALTORS Information Service (HAR / HRIS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States/coverage: Texas (Houston). County list: Not found.
- Members: "HAR serves 36,000 real estate professionals" (vendor-reported, Showcase IDX).
- MLS system: Matrix ("HAR Matrix").
- Feed platform: Not found. HAR did not appear in the MLS Grid member table rows the notes could read. Repliers announced a partnership with HAR.com in April 2026 (search snippet); this is an aggregator relationship, not a statement of HAR's vendor feed platform.
- Rules document and date: "Rules and Regulations—Multiple Listing Service... of the Houston Realtors Information Service, Inc.", footer date 6/08/2026, 54 pages. IDX is Rule 18. Rule 20 covers "Internet Public Display of MLS Sold Data".
- State rules: see [Texas](../../states/texas.md) and the [state table](../../states/state-requirements.md). The TREC IABS and Consumer Protection Notice home-page links apply to every Texas site regardless of MLS.

## Vendor licensing and fees

- Participants may not give the MLS database to any third party "except in cases where a Participant has entered into a HRIS authorized third party processing agreement", signed by both and filed with HRIS "before the MLS issues access authorization privileges to the third party".
- Agreement template (older copy, per search summary): HRIS decides at its discretion whether to grant access and may charge interface costs.
- Vendor pass-through to the agent: $10/month (Showcase IDX). This is the IDX vendor's pass-through, not HAR's vendor fee.
- Official vendor fees: Not found. No published vendor fee schedule was found for HAR.
- Approval timeline: Not found.
- Pre-launch site review: Not found.

## Attribution

- 18.3.3: listings "shall identify the listing firm and the email or phone number provided by the listing participant in a reasonably prominent location and in a readily visible color and typeface not smaller than the median used in the display of listing data and if hyperlinked, may only link to the listing firm's web site". The 200-character exemption applies.
- Rule 12 area: "Any display of listing information, including pending information and sold information... must include the name of the listing firm".
- Notes inference: listing-broker hyperlinks may only point to the listing firm's site, so the listing-firm name must not link to the agent's own contact form.

## Disclaimer, copyright and logo

18.3.5 (exact), the source line:

> Copyright © (current year), Houston Realtors Information Service, Inc.

18.3.5 also requires:

> All information provided should be independently verified

- 18.3.6: the site must acknowledge the feed is for consumers' personal, non-commercial use and "is not guaranteed accurate by the MLS".
- 18.2.5 (timestamp):

> The date of the last data update shall be displayed.

- 18.3.13: a prescribed disclaimer is required if the site includes or links to AVM estimates. The text was not captured in the notes.
- Older agreement wording (per search summary of an older third-party agreement copy): "Data provided by HAR.com © Copyright YYYY".
- Mandatory logo or icon: not required in the text read.

## Refresh

"at least once every 12 hours" (18.2.5). The date of the last data update must be displayed (18.2.5).

## Limits and prohibited fields

- 18.3.1 confidential fields: "showing instructions, property security information, appointment number, agent remarks, list date, expiration date, sales price, interest rate, tax exemptions, etc."
- 18.3.10: no seller or occupant contact details.
- Maximum listings per search: Not found (not captured).
- Notes inference: for HAR listings the platform must suppress close price, list date (and therefore days on market derived from it), agent remarks and tax-exemption fields.

## Sold and pending display

- 18.3.9: "Display of a listing with a status as coming soon, expired, withdrawn, terminated, or private per seller is prohibited. The sales price for a particular property address is confidential and may not be displayed."
- Rule 20 "Internet Public Display of MLS Sold Data": participants may show sold or rental data only via "An application which provides 'partial' sales data, including property address and sale date, but restricts the display of sales prices to broad ranges as approved by the HRIS Board", with "a hyperlink to a har.com-hosted Home Detail Report" (which excludes the sales price and names listing and selling brokers), usable "by framing such information on www.har.com".
- Rentals: last listed rate with the statement:

> The final property lease may have been at a different rate.

- Any display of pending or sold information must include the name of the listing firm (Rule 12 area).
- Sold price confidentiality is imposed by HAR's own rules (18.3.9 and Rule 20), not only by Texas non-disclosure status.

## Registration and VOW

HAR VOW rule text was not read. A vendor guide (MLS Import) states sold data requires a VOW with login; this is unverified against the rules.

## Co-mingling, AI, photos and lead forms

- Co-mingling is allowed (18.2.10). Listings from other sources "must display the source" (18.3.8).
- Indexing by search engines need not be prevented (18.2.2).
- AVM and third-party comments must be switched off for a listing at the seller's request (18.2.8).
- Non-principal agents may display IDX by framing the association site, an authorised data licensee, or the broker's site (18.3.4).
- An audit trail is required for persistent downloads (18.3.12).
- Photos: digitally altered images must carry the watermark "Image does not represent actual property as is" at least 1024 x 89 pixels in Arial and cannot be the primary image.
- HAR-Unlock data share: shared listings "will not be included in any data feeds (IDX, VOW, syndication portals, etc.)".
- AI: Not found.
- Lead forms: no specific rule found. HAR restricts where the listing-firm link may point (18.3.3).

## Unusual rules

- The sale price for a particular address is confidential and may not be displayed; public sold display is limited to price ranges approved by the HRIS Board with a link to a har.com-hosted Home Detail Report (18.3.9, Rule 20). The notes call this the strictest sold-data rule among the southern MLSs read.
- List date is a confidential field (18.3.1).
- The date of the last data update must be displayed (18.2.5).
- A listing-firm hyperlink may only link to the listing firm's website (18.3.3).

## Site configuration checklist

- Show the listing firm and the listing participant's email or phone on every listing, at no smaller than the median listing-data type size; if the firm name is a link, link only to the listing firm's website.
- Show the listing firm name on pending and sold displays as well.
- Render the exact copyright line "Copyright © (current year), Houston Realtors Information Service, Inc.", the "All information provided should be independently verified" statement, and the personal non-commercial use and "not guaranteed accurate by the MLS" acknowledgement.
- Display the date of the last data update.
- Refresh at least every 12 hours.
- Never display the sale price of a specific address. Hide list date, expiration date, agent remarks, appointment number, interest rate, tax exemptions, showing instructions and security information; do not derive days on market from list date.
- Do not display coming soon, expired, withdrawn, terminated or private-per-seller listings.
- If sold data is shown publicly, limit it to address and sale date with Board-approved price ranges and a link to the har.com Home Detail Report; confirm the approved ranges and mechanism with HRIS.
- For rentals shown as leased, show the last listed rate with the prescribed rate statement.
- Label the source of listings from other sources.
- Support per-listing suppression of AVM and comments; if any AVM is shown or linked, obtain the 18.3.13 disclaimer text from HAR first.
- Keep an audit trail for persistent downloads.
- File an HRIS-authorised third-party processing agreement before requesting access.
- Apply the Texas home-page links in [Texas](../../states/texas.md).

## Source depth and gaps

Source depth: rule text read.

- HAR's vendor data platform, licence fees, approval timeline and compliance review were not found.
- The exact 18.3.13 AVM disclaimer text was not captured.
- The maximum listings per search was not captured.
- HAR VOW rules were not read.
- The third-party processing agreement was seen only as an older copy on a vendor site, per search summary.
- The price ranges approved by the HRIS Board under Rule 20 are not in the notes.

## Sources

- [HAR MLS Rules](https://content.harstatic.com/mls/pdf/MLSRules.pdf)
- [HAR/Unlock data share page](https://cms.har.com/abor)
- [HAR Third Party Processing Agreement copy](https://www.proagentwebsites.com/har.pdf) (older copy on a vendor site; per search summary)
- [Showcase IDX](https://showcaseidx.com/mls-coverage/houston-realtors-information-service-har/) (vendor-reported)
- [MLS Import](https://mlsimport.com/houston-association-of-realtors/) (vendor guide; unverified against the rules)
- [RISMedia](https://www.rismedia.com/2026/04/16/repliers-partners-with-the-har-com-to-expand-real-time-mls-data-access/) (Repliers partnership; search snippet)
