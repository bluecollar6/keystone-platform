# Regional Multiple Listing Service (RMLS), Oregon and SW Washington

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States and coverage: "Regional Multiple Listing Service, Inc. (RMLS) in Oregon and SW Washington" (IDX Compliance Checklist).
- Members: Not found
- MLS system: Not found
- Feed platform: Unknown. The checklist refers to an API with fields such as Media.PrivateYn and RESO status; the vendor or platform name was not found. The data-access notes list RMLS as a founding member of MLS Aligned (2018 press release, snippet); whether MLS Aligned is still active was not established.
- Rules document and date: "IDX Compliance Checklist" v.2025-06 (10 pages), which summarises "RMLS Internet Policy Document #1901" and "IDX & VOW Fields Document #1980". Neither underlying document was read. Contact: ds@rmls.com (Distribution Service team).
- State rules: see [state requirements](../../states/state-requirements.md), [Oregon](../../states/oregon.md) and [Washington](../../states/washington.md).

## Vendor licensing and fees

- Agreement: Listing Content License Agreement with an exhibit of distribution-services licence fees. "there are license fees to access the listing content. Unless you create your own website and access data on your own behalf, these license fees are normally paid by service providers"; RMLS does not regulate what service providers charge (undated FAQ; search snippet, page not opened).
- VOW: "$50/month fee for each VOW website", billed to the party receiving the feed (same undated FAQ; search snippet).
- A vendor page gives $10 per month for the RMLS IDX feed (search snippet, page not opened, currency unknown).
- Participants "must notify RMLS of their intention to display IDX information and must give RMLS direct access for purposes of monitoring / ensuring compliance" (checklist).
- Current fee exhibit: Not found. Approval timeline: Not found.

## Attribution

> "All listings displayed pursuant to IDX shall identify the listing brokerage name and the email or phone number provided by the listing participant in a reasonably prominent location and in a readily visible color and typeface not smaller than the median used in the display of listing data. It is recommended that this be displayed in under the photos or the property details section of the details page."

- Site owner's brokerage: "The brokerage name and/or logo needs to be visible 'above the fold' anywhere RMLS data is displayed", in a typeface not smaller than the median used for listing data.
- The checklist's sample cards show "Listing courtesy of XYZ Realty Group" next to the RMLS logo on thumbnails.

## Disclaimer, copyright and logo

"All three of the disclaimer statements examples below need to always appear anywhere RMLS data is shown" (sample language "or similar"):

A. Source of data:

> "The content relating to real estate for sale on this web site comes in part from the IDX program of the RMLS of Portland, Oregon. Real estate listings held by brokerage firms other than (Site owning Broker company name goes here) are marked with the RMLS logo, and detailed information about these properties includes the name of the listing brokers. Listing content is copyright @ YYYY RMLS, Portland, Oregon."

B. Disclaimer:

> "All information provided is deemed reliable but is not guaranteed and should be independently verified."

C. Update frequency:

> "This content last updated on (MM/DD/YYYY HH:MM). Some properties which appear for sale on this web site may subsequently have sold or no longer be available."

Logo:

> "The RMLS logo must be shown on each listing that is sourced from RMLS such as Search Results, Listing Detail pages, Map Marker Pop-ups, Featured Listing Sections, etc."

The logo must be clearly visible, "immediately following each listing on all search results and detail displays", and is supplied by RMLS.

## Refresh

"A refresh of all RMLS downloads and IDX displays must automatically be done at least once every 12 hours."

## Limits and prohibited fields

- Range-price listings: show the full range if possible; if one price only, it must be List Price; never $0.
- The address is withheld when "IDX Address Display Y/N" is no.
- "Any fields marked as confidential in RMLS cannot be displayed" (the list is in document #1980, not read).
- Maximum results per search: Not found.

## Sold and pending display

- "Displaying expired (EXP), withdrawn (WTH), or canceled (CAN) listings is prohibited."
- If more than one status is shown, the specific RMLS status must be shown on search and detail views, "NOT just listed as RESO status Contingent, Active Under Contract, etc." RMLS statuses listed: Bumpable Buyer (BMP), Short Sale Pending (SSP), Pending (PEN), Pending Lease Option (POP), Sold (SLD).
- Years of sold data: Not found.
- Notes inference: a status-mapping table is needed for RMLS so the UI prints RMLS's own status names instead of normalised RESO StandardStatus values.

## Registration and VOW

- VOW fields are defined in document #1980 (not read). The VOW fee is under Vendor licensing and fees.
- Registration rules: Not found.

## Co-mingling, AI, photos and lead forms

- "Co-mingling of multiple MLSs that the Participant is part of is permitted", provided the participant or subscriber holds participatory rights in those MLSs.
- Other-source data "must be clearly separated and must identify the source(s) of the data in the immediate proximity"; "modification or manipulation of actual listing data is not allowed".
- AVM and third-party comments must be disabled for a listing at the seller's request, and RMLS must be told.
- Photos: photos flagged Media.PrivateYn must not be displayed; only image numbers 2–48 can be private.
- Framing, indexing, AI and lead forms: Not found.

## Unusual rules

- The per-listing RMLS logo (including map marker pop-ups) and the mandatory native status labels (BMP/SSP/PEN/POP/SLD) are stricter than most MLSs in the West notes.
- An "Oregon Data Share" programme with its own set-up and ongoing fees per feed type appeared on a Squarespace-hosted page of uncertain ownership (search snippet, not verified).

## Site configuration checklist

- Show the listing brokerage name and the listing participant's email or phone on every listing, at a typeface not smaller than the median listing-data type (recommended position: under the photos or in the property details section).
- Keep the site owner's brokerage name and/or logo visible above the fold anywhere RMLS data is displayed.
- Show the RMLS-supplied logo on every RMLS-sourced listing, immediately following the listing, in search results, detail pages, map marker pop-ups and featured-listing sections.
- Show all three disclaimer statements (source of data with copyright year, reliability disclaimer, and a "last updated on (MM/DD/YYYY HH:MM)" line) anywhere RMLS data is shown.
- Refresh automatically at least every 12 hours.
- Do not display expired, withdrawn or canceled listings.
- Print RMLS's own status names (Bumpable Buyer, Short Sale Pending, Pending, Pending Lease Option, Sold) on search and detail views when more than one status is shown.
- For range-priced listings show the full range, or List Price if only one price; never $0.
- Hide the address when "IDX Address Display Y/N" is no; hide photos flagged Media.PrivateYn; hide confidential fields.
- Keep other-source data clearly separated with its source identified in immediate proximity; do not modify listing data.
- Provide a per-listing switch to disable AVM and third-party comments, and a way to tell RMLS when it is used.

## Source depth and gaps

Source depth: rule text read (compliance checklist only).

- Internet Policy #1901 and fields document #1980 were not read.
- The current fee exhibit was not found; fee figures come from an undated FAQ and a vendor page seen as search snippets.
- Sold-data depth, maximum results and VOW registration terms are unconfirmed.
- Member count, MLS system and platform name were not found.

## Sources

- [RMLS IDX Compliance Checklist v.2025-06](https://www.rmlsweb.com/v2/public2/loadfile.asp?id=16322)
- [RMLS FAQ](https://www.rmlsweb.com/v2/public2/loadfile.asp?id=714) (undated; search snippet, page not opened)
- [Showcase IDX RMLS page](https://showcaseidx.com/mls-coverage/regional-multiple-listing-services-rmls/) (search snippet, page not opened)
- [Squarespace-hosted datafeeds page](https://eagle-mandarin-gd7w.squarespace.com/datafeeds) (uncertain ownership; search snippet, not verified)
- [PRWeb 2018: MLS Aligned](https://www.prweb.com/releases/mls_aligned_five_leading_mlss_launch_a_single_platform_to_solve_data_problems_in_the_real_estate_industry/prweb15770806.htm) (snippet; cited in the data-access notes)
