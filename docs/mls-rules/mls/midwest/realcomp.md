# Realcomp II Ltd. (Realcomp)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States/coverage: Michigan (the notes label it "Realcomp (Michigan)"). Metro coverage: Not found.
- Members: approximately 30,568 agents. This is a third-party vendor's approximation (Showcase IDX coverage page), not an MLS-published figure.
- MLS system: Not found.
- Feed platform: direct. Raw data goes to IDX consultants "via API through a data access account created by Realcomp" (search-result summary of the Realcomp IDX page; not opened). Realcomp is not on the MLS Grid participant list.
- Rules document and date: Realcomp IDX Rules and Regulations (stand-alone file created October 2024), which is the document quoted throughout this sheet. The full Realcomp Rules and Regulations are "Revised: July 21, 2026". The notes flag that the stand-alone IDX file is older than the full rulebook, so section numbers and wording may have changed.
- Data sharing: Realcomp lists MichRIC among its data-sharing partners (snippet).
- State rules: see the Michigan row of the [state table](../../states/state-requirements.md).

## Vendor licensing and fees

- Agreement: a three-party IDX Data Access Agreement between the subscriber, the IDX consultant and Realcomp, revised 06/06/2024.
- Fee stated in the agreement: "I understand that I will be charged $15.00 per month for Access to the IDX Data". This is charged to the subscriber.
- Vendor fee schedule: Not found. The data-access notes list Realcomp among the MLSs with no published vendor fee schedule found.
- "Any Participant/agent using a third-party to develop/design its display will have a written agreement with Realcomp and that third-party" (18.9).
- Sanctions: written warning, then $2,500, then $5,000, then termination; five business days to cure (cited in the notes as 18.8).
- Approval timeline and live-site review: Not found.

## Attribution

- Detail pages: listing firm plus the email or phone number provided by the listing participant, at a typeface not smaller than the median used for listing data (18.2.12).
- Summary displays: "A summary display must include the required text data about the property and the logo of the Listing Broker or the Realcomp approved logo"; if no detail link exists, "the Listing Office Name and Originating MLS must be displayed in the summary display" (18.3.3).
- No host branding on summaries: "A summary display of another Participant's listing may not include any contact information or branding of the IDX Participant who owns the IDX display" (18.3.11).
- No host branding in the listing body: on detail pages no host contact information or branding may appear "within the body of the listing data", the body being "the rectangular space whose borders are delimited by the utmost extent in each direction of the listing text and photo data" (18.3.12).
- Detail displays must include the listing office name, the Realcomp logo and the copyright notice "immediately following the property information" (18.3.4).
- Site owner: "All IDX displays must include the Participant's office name as licensed, as required by Michigan State Law".

## Disclaimer, copyright and logo

Detail pages (18.3.4):

> IDX provided courtesy of Realcomp II Ltd. via {{site owner}} and {{listing's originating MLS}}, ©2022 Realcomp II Ltd. Shareholders

Every result that shows another broker's listing (18.3.13):

> The accuracy of all information, regardless of source, is not guaranteed or warranted. All information should be independently verified.

Posted notice (cited in the notes as 18.3.14):

> Any use of search facilities of data on the site, other than by a consumer looking to purchase real estate, is prohibited.

Other requirements:

- "The term 'IDX' must appear on the first page where any listing data is displayed", and summaries "shall bear the Realcomp approved icon" (18.3.5-18.3.6).
- The standard three-point notice in the operator's own words: personal non-commercial use, only to identify prospective properties, reliable but not guaranteed (18.3.7).
- Last-updated timestamp: Not found.

## Refresh

"at least once every 12 hours" (18.2.5).

## Limits and prohibited fields

- A query may not be limited to fewer than 500 listings or 50% (18.3.8). Notes inference: this kind of rule restricts the MLS, not the site, so a 500-per-query default is safe.
- Virtual tours must be unbranded (18.3.10).
- Prohibited field list: Not found in the notes.

## Sold and pending display

- The feed includes "sold listing data starting from January 1, 2012" and non-confidential pending data.
- "Display of expired and withdrawn listings is prohibited" (18.3.9).
- "When including pending or sold data in IDX, only the primary photo may be shown on pending or sold listings" (18.10).
- "If 'sold' information is not publicly accessible, display of sales price may be prohibited".

## Registration and VOW

- IDX operators must "Maintain an audit trail of consumer activity on their website and make that information available to the MLS" on suspected breach (cited in the notes as 18.3.14).
- No registration requirement for IDX display was found.
- VOW rules: Not found.

## Co-mingling, AI, photos and lead forms

- Co-mingling: the standard clause allows a single search across multiple IDX feeds where the participant "holds participatory rights in those MLSs" (18.2.10).
- Data-share listings: data-share partner listings in the Realcomp feed "comply with all rules from the listing's originating MLS" (cited in the notes as 18.8).
- Framing: a participant who opts out of IDX "may not download, frame or display" others' data.
- Indexing: the use restriction "does not require ... to prevent indexing of IDX listings by recognized search engines".
- AVM and third-party comments: must be switched off for a listing at the seller's request (18.2.8).
- Vendor branding: limited to a footer "Powered by (Vendor Name)" (18.5).
- Lead forms: no host contact information or branding inside the listing body (18.3.12) or on summaries of other participants' listings (18.3.11). Notes inference: lead forms should sit outside the listing body, name the host brokerage plainly, and never label the host agent as the listing agent.
- Photos: primary photo only on pending and sold listings (18.10). Watermarking: Not found.
- AI: Not found.

## Unusual rules

- A logo or icon is required on every summary, and the word "IDX" must appear on the first page with listing data.
- The listing "body" is defined geometrically, and host branding is barred inside it.
- Pending listings, not only sold listings, are limited to the primary photo.
- The detail-page credit names both the site owner and the listing's originating MLS.

## Site configuration checklist

- Refresh at least every 12 hours.
- On each detail page show the listing firm name and the listing participant's email or phone at median type size or larger.
- Immediately after the property information on each detail page, show the listing office name, the Realcomp logo and the "IDX provided courtesy of Realcomp II Ltd. via {{site owner}} and {{listing's originating MLS}}, ©2022 Realcomp II Ltd. Shareholders" line, filling in both tokens.
- On each summary card show the listing broker's logo or the Realcomp approved logo and icon; where a card has no detail link, also show the Listing Office Name and Originating MLS.
- Keep the host agent's contact details and branding off summary cards of other participants' listings and outside the listing body on detail pages; place lead forms outside that rectangle.
- Print "The accuracy of all information, regardless of source, is not guaranteed or warranted. All information should be independently verified." with every other-broker result.
- Post the notice "Any use of search facilities of data on the site, other than by a consumer looking to purchase real estate, is prohibited."
- Show the term "IDX" on the first page where listing data appears, plus the three-point consumer-use notice.
- Show the participant's office name as licensed on every display.
- Hide expired and withdrawn listings.
- Show only the primary photo on pending and sold listings.
- Strip branding from virtual tours.
- Support a per-listing switch that turns off AVMs and third-party comments.
- Keep an audit trail of consumer activity.
- Limit platform branding to a footer "Powered by (Vendor Name)".
- For data-share partner listings in the feed, apply the originating MLS's rules.

## Source depth and gaps

Source depth: rule text read. The stand-alone Realcomp IDX Rules and Regulations file and the IDX Data Access Agreement were read.

Gaps:

- Version caveat: the stand-alone IDX rules file dates from October 2024 although the full rulebook was revised July 21, 2026. The full rulebook was cited but the notes do not quote it.
- The notes cite 18.3.14 for both the posted anti-scraping notice and the audit-trail duty, and 18.8 for both the sanctions and the data-share rule. One of each pair is probably a different sub-section; check the document.
- The disclaimer carries a fixed "©2022" year in the text read; whether the year should be updated was not addressed.
- Vendor fee schedule, approval timeline and live-site review were not found.
- VOW rules, the prohibited-field list, AI terms and watermark rules were not found.
- MLS system vendor was not found; the feed description comes from a search-result summary.
- The member count is a vendor approximation.

## Sources

- [Realcomp IDX Rules and Regulations (file created Oct 2024)](https://www.realcomp.com/Portals/0/Products_Services/idxrules.pdf)
- [Realcomp Rules and Regulations](https://realcomp.moveinmichigan.com/Portals/0/Support/RulesRegulations.pdf) ("Revised: July 21, 2026")
- [Realcomp IDX Agreement](http://www.realcomp.com/Portals/0/Products_Services/IDX%20Agreement%20-%2020240606%20(form).pdf) (revised 06/06/2024)
- [Realcomp IDX page](http://realcomp.moveinmichigan.com/Products-Services/Services-Products/Internet-Data-Exchange-IDX-for-Realcomp-Customers) (search-result summary; not opened)
- [Realcomp data sharing](https://realcomp.com/Products-Services/Services-Products/DataSharing) (snippet)
- [Showcase IDX Realcomp coverage page](https://showcaseidx.com/mls-coverage/realcomp-limited-ii-realcomp/) (third-party vendor; agent count only)
- [MLS Grid home page, participating MLS list](https://www.mlsgrid.com/) (Realcomp is not on it)
