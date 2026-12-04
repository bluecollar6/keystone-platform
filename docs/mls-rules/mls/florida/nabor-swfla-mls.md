# Naples Area Board of REALTORS MLS (NABOR) / SWFLA MLS

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

NABOR's MLS entity is M.L.S. of Naples, Inc. Its IDX programme is called "Broker Reciprocity" (BR). The notes found these to be the most prescriptive display rules in the region. Bonita Springs-Estero and Marco Island have their own files: [Bonita Springs-Estero](bonita-springs-estero.md), [Marco Island](marco-island.md).

## Basics

- States/coverage: Florida. Naples area.
- Members: NABOR states it has "over 7000 members". A vendor page says about 4,000 (older).
- MLS system: Matrix.
- Feed platform: Not found on NABOR's site. Vendor pages describe the "SWFLAMLS" Naples feed (boards: Bonita, NABOR, Cape Coral) as delivered by Bridge API as a Web API feed. One source says SWFLAMLS Matrix data is licensed "exclusively via BridgeAPI" through CCOR. This is unconfirmed by NABOR.
- Rules document and date: "MLS Rules... Rev 2-11-2026", effective 11 February 2026. Article 20 is the "Broker Reciprocity Program" and Article 21 is "Virtual Office Websites". NABOR also still posts "Naples IDX Broker Reciprocity Rules Effective July 1, 2018".
- Data share: a firm may aggregate NABOR BR listings "with those of the other MLS(s) in the Southwest Florida MLS or in any MLS with which NABOR's MLS data shares". The data share among Bonita Springs-Estero REALTORS, NABOR and FGC MLS dates from 2011. See [FGCMLS](fgcmls.md).
- Legal status of "SWFLA MLS" (brand or entity): not established from a primary source.
- State rules: [Florida](../../states/florida.md); [state table](../../states/state-requirements.md).

## Vendor licensing and fees

- Third parties developing the display must "sign the standard contract. Failure to do so will result in the immediate termination of the data feed."
- Domain names must be registered with the MLS "within 5 Business Days following the initial display".
- Feed requests "must be acted on by the MLS within five (5) business days".
- Violations: the agent or broker has 15 business days to correct before sanction.
- Fees (vendor-reported by Showcase IDX, not an official schedule): "first-year annual fee $250.00", "new agreement setup fee $250.00", invoiced $500 in September for an October-September term; agent pass-through $15/month.
- Fees as passed through by IDX Broker for the Southwest Florida Naples feed: $250 MLS setup fee and $21/month data management fee.
- Current licence agreement text and official fee schedule: Not found.

## Attribution

- Search results (Sec. 20.3): each thumbnail of another participant's listing "shall bear the BR House Icon immediately adjacent to the property information".
- Thumbnail definition: "no more than two horizontal lines of text and/or an image... no more than 150 pixels high". Anything larger is a detailed display.
- Thumbnails "may not include any contact information or branding" of the site owner or its agents.
- Detail page footer order: "At the bottom of the 'page' IMMEDIATELY following the property information... AND WITH NO INTERVENING DATA, IMAGES, ETC., shall appear in the following order": (1) brokerage firm name, (2) the BR Program Icon, (3) the MLS copyright notice.
- Size: "The licensed name of the listing brokerage firm and MLS copyright notice shall be at least as large as the largest type size used to display the listing data".
- No site-owner contact information or branding within the "body" of another participant's listing.
- Required-to-display fields include "Listing Broker" and "Public Facing Email Address or Phone Number for Listing Participant".
- "Listing Agent ID" and "Co-List Agent ID" are in the cannot-display chart.
- Broker and agent displays "must disclose firm's name and state of licensure".

## Disclaimer, copyright and logo

Search-results disclosure (exact). It must appear on the first page where BR data is shown. The Florida REALTORS IDX disclosure may be used instead.

> The data relating to real estate for sale displayed on this Website comes in part from the Broker Reciprocity Program (BR Program) of M.L.S. of Naples, Inc., under License No. [Insert LICENSEE's License Number]. Properties listed with brokerage firms other than [insert name of Participant's firm] are marked with the 'BR House' logo. Detailed information about such properties includes the name of the brokerage firm with which the seller has listed the property. The properties displayed may not be all the properties listed with brokerage firms participating in the M.L.S. of Naples, Inc. BR Program, or contained in the database compilation of the M.L.S. of Naples, Inc.

Copyright notice (exact):

> The source of this real property information is the copyrighted and proprietary database compilation of the Southwest Florida MLS organizations Copyright [current year] Southwest Florida MLS organizations. All rights reserved. The accuracy of this information is not warranted or guaranteed. This information should be independently verified if any person intends to engage in a transaction in reliance upon it.

Detail-page disclaimer (exact):

> The accuracy of this information is not warranted or guaranteed. This information should be independently verified if any person intends to engage in a transaction in reliance upon it.

Availability disclosure on the search results page (exact):

> Some properties that appear for sale on this limited electronic display may no longer be available. For the most current information, contact [your firm name, phone number, and e-mail address].

Icons and sizes:

> The MLS approved BR Program Icon shall be at least 95 pixels by 35 pixels. The BR House Icon shall be at least 35 pixels by 35 pixels.

- Disclosures must be on the same page as the data and "at least as large as the largest type size used for the property data".
- Last-updated timestamp: Not found.

## Refresh

"at least every 12 hours".

## Limits and prohibited fields

- BR Database: "all Active (A) and Closed Sale (CS) listings, including Open Houses".
- Required fields: Listing Price, Listing Broker, listing participant email/phone, Closed Sale Date, Date Rented, Selling Price, Status (Active, Pending, Pending with Contingency, Rented), Potential Short Sale Y/N, MLS Number.
- Cannot display (chart): Appointment Required/Phone, AVM "if seller so instructs", Blogging (same), Bonus Amount, Compensation (all compensation fields), Confidential Comments, Driving Directions, Expiration Date, Internet Sites, Limited Services Y/N, Listing Agent ID, Listing Date, Listing Type, Owner Name, Pending Date, Price/Sq. Ft., Security, Selling Agent ID, Showing Instructions, Sold Financing Type, Statuses Expired/Terminated/Withdrawn, Target Marketing, Tenant Name, Terms, Variable Rate Commission.
- Maximum listings per search: Not found.
- Notes inference: because Listing Date and Pending Date cannot be displayed, a days-on-market figure derived from them should be treated as not displayable for NABOR listings unless NABOR confirms otherwise.

## Sold and pending display

- Closed Sale listings are in the BR Database, and Closed Sale Date and Selling Price are required fields.
- The feed provides "a minimum of three (3) years sold listing data starting from January 1, 2012" (NAR language reproduced in the NABOR rules).
- Pending and Pending with Contingency are permitted status values. Pending Date cannot be displayed.
- Expired, Terminated and Withdrawn statuses cannot be displayed.
- "Sold listings must also be available to participants for valuation purposes, including automated valuations."
- IDX Broker reports sold data for 36 months in the Southwest Florida Naples feed.

## Registration and VOW

- IDX registration requirement: none found.
- VOW rules are in a separate article (Article 21, the NAR VOW policy reproduced). It was not read in detail.

## Co-mingling, AI, photos and lead forms

- Co-mingling: permitted with MLSs where the participant holds rights, and with Southwest Florida MLS members.
- Indexing by search engines need not be prevented.
- Framing of a brokerage or Florida REALTORS display is a recognised display type.
- Vendor branding: third-party builders may show "Powered by ..." at the bottom of pages but must not brand the site so as to suggest they control it.
- AVM: cannot be displayed "if seller so instructs". The same applies to blogging.
- Lead forms: the ban on site-owner "contact information or branding" within the body of another participant's listing and in thumbnails constrains where an enquiry form or agent card can be placed.
- AI: Not found.
- Photos: Not found.

## Unusual rules

- An agent's display "may not use 'Search the MLS,' 'Search all Listings,' 'Search all Properties' or similar wording".
- The BR House Icon and BR Program Icon are mandatory, with pixel minimums.
- The detail-page footer has a fixed order with nothing intervening.
- Price per square foot, Listing Date, Pending Date and driving directions are on the cannot-display chart.
- The search-results disclosure carries the licensee's NABOR licence number.

## Site configuration checklist

- Refresh at least every 12 hours.
- Register each domain with the MLS within 5 business days of first display, and sign NABOR's standard contract as the third-party developer.
- On search results, put the BR House Icon (at least 35 x 35 pixels) immediately adjacent to the property information of each other-broker listing. Keep cards to two lines of text and an image no more than 150 pixels high, or treat them as detail displays.
- Keep site-owner and agent contact details and branding out of thumbnails and out of the body of other brokers' listings. Place enquiry forms and agent cards outside the listing body.
- On detail pages, directly after the property information and with nothing in between, show in this order: listing brokerage firm name, BR Program Icon (at least 95 x 35 pixels), MLS copyright notice. The firm name and copyright notice must be at least as large as the largest listing-data type.
- Show the listing broker and the listing participant's public-facing email or phone.
- Do not show Listing Agent ID or Co-List Agent ID.
- Show the search-results disclosure (with the licence number and firm name filled in) on the first page where BR data appears, or the Florida REALTORS IDX disclosure instead.
- Show the availability disclosure on the search results page with the firm's name, phone and email.
- Show the detail-page disclaimer and the copyright notice with the current year. Disclosures must be at least as large as the largest property-data type and on the same page as the data.
- Disclose the firm's name and state of licensure.
- Suppress every field on the cannot-display chart, including Listing Date, Pending Date, Price/Sq. Ft., driving directions and all compensation fields.
- Do not display days on market derived from Listing Date or Pending Date unless NABOR confirms it is allowed.
- Do not display Expired, Terminated or Withdrawn listings.
- Do not use "Search the MLS", "Search all Listings", "Search all Properties" or similar wording.
- Limit platform branding to a "Powered by ..." line at the bottom of pages.
- Disable AVM and blogging for a listing if the seller so instructs.
- Apply the Florida brokerage-name rule (see [Florida](../../states/florida.md)).

## Source depth and gaps

Source depth: rule text read.

- NABOR's vendor data platform (Trestle, Bridge or direct), current licence agreement text and official fee schedule were not found. Only vendor-reported fees are available.
- Article 21 (VOW) was not read in detail.
- The legal status of "SWFLA MLS" (brand or entity) was not established from a primary source.
- Notes inference: if NABOR and Bonita-Estero listings arrive inside the FGCMLS Trestle feed, the platform would have to apply the originating MLS's display rules per listing. This needs confirmation from FGCMLS.
- Maximum results per search, timestamp, AI and photo rules were not found.
- The member count differs between NABOR ("over 7000") and a vendor page (about 4,000, older).

## Sources

- [NABOR MLS Rules, rev. 2-11-2026](https://www.nabor.com/page-data/files/pages/realtor-tools/mls-resources/mls-rules-02-11-2026.pdf)
- [Naples IDX Broker Reciprocity Rules, effective July 1, 2018](https://www.nabor.com/page-data/files/pages/realtor-tools/mls-resources/naples-idx-broker-reciprocity-rules-effective-July-1-2018.pdf)
- [NABOR MLS Resources](https://www.nabor.com/realtor-tools/mls-resources)
- [NABOR member benefits](https://www.nabor.com/membership/benefits-of-membership/)
- [FGC MLS press release, 17 July 2025](https://rpcra.org/content/docs/FGC-MLS-Announces-Launch-of-Enhanced-Matrix-System-Press-Release.pdf)
- [Showcase IDX: NABOR](https://showcaseidx.com/mls-coverage/naples-area-board-of-realtors-mls-nabor-mls-naples-mls/) and [second Showcase IDX NABOR page](https://showcaseidx.com/mls-coverage/naples-area-board-of-realtors-mls-nabor-mls-naples-mls-2/) (vendor-reported)
- [IDX Broker: Southwest Florida Naples MLS (SWFLN)](https://www.idxbroker.com/mls/southwest-florida-naples-mls-swfln)
- [MLS Import: Bonita Springs-Estero](https://mlsimport.com/bonita-springs-estero-realtors/) (Bridge API claim)
- [Fla. Admin. Code R. 61J2-10.025](https://www.law.cornell.edu/regulations/florida/Fla-Admin-Code-Ann-R-61J2-10-025)
