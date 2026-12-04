# MLS Property Information Network (MLS PIN)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States/coverage: The notes label MLS PIN only as "New England". Individual states are not found in the notes.
- Members: Approx. 40,435 agents (a third-party vendor's approximation from Showcase IDX, not an MLS-published figure).
- MLS system: Own system (Pinergy).
- Feed platform: Direct. Data access is "RESO Web API Server Core 2.0.0 Certified" with Data Dictionary 1.7.
- Rules document and date: The Rules & Regulations page links a PDF labelled "RULES AND REGS Thru 3-25-26" and a "Summary of Rule Changes as of 3-25-26". The document actually read is the "Website Compliance Guidelines for Data Vendors" (an informal summary, file dated 2026-06-25). MLS PIN's display rules are its own Section 10.3 and Attachment C (mandatory and prohibited field lists).
- State rules: See [state requirements](../../states/state-requirements.md). Massachusetts regulator advertising rules were not researched.

## Vendor licensing and fees

- Vendor: "A monthly access fee of $525, regardless of the number of MLS PIN Subscribers" (MLS PIN Data Services page). A second notes file gives the same figures from a third-party roundup (vendor $525/month, broker $100/month).
- Brokerage direct feed: "A monthly access fee of $100".
- Two free options: "IDX Links" and "Manual IDX Download".
- Vendors submit a "Vendor Data Access Agreement and Application"; brokerages submit a "Broker Data Access Agreement and Application signed by the Broker of record".
- Applicants are told to "Ensure that your website will meet MLS PIN standards for data access."
- Contact: dataservices@mlspin.com.
- Estimate in the notes (arithmetic on the sourced fee): about $6,300 a year, or 11 Solo customers to break even at $49/month ignoring all other costs.
- Timeline: Not found.

## Attribution

- Mandatory IDX fields per listing: "Property Type, Status, Active Status Flag, Listing Number, Street #, Street Name, Unit #, Town, State, List Price, Listing Office, Listing Agent".
- The site itself must prominently show "The name of the broker's firm; The office address of the broker's firm; The broker's telephone number; A list of cities and towns that constitute the market area that the broker serves", plus the broker's privacy policy.
- Font-size rule: Not found.

## Disclaimer, copyright and logo

Each screen with listing data must carry this or a substantially similar notice:

> The property listing data and information, or the Images, set forth herein were provided to MLS Property Information Network, Inc. from third party sources, including sellers, lessors, landlords and public records, and were compiled by MLS Property Information Network, Inc. The property listing data and information, and the Images, are for the personal, non commercial use of consumers having a good faith interest in purchasing, leasing or renting listed properties of the type displayed to them and may not be used for any purpose other than to identify prospective properties which such consumers may have a good faith interest in purchasing, leasing or renting. MLS Property Information Network, Inc. and its subscribers disclaim any and all representations and warranties as to the accuracy of the property listing data and information, or as to the accuracy of any of the Images, set forth herein.

Logo: MLS PIN forbids use of its logo.

> The broker may not use MLS PIN's logos or service marks in any of its advertising.

## Refresh

"All listing data on an IDX site must be updated at least once every 3 days."

## Limits and prohibited fields

- Prohibited IDX fields: "Entry Only; Expiration Date; Firm Remarks; List Date Received; Public Record; Showing: Sub-Agent; Showing: Buyer Agent; Showing: Facilitator; Showing (RN); Special Showing Instructions; Type of Listing Agreement".
- "An IDX display may not modify any of the listing data".
- Opt-outs: exclude listings where `IDXParticipationYN` is False.
- A site "may only display a given 'active' listing if that broker is ready, willing, and able to show that listed property", so the vendor "must provide the broker with a means by which it may restrict the display".
- Only branch offices with active subscribers may display.
- Result cap: Not found.

## Sold and pending display

- "Only 'active', 'sold' and 'under agreement' listings (that is, those listings for which the status code is NEW, ACT, PCG, BOM, EXT, RAC, CTG, UAG or SLD) may be displayed on IDX sites."
- Sold-data years: Not found.

## Registration and VOW

- No registration requirement for ordinary IDX display was found.
- VOW: "Only 'active', 'sold', and 'under agreement' (UAG) listings may be displayed on VOW sites".
- A VOW "must restrict displays of listing data to only bona fide prospective purchasers or lessees ... and only for a 'reasonable' number of listed properties".

## Co-mingling, AI, photos and lead forms

- Modification: "An IDX display may not modify any of the listing data".
- Photos and media: floor-plan and virtual-tour products must be "IDX compliant (no agent or office branding or signs)" (MLS PIN Data Services page).
- Watermarking on IDX display: Not found. MLS PIN has photo-submission rules that were not examined for watermark terms.
- Co-mingling, framing, AI and lead-form rules beyond "may not modify": Not found.

## Unusual rules

- MLS PIN's rules do not track the 12-hour, source-logo pattern of the other MLSs: 3-day refresh, a no-logo rule, a "ready, willing, and able to show" condition and a market-area list requirement.
- Public display outside the IDX guidelines is forbidden unless "The broker has obtained the listing broker's prior written consent to 'advertise' its listing" or the broker was the cooperating broker on a closed deal.
- Listing agent and listing office are mandatory fields on every listing.

## Site configuration checklist

- Show the twelve mandatory fields on each listing, including Listing Office and Listing Agent.
- Show the broker's firm name, office address, telephone number, list of cities and towns served, and privacy policy prominently on the site.
- Render the MLS PIN notice (or substantially similar) on every screen with listing data.
- Do not use any MLS PIN logo or service mark.
- Refresh at least every 3 days (a 12-hour platform refresh satisfies this).
- Display only status codes NEW, ACT, PCG, BOM, EXT, RAC, CTG, UAG and SLD.
- Suppress the prohibited fields listed above, and exclude listings where `IDXParticipationYN` is False.
- Give each broker a control to restrict which active listings are displayed ("ready, willing, and able to show").
- Limit display to branch offices with active subscribers.
- Do not modify listing data; keep floor plans and virtual tours free of agent or office branding.
- Tolerate Data Dictionary 1.7 payloads from this feed.

## Source depth and gaps

Source depth: rule text read. The text read is MLS PIN's informal vendor compliance summary (file dated 2026-06-25), not Section 10.3 and Attachment C of the rules themselves.

- The full rules PDF ("RULES AND REGS Thru 3-25-26") was not read.
- Attribution font-size rule, result cap, sold-data years, approval timeline: not found.
- Co-mingling, framing, AI and lead-form rules: not found.
- Watermark terms in photo-submission rules: not examined.
- States covered and official member count: not found.

## Sources

- [MLS PIN Data Services page](https://mlspin.com/resources/data-services)
- [MLS PIN Website Compliance Guidelines for Data Vendors (informal summary, file dated 2026-06-25)](https://irp.cdn-website.com/501682b6/files/uploaded/Vendor+Third-Party+Informal+Summary+-+2026-06-25.pdf)
- [MLS PIN Rules & Regulations page](https://mlspin.com/resources/rules-regulations) (linked PDF not read)
- [Showcase IDX: MLS PIN](https://showcaseidx.com/mls-coverage/mls-property-information-network-mlspin/) (third-party vendor)
- [Peregrine IT](https://peregrine-it.com/blog/mls-idx-integration-cost) (third-party fee roundup, 29 Sept 2026)
