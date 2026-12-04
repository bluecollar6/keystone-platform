# Florida Gulf Coast MLS (FGCMLS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

FGCMLS is the launch market. It is operated with the Royal Palm Coast REALTOR Association (Fort Myers and Cape Coral).

## Basics

- States/coverage: Florida. Fort Myers and Cape Coral (Royal Palm Coast REALTOR Association, rpcra.org).
- Members: "9,500 subscribers" (FGC MLS press release, 17 July 2025).
- MLS system: Matrix (Cotality). In July 2025 FGCMLS launched its own "cloned" Matrix system and database, built with Cotality, with "a fully bilateral data share".
- Feed platform: Trestle. "Trestle is the online application that Technology Providers must use to obtain the RETS or WEB API data for our market." Both feed types use the RESO Data Dictionary.
- Rules document and date: "Florida Gulf Coast Multiple Listing Service, Inc. Rules and Regulations". Two versions were read. The currently effective version is marked "Updated: 9/25" (approved October 2025). A redlined version is marked "Updated: 10/26, Certified by NAR: 02/25", and the rules page states "Updated Rules and Regulations going into effect January 1, 2027". Sections 18 (IDX) and 19 (VOW) are textually identical in both; the researcher's diff showed only whitespace differences.
- Relationship to neighbours: the July 2025 launch "stems from a strategic initiative to elevate and expand the longstanding data share among Bonita Springs-Estero REALTORS (BER), the Naples Area Board of REALTORS (NABOR), and FGC MLS"; the "existing data share [was] established in 2011". NABOR describes its MLS tool as giving access to "listings from three Southwest Florida MLS providers: Naples MLS, Bonita-Estero MLS, and Greater Fort Myers and the Beach MLS." See [NABOR](nabor-swfla-mls.md) and [Bonita Springs-Estero](bonita-springs-estero.md).
- New status: a "Coming Soon" listing status launches in FGCMLS on 3 December 2026.
- State rules: [Florida](../../states/florida.md); [state table](../../states/state-requirements.md).

## Vendor licensing and fees

- Who applies: "IDX and VOW data is available to any FGCMLS Realtor member... It is the third-party company that needs to request an FGCMLS data feed that starts the application process. The application process involves getting signatures from the office broker, FGCMLS staff, and the technology provider."
- Agreement: a "Data Access Agreement (Trestle)" between FGCMLS and the "Technology Provider", plus a separate "Broker Authorization Form" per authorised broker. The vendor chooses to serve "Only Authorized Broker(s)" or "All Participants". These terms come from an executed copy signed in 2025, hosted by a third party (CloseHack) and marked "Confidential".
- Agreement terms from that copy: fees are "paid via Trestle rather than directly to FGCMLS"; a one-time setup fee "if applicable" is non-refundable; FGCMLS may raise fees on 30 days' notice and increases of 3% or less per year are automatically accepted; the term is 12 months and auto-renews; FGCMLS may engage a third party to audit; the policies (Rules and Regulations) prevail over the agreement; no resale or redistribution.
- Published fees: none. "Setup fees and costs for an FGCMLS Data License vary depending on the type of data being requested"; contact mlstrestle@rpcra.org.
- Fee seen in the executed copy: Exhibit A shows Pricing Plan "IDX Plus", plan "FGC Data Plan/Technology Provider", recurring data feed fee "2000.00", product type "IDX Websites". The billing frequency was not legible in the extract.
- Vendor pass-through: Showcase IDX says Royal Palm Coast "charges a fee to access the IDX data feed. Your share of the fee is $5 per month."
- Trestle's own per-connection fee is separate. See [data access routes](../../national/data-access-routes.md).
- Free alternative: Matrix IDX framing links for agents.
- Compliance: "Participants must notify the MLS of their intention to display IDX information and must give the MLS direct access for purposes of monitoring/ensuring compliance" (18.2.1).
- Approval timeline: Not found. Pre-launch site review: Not found.

## Attribution

- 18.2.12 (amended 11/21): "All listings displayed pursuant to IDX shall identify the listing firm, and the email or phone number provided by the listing participant in a reasonably prominent location and in a readily visible color and typeface not smaller than the median used in the display of listing data."
- 18.3.4: "All listings displayed according to IDX shall identify the listing agent."
- 18.2.7: the site must "clearly identify the name of the brokerage firm under which they operate in a readily visible color and typeface."
- No separate thumbnail rule or 200-character exemption text appears in the FGCMLS Section 18 extract (unlike BeachesMLS, HAR and Memphis).

## Disclaimer, copyright and logo

18.3.8 prescribes the content of the notice, not a fixed sentence. Sites:

> shall indicate... that IDX information is provided exclusively for consumers' personal, non-commercial use, that it may not be used for any purpose other than to identify prospective properties consumers may be interested in purchasing, and that data is deemed reliable but is not guaranteed accurate by the MLS. The MLS may, at its discretion, require the use of other disclaimers

- Notes inference: because the rules prescribe the content but not exact words, the platform can use one sentence built from 18.3.8.
- Example of practice, not a rule (from a search snippet of a live FGCMLS IDX site): the site credits "Florida Gulf Coast Multiple Listing Service, Inc." and states "Information deemed reliable but not guaranteed by the MLS to be accurate".
- Mandatory logo or icon: Not found in Section 18.
- Last-updated timestamp: Not found.
- Copyright notice wording: Not found.
- The data licensing page has an item "Listing Display Requirements — FGCMLS Data Display guidelines for IDX and VOW" whose linked document could not be retrieved. It may contain logo, timestamp and thumbnail rules.

## Refresh

- IDX: "not less frequently than every twelve (12) hours" (18.2.5).
- VOW: "at least once every three (3) days" (19.9).
- IDX Broker lists the FGC feed as delivered via Trestle with hourly updates (per search summary of the vendor page).

## Limits and prohibited fields

- Results per search (18.3.9, as printed, with apparent typos): results "in no instance shall be limited to fewer than one hundred (500) listings or five percent (50%) of the listings available for IDX display, whichever is fewer." No maximum is stated.
- Fields (18.3.1, 18.3.1.1, 18.3.13): only MLS-designated fields; no confidential fields ("showing instructions, property security information, etc."); no listing agreement type; no seller or occupant names, phones or emails.
- Seller opt-outs of internet display or address display must be respected (18.2.3).
- Days on market and price history: not specifically addressed in Section 18 (Not found).

## Sold and pending display

- 18.3.12: "Display of expired, withdrawn, terminated, and sold listings* is prohibited. *Note: If 'sold' information is publicly accessible, display of 'sold' listings may not be prohibited."
- Notes inference: Florida sale prices are publicly recorded, so under the note FGCMLS cannot prohibit sold display. Whether sold records are actually in the IDX feed depends on the Trestle data plan (the agreement refers to plan types such as "IDX Plus").
- Years of sold data: Not found.
- Pending display on IDX: Not found. On VOWs, pending listings cannot be prohibited (19.15).
- Whether Coming Soon listings (new on 3 December 2026) flow to IDX: Not found.

## Registration and VOW

- IDX: no registration requirement.
- VOW (Section 19): the operator must first establish a broker-consumer relationship, collect a name and verified email, issue a unique username and password, expire passwords (not shorter than 90 days), present click-through Terms of Use with five prescribed acknowledgements, and keep registrant records 180 days after password expiry.
- A VOW may not show expired or withdrawn listings, listing agreement type, seller or occupant contact details, or cooperating-broker-only remarks (19.15).
- A VOW listing must identify "the listing firm and the listing broker or agent" (19.18).
- VOW limit: "not more than five hundred current listings and not more than 50% sold listings in response to any inquiry" (19.19).
- A privacy policy is required (19.11). The VOW must guard against scraping (19.5).

## Co-mingling, AI, photos and lead forms

- Co-mingling: allowed where the participant "holds participatory rights in those MLSs" (18.2.10).
- Indexing: the rules do "not require participants to prevent indexing of IDX listings by recognized search engines" (18.2.2).
- AVM and third-party comments: must be disabled for a listing at the seller's request (18.2.8).
- Augmenting with other data: allowed if "clearly separated" and the source identified. Other brokers' listing data may not be modified (18.2.11).
- Security: security measures and an audit trail of consumer activity are required (18.3.14, 18.3.15).
- Photos: MLS photo rules prohibit people in photos and require disclosure of virtual staging in public remarks. "Unauthorized copying of photos is a violation subject to fine". No IDX watermark requirement was found.
- Framing: free Matrix framing links are offered.
- AI and derived works: Not found in Section 18 or the Trestle agreement beyond "shall not resell, redistribute, or make any other commercial or personal use of the Listing Data".
- Lead forms: Not found as a separate rule. See the advertising ban under Unusual rules.

## Unusual rules

- 18.3.16: "Advertising (including co-branding) on pages displaying IDX-provided listings is prohibited." The fine schedule lists "Branding In Photos or Remarks (Also Section 18.3.16) $100.00".
- Notes inference: 18.3.16 as written has no "deceptive or misleading" qualifier and is stricter than most MLSs. The safe configuration is no third-party ads and no platform co-branding on search-result and listing-detail pages. Platform "powered by" marks should be confirmed with FGCMLS compliance.
- The listing agent must be identified (18.3.4). The neighbouring NABOR rules prohibit displaying Listing Agent ID, so the two differ.
- Notes inference: the rpcra.org site links a single sign-on at swflmls.clareityiam.net, suggesting a shared "SWFL MLS" identity layer across the Southwest Florida associations.
- Naming conflict in the access-routes notes: sources describe two separate Southwest Florida systems and disagree on how they relate. "SWFLAMLS" (Naples/NABOR, Bonita Springs-Estero/CCOR, Matrix) is described as licensed through Bridge API. One source calls the combined Fort Myers/Cape Coral feed "Southwest Florida MLS (formerly SunshineMLS)" on Matrix RETS. Which body licenses which feed must be confirmed with the MLS.

## Site configuration checklist

- Refresh FGCMLS listings at least every 12 hours (VOW: at least every 3 days).
- On every listing show the listing firm and the listing participant's email or phone, in type no smaller than the median listing-data type, in a reasonably prominent place.
- Show the listing agent's name on every listing.
- Show the site's own brokerage firm name in a readily visible colour and typeface.
- Show a notice covering the three points of 18.3.8 (personal non-commercial use; only to identify prospective properties; deemed reliable but not guaranteed accurate by the MLS). No fixed wording is prescribed.
- Do not place advertising or co-branding on pages that display IDX listings. Confirm with FGCMLS compliance before showing any platform "powered by" mark on those pages.
- Display only MLS-designated fields. Suppress confidential fields, listing agreement type, and seller or occupant names, phones and emails.
- Honour seller opt-outs of internet display and of address display.
- Do not display expired, withdrawn or terminated listings. Treat sold display as permitted only after confirming sold records are in the licensed Trestle data plan.
- Provide a per-listing switch to disable AVMs and third-party comments at the seller's request.
- Keep any non-MLS data clearly separated and source-identified; do not modify other brokers' listing data.
- Keep an audit trail of consumer activity and apply security measures.
- Do not cap results below 500 listings or 50% of available listings.
- If a VOW is offered: registration with verified email, unique credentials, expiring passwords, the prescribed Terms of Use, a privacy policy, anti-scraping measures, and registrant records kept 180 days after password expiry.
- Apply the Florida brokerage-name rule (see [Florida](../../states/florida.md)).
- If NABOR or Bonita-Estero listings arrive in the FGCMLS feed, confirm with FGCMLS which MLS's display rules apply per listing before going live.

## Source depth and gaps

Source depth: rule text read.

- The FGCMLS "Data Display guidelines for IDX and VOW" document (linked from an accordion on the data licensing page) was not retrievable. It may contain logo, timestamp and thumbnail rules.
- The official fee schedule (setup, per-plan, per-client) is not public. The $2,000 figure comes from one executed agreement on a third-party server and its billing frequency is unknown.
- Approval timeline, and whether a live-site review precedes activation: Not found.
- Whether Coming Soon listings flow to IDX: Not found.
- Whether the Trestle feed includes NABOR and Bonita-Estero listings, or only FGCMLS-originated listings, was not confirmed. Notes inference: if they do arrive, the platform would have to apply the originating MLS's display rules per listing.
- Which body licenses which Southwest Florida feed (Trestle for FGCMLS according to FGCMLS; Bridge for SWFLAMLS according to vendor pages) is unconfirmed.
- Years of sold data, pending display on IDX, days on market and price history are not addressed in Section 18.
- AI and derived-works terms were not found.
- Rule 18.3.9 is printed with apparent typos ("one hundred (500)" and "five percent (50%)").

## Sources

- [FGC MLS press release, 17 July 2025](https://rpcra.org/content/docs/FGC-MLS-Announces-Launch-of-Enhanced-Matrix-System-Press-Release.pdf)
- [FGCMLS Data Licensing](https://rpcra.org/mls/mls-information/data-licensing.html)
- [FGCMLS Rules and Regulations, redlined October 2026](https://rpcra.org/content/docs/Official-FGCMLS-Rules-and-Regulations-Redlined-October-2026web2.pdf)
- [FGCMLS Rules and Regulations, approved October 2025](https://rpcra.org/content/docs/FGCMLS-Rules-and-Regulations-Approved-October-2025.pdf)
- [FGCMLS rules page](https://rpcra.org/mls/mls-information/mls-rules-and-regulations.html)
- [Executed Data Access Agreement (Trestle), signed 2025, hosted by a third party (CloseHack), marked "Confidential"](https://closehack-backblaze.s3.us-west-004.backblazeb2.com/resources/20250324020459.pdf)
- [Showcase IDX: Greater Fort Myers and the Beaches](https://showcaseidx.com/mls-coverage/realtor-association-of-greater-fort-myers-and-the-beaches-ftmyers/) and [Showcase IDX: Royal Palm Coast](https://showcaseidx.com/mls-coverage/royal-palm-coast-realtor-association-ftmyers) (snippet)
- [IDX Broker: Southwest Florida Gulf Coast MLS](https://www.idxbroker.com/mls/southwest-florida-gulf-coast-mls-swflgc) (search summary)
- [Example live IDX site](https://movewithmomentum.com/listings/idx-fgc/1966-imperial-golf-course-blvd-naples) (search snippet; practice, not a rule)
- [NABOR member benefits](https://www.nabor.com/membership/benefits-of-membership/)
- [DMR Media: Southwest Florida MLS](https://www.dmrmedia.org/mls-integrations/southwest-florida-mls) and [MLS Import: Bonita Springs-Estero](https://mlsimport.com/bonita-springs-estero-realtors/) (the conflicting naming sources)
- [Fla. Admin. Code R. 61J2-10.025](https://www.law.cornell.edu/regulations/florida/Fla-Admin-Code-Ann-R-61J2-10-025)
