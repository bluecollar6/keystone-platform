# Northeast Florida MLS (realMLS, NEFMLS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States/coverage: Florida. Northeast Florida, Jacksonville.
- Members: "NEFAR serves over 9,000 members" (vendor-reported by Showcase IDX).
- MLS system: Flexmls (the notes list realMLS as an example Flexmls MLS).
- Feed platform: Spark API, and RETS through the realmls.redatavault.com licensing system.
- Rules document and date: "Rules and Regulations of the Northeast Florida Multiple Listing Service, Inc. Last Revised October 28, 2020" (IDX section). Notes inference: the PDF is served from a "stage." subdomain and dated 2020, so realMLS may have newer rules not linked publicly.
- State rules: [Florida](../../states/florida.md); [state table](../../states/state-requirements.md).

## Vendor licensing and fees

- Annual fee: $72 for each of IDX, VOW, Back Office and Brokerage Data.
- The licence agreement is signed online during the request. For Spark, "the vendor submits the request, and you approve it via an email".
- Setup and monthly fees: not listed. Timeline and site review: not stated.
- Licence agreement dated 12-2020: no refunds on termination; the MLS may terminate at its sole discretion.
- Spark's own platform fee is separate. See [data access routes](../../national/data-access-routes.md).
- Estimate from the access-routes notes: first-year cost $72; break-even at 1 Solo customer ignoring all other costs.

## Attribution

- Thumbnail: defined as "no more than five lines of text and/or small photograph". It "may include the listing broker or listing broker's licensee's name conspicuously displayed in type that is at least as large as the largest type size" and "may not include any Branding". It may contain only text data, a photo and buttons linking to the detail display.
- Detail display: immediately after the property information, the listing broker's firm name "in a readily visible color and typeface not smaller than the median". No branding within the "body" of the listing.

## Disclaimer, copyright and logo

Copyright (exact, on any detailed display of another broker's listing):

> Copyright (insert current year) Northeast Florida Multiple Listing Service, Inc. All rights reserved.

"It is not permissible to substitute a 'c' in parenthesis". If the symbol cannot be shown the word "Copyright" must be spelled out.

First-page disclosure (exact, or language achieving the same):

> The data relating to real estate for sale on this web site comes in part from the Internet Data Exchange (IDX) program of the Northeast Florida Multiple Listing Service, Inc. Real estate listings held by brokerage firms other than [insert firm name] are marked with the listing broker's name and detailed information about such listings includes the name of the listing brokers. Data provided is deemed reliable but is not guaranteed.

Search results must carry this or similar:

> Information deemed reliable but not guaranteed

- Logo: optional ("At the option of NEFMLS").
- Timestamp: Not found.

## Refresh

"at least every 12 hours", with suspension for failure.

## Limits and prohibited fields

- Minimum 500 or 50% per query.
- Partial displays must disclose the selection basis.
- Prohibited fields: Not found.

## Sold and pending display

- IDX scope: "All property types; Active, Pending, and 3 years of Sold (back to Jan 1, 2012 on request)".
- VOW: all statuses.

## Registration and VOW

- IDX registration: Not found as a requirement.
- VOW is "after a broker-consumer relationship is established" and covers all statuses.

## Co-mingling, AI, photos and lead forms

- Co-mingling with other REALTOR association MLS feeds is allowed.
- Indexing need not be prevented.
- Framing is permitted.
- No site branding in thumbnails or within the body of another broker's listing, which constrains where a lead form or agent card can sit.
- AI and derived-work terms: Not found. Photos: Not found.

## Unusual rules

- A "(c)" may not be substituted for the copyright symbol.
- The listing broker's name on a thumbnail, where shown, must be at least as large as the largest type size.

## Site configuration checklist

- Refresh at least every 12 hours.
- Keep result cards to five lines of text and a small photo, with no site branding. If the listing broker's name is shown on the card, make it at least as large as the largest type.
- On detail pages show the listing broker's firm name immediately after the property information, in type no smaller than the median, and keep site branding out of the listing body.
- Show the exact copyright line with the current year on every detailed display of another broker's listing, using the © symbol or the word "Copyright", never "(c)".
- Show the first-page IDX disclosure with the firm name filled in.
- Show "Information deemed reliable but not guaranteed" or similar on search results.
- Do not cap results below 500 or 50%. If only part of the database is shown, disclose the selection basis.
- Limit IDX sold display to 3 years unless data back to 1 January 2012 has been requested.
- Apply the Florida brokerage-name rule (see [Florida](../../states/florida.md)).

## Source depth and gaps

Source depth: rule text read.

- The rules read are dated 28 October 2020 and come from a staging subdomain. Any post-2020 revision was not found.
- AI and derived-work terms and site review practice were not found.
- Prohibited-field lists, timestamp and photo rules were not captured.
- The current official Spark price is not confirmed.

## Sources

- [realMLS Data Licensing Options](https://realmls.com/?p=548)
- [NEFMLS IDX Rules and Regulations (last revised October 28, 2020)](https://stage.realmls.com/wp-content/uploads/NEFMLS-IDX-Rules-Regulations.pdf)
- [NEFMLS IDX License Agreement (12-2020)](https://realmls.com/wp-content/uploads/NEFMLS-IDX-License-Agreement-12-2020.pdf)
- [Showcase IDX: Northeast Florida MLS](https://showcaseidx.com/mls-coverage/northeast-florida-multiple-listing-service-nef-nefmls/) (vendor-reported)
- [Fla. Admin. Code R. 61J2-10.025](https://www.law.cornell.edu/regulations/florida/Fla-Admin-Code-Ann-R-61J2-10-025)
