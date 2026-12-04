# MLS Grid shared rule set

Research notes dated December 2026. The current MLS Grid documents and each member MLS's own rules govern. See [README](../README.md).

MLS Grid is a data distribution platform with one licence agreement and one set of IDX and VOW rules for all of its member MLSs. An MLS file in this folder that says "governed by MLS Grid" lists only its local differences; everything else is on this page.

## Documents and versions

| Document | Version the notes used | Read? | Link |
|---|---|---|---|
| MLS Grid IDX Rules | "Updated September 17, 2026" | Yes (rule text quoted below) | [PDF](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf) |
| MLS Grid VOW Rules | "Updated September 17, 2026" | Partly (registration and refresh lines only; one notes file lists it as not read) | [PDF](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67e36bfc54fcb26c8b_MLS%20Grid%20VOW%20Rules.pdf) |
| MLS Grid Master Data License Agreement | Undated in the notes | Partly (a few clauses quoted; one notes file lists it as not read) | [PDF](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9ed2234af92cb51055_MLS%20GRID%20Data%20License%20Agreement.pdf), [alternate link](https://mlsgrid.com/s/MLS-GRID-Data-License-Agreement.pdf) |
| MLS Grid AI Use Addendum | PDF created August 12, 2026 | Yes in two notes files; the southern notes could not extract it | [PDF](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9a0a3923671b3ed1d9_MLS%20Grid%20AI%20Use%20Addendum.pdf) |
| MLS Grid developer docs | Undated | Yes | [docs](https://docs.mlsgrid.com/llms-full.txt) |
| Stellar MLS Article 19 (the same rules republished per article) | Articles "Last updated Sep 27, 2026" (19.22: "Nov 3, 2026") | Yes | [index](https://rules.stellarmls.com/category/article-19-stellar-mls-idx-rules-and-regulations) |

Rule numbers below are the MLS Grid rule numbers as the notes give them. The notes are not fully consistent on numbering: the western notes cite the fees rule as rule 34, Stellar publishes it as Article 19.35, and the Northeast/Midwest notes cite rule 35 as the NorthstarMLS end-user licence rule. Check numbers against the current PDF.

## Licensing model

- There is no platform fee: "users pay only the license fee their MLS requires". MLS Grid collects each MLS's fee on its behalf. One standard licence agreement covers IDX, VOW and back-office feeds, and every party with data access signs through the online portal ([MLS Grid FAQ](https://www.mlsgrid.com/faq)).
- A broker who belongs to several MLS Grid MLSs signs one agreement covering all their IDX listings ([MLS Grid FAQ](https://www.mlsgrid.com/faq)).
- Each MLS still approves each request and sets its own fee ([MLS Grid FAQ](https://www.mlsgrid.com/faq); [Canopy](https://go.canopymls.com/data)). Fees "shall be as established by Member Participant's applicable MLS", and MLS Grid "may in its sole discretion modify its schedule of Fees upon thirty (30) days' written notice".
- Usual sequence (Canopy, Heartland): the vendor creates an MLS Grid account, adds a subscription matching the data use, digitally signs the Master Data License Agreement, and adds the participant (broker) and subscriber (agent) as a customer. They sign after the vendor, and the MLS gives final approval.
- Some members also offer other platforms. Unlock MLS lets vendors pick MLS Grid, Trestle or Bridge after registering on MLS Grid. Stellar offers MLS Grid and Bridge. REcolorado says it is moving from MLS Grid to Bridge.
- The licence agreement prohibits derivative works "in any manner (other than reformatting), without the written consent" of MLS Grid, assigns derivative works to MLS Grid, makes AI use "subject to the terms in the AI Use Addendum attached to this Agreement", requires a DMCA-sufficient copyright notice on IDX and VOW sites, and allows audits including "posing as consumers to register and test services".
- The licence treats an AVM as a Comparative Market Analysis use.
- MLS Grid describes "quarterly compliance audits of the websites where listings are displayed". The participant "must give MLS GRID direct access for purposes of monitoring and ensuring compliance" (rule 4).
- Repeat-violation fines in the IDX Rules: "$250 habitual fine ... $500 upon the third notification, and $1,000 and possible termination" within a 180-day period. NWMLS has its own fine schedule (see [NWMLS](../mls/west/nwmls.md)).
- One blog's claim that MLS Grid is a "single agreement covering 500+ MLSs" is contradicted by MLS Grid's own docs and should be treated as wrong.

## IDX display rules

### Control and branding (rule 6)

The display must be under the "actual and apparent control" of one Member Participant, whose "branding is equal to or more prominent than that of any other entity". The participant must have executed an MLS Grid IDX Master Data License Agreement. Co-branding is allowed if the participant's logo and contact information is larger than any third party's, and "deceptive or unauthorized framing of real estate brokerage websites" is prohibited (rule 31).

### Host brokerage identification (rule 13)

The site must show "the name and email or phone number of the brokerage firm under which the Member Participant operates" in a readily visible colour and typeface.

### Listing attribution (rule 22)

> all listings displayed pursuant to IDX shall identify the listing brokerage name, the listing number, the email or phone provided by the Member Participant, and the status of the listing immediately adjacent to the property information. When displaying a sold listing, the name of the cooperating brokerage OR the following disclaimer must also appear: 'Properties displayed may be listed or sold by various participants in the MLS'

> Required items must be displayed in a readily visible color and typeface not smaller than the median used in the display of listing data. For example, no tiny text or gray text displayed on a gray background.

- Displays of 200 characters or fewer are exempt "only when linked directly to a display that includes all required disclosures".
- The listing agent's name is not in the general rule. It is required only for MLSs the rule names, none of which is among the MLSs the Northeast/Midwest notes covered.
- Stellar's Article 19.22 omits the "email or phone provided by the Member Participant" wording. Notes inference: building to the September 2026 master version satisfies both.

### Thumbnails and map pins (rules 10 and 25)

- A thumbnail is "no more than eight selection criteria" and "may not include contact information or branding of the Member Participant's IDX site, or brokerage."
- Required elements may be omitted from map pop-ups if the pop-up links to a full page or the elements appear elsewhere on the map page.

### Source line and logo (rule 23)

> clearly and conspicuously identify the providing MLS as the source of the IDX listings as distributed by the MLS GRID (e.g. 'Listings courtesy of APPLICABLE MLS as distributed by MLS GRID')

> MLS GRID approved icons or logos identifying MLS GRID as the source of IDX listings must appear on the first page where any listings are displayed.

MLS logos are provided in the MLS Documentation section of the MLS Grid account.

### Disclaimer with timestamp (rule 24)

Exact wording:

> Based on information submitted to the MLS GRID as of _____ (date and time MLS GRID Data was obtained). All data is obtained from various sources and may not have been verified by broker or MLS GRID. Supplied Open House Information is subject to change without notice. All information should be independently reviewed and verified for accuracy. Properties may or may not be listed by the office/agent presenting the information.

The site must also state that IDX information is for consumers' personal non-commercial use, may not be used other than to identify prospective properties, is "deemed reliable but is not guaranteed by MLS GRID", and may be subject to an end-user licence agreement prescribed by the applicable MLS.

### Filtered listings notice (rule 9)

If listings are filtered by objective criteria the site must state:

> Some IDX listings have been excluded from this website.

For MRED the wording is:

> Some listings have been excluded from this website.

### DMCA notice (rule 30)

The site must conspicuously display two prescribed DMCA paragraphs with the operator's designated-agent email. The notes did not capture the paragraph text. One notes file describes the notices as directed to DMCAnotice@MLSGrid.com. Any infringement notice received must be reported to MLS Grid (DMCAnotice@MLSGrid.com) within 24 hours.

### Refresh (rule 11)

"at least once every twelve (12) hours to include new data and exclude data that has been removed". VOW refresh is also 12 hours.

### Results per search (rule 26)

> shall not be limited to fewer than five hundred (500) listings or fifty percent (50%), whichever is fewer, and no more than two thousand-five hundred (2,500) listings per search. This does not apply to displays showing mapping pins and no other listing data.

The 2,500 maximum is the only hard ceiling found in any rulebook the notes read (REcolorado's own policy has the same band).

### Fields (rules 19, 20, 28)

- Only fields designated by MLS Grid may be displayed. "Vendors may request a comprehensive list of confidential fields from the MLS Grid for each MLS."
- Prohibited: confidential fields ("showing instructions, and property security information"), listing agreement type, and "the seller's and/or occupant's name(s), phone number(s) and email address(es)".
- Data may not be modified, though "RESO-approved synonyms for normalization" and reformatting are allowed (rule 21).

### Off-market and sold listings (rule 27, September 2026 text)

> The display of Expired, and Withdrawn listings may be prohibited by the Member Participant's applicable Governing Documents... If Expired, and Withdrawn listings are available in MLS GRID Data for IDX, the display of those listings is authorized

The Northeast/Midwest notes add the closing words "except to the extent these rules expressly state otherwise". Stellar's republished Article 19.27 reads "expired, withdrawn, and sold listings", which differs from the September 2026 master text.

### Co-mingling (rule 16)

- Co-mingling with other MLS sources is permitted. Non-MLS listings must show their source "prominently identified in the search results and in the display of the property's details" (revised 10/25/24).
- Any search across MLS and other sources "must permit (but need not require) the user to choose to filter the search results based upon the source" (effective January 1, 2025). The filter requirement "does not apply to data sourced from Unlock MLS, MARIS MLS, Northstar MLS, NIRA MLS". The western notes confirm NWMLS is not on the exemption list.

### AVMs and comments (rule 14)

Automated value estimates and third-party comments must be disabled for a listing at the seller's request.

### Prohibited language (rule 32)

The site may not say consumers can "search the MLS" or "access the MLS" (or "search the BLC"). MLS Grid may object to, or refuse data for, domain or company names using "Multiple/Multi", "Listing/List", "Service/System".

### Scraping, indexing and spam (rules 5, 18, 29)

- Firewalls, monitoring and a prominently posted notice that non-consumer use is prohibited are required, and suspected scraping must be reported immediately.
- The rules do "not require the Member Participant to prevent indexing of listings by recognized search engines."
- Listings may not be used for unsolicited advertising, spam or messages.

## Per-MLS clauses inside the MLS Grid IDX Rules

| MLS | Clause | Rule |
|---|---|---|
| Unlock MLS (ACTRIS) | "For Unlock Participants only: On Closed listings, Member Participants may not display the sale price or photographs other than the primary photograph as designated in the data feed." Exempt from the co-mingling source-filter requirement. | 27, 16 |
| Realtracs | "For Realtracs Participants only: A property listed by a seller who has elected not to have the property listing or the property address displayed on the Internet... shall not be included in public display." | Not numbered in the notes |
| NWMLS | Fixed attribution string, placement beside the contact button, buyer brokerage named on sold listings; "the display of Expired, Canceled, Temporarily Off Market, and Sale-Fail release listings is prohibited". See [NWMLS](../mls/west/nwmls.md). | 22, 27 |
| Heartland MLS | "the display of Temporarily Off Market, and Cancelled listings is prohibited"; Coming Soon listings must show the Activate Date next to the status, and as a photo banner on thumbnails. | 27, 9-10 |
| NorthstarMLS | Click-through End-User License Agreement; exempt from the source-filter requirement. See [NorthstarMLS](../mls/midwest/northstarmls.md). | 35, 16 |
| MARIS, NIRA | Exempt from the co-mingling source-filter requirement. | 16 |
| MRED | Different filtered-listings wording (above). | 9 |
| REcolorado | Closed listings over three years old prohibited. The clause is still in the rules although REcolorado says it is moving to Bridge. | 27 |
| IRMLS | A three-year cap on sold listings (mentioned in the notes' gaps only; wording not captured). | Not numbered in the notes |
| South Central Kansas MLS | The listing brokerage name must appear on each thumbnail "as required by Kansas law"; "the display of Sold Price and Net Sold Price is prohibited". Not an MLS covered in this folder. | 22, 27 |

The MLS Grid rules list no OneKey-specific exceptions, and no sold-price restriction for Heartland or MARIS.

## VOW rules

The participant must obtain a name and valid email, send a confirming email, assign a unique username and password, expire passwords on a date certain, and obtain agreement to terms of use (personal use, bona fide interest, no redistribution, MLS copyright). Refresh is at least every 12 hours. The rest of the VOW Rules was not read.

## AI Use Addendum

The addendum is "required if you intend to use MLS data with AI".

- It "permits the use of MLS GRID Data with AI Tools solely for (i) Permitted Search/Response Use and (ii) Permitted Marketing Use ... All other use of MLS GRID Data with an AI Tool is prohibited unless an MLS provides written approval".
- Permitted Search/Response Use covers AI-assisted search, matching and conversational guidance under an IDX or VOW licence. AI search over other brokers' listings "must comply with the attribution and related display policies in the MLS GRID IDX Rules".
- Permitted Marketing Use covers marketing content for the participant's "own listings or business" and excludes others' images.
- Data "may not be cached, stored, archived or retained by an AI Tool beyond the duration reasonably necessary to fulfill an individual user query".
- No "AI Training" without express authorisation. Training is defined to include fine-tuning and "the creation of vector embeddings, retrieval indices, knowledge graphs, or similar representations that persist beyond a single user session".
- Vendor and participant are jointly and severally liable. End-user agreements must prohibit scraping and non-compliant AI use.
- Notes inference: embedding listings in a vector index for semantic search would fall inside the "AI Training" definition and need express authorisation, while per-query AI ranking over live data is the permitted pattern. The notes say this reading should be confirmed with MLS Grid before building.

## Technical limits

All from the [MLS Grid developer docs](https://docs.mlsgrid.com/llms-full.txt).

| Item | Limit |
|---|---|
| Access model | Replication only: "We do not support real time data access at this time." |
| Initial import | Filter on `MlgCanView eq true`. |
| Ongoing sync | Query `ModificationTimestamp gt` the greatest stored value, without the `MlgCanView` filter, so removals are received. Records set to false must be deleted and disappear from the feed after 7 days. |
| Rate limits | 2 requests per second; 7,200 requests per hour; 40,000 requests per 24 hours; 4 GB downloaded per hour (media excluded). |
| Grace period | Up to 48 hours can be granted for a large initial import. Sustained excess suspends the token (HTTP 429) until usage falls back. |
| Paging | Default 500 records per request, maximum 1,000 with `$expand`. Property can expand Media, Rooms and UnitTypes. |
| Lookups | Pull no more than once a day. |
| Media | The vendor must keep its own copy of all media. MLS Grid media URLs are for download only and must not be used on websites. URLs are signed, single-use and expire after one hour. Changed media gets a new MediaKey. |
| Media host | From 8 September 2026 media is served from media.mlsgrid.com, with an optional MLS Grid CDN (non-expiring URLs, first 1 TB per month free, then $0.02 per GB). |
| Local fields | Carry an MLS prefix (for example `MFR_` for Stellar, `ACT_` for Unlock). Key and MlsId values are also prefixed; strip the prefix for display and re-add it for queries. |
| Data standard | The docs reference RESO Data Dictionary 2.1. |

## Member MLSs

The developer docs list 37 originating systems. The names in brackets are the ones the notes give; the rest were not expanded in the notes.

actris (Unlock MLS, Austin), carolina (Canopy), eciar, flinthills, highland, hmls (Heartland, Kansas City), ires, irmls (Indiana Regional), lascruces, lbor, lsar, maris2 (MARIS, St. Louis), mfrmls (Stellar MLS, Florida), mibor (Indianapolis), mlsok, mred (Chicago), neirbr, nira, nocoast, northstar (Minnesota), nwmls (Washington), onekey2 (OneKey, New York), paar, pacmls, pikewayne, prairie, ranw, realtrac (Nashville), recolorado, rmlsa, rrar, sarmls, sckansas, scranton, somo, spartanburg, sunflower.

Member MLSs with a file in this folder:

| MLS | File | Notes |
|---|---|---|
| Stellar MLS | [florida/stellar-mls.md](../mls/florida/stellar-mls.md) | Also offers Bridge. |
| Unlock MLS (ACTRIS) | [south/unlock-mls.md](../mls/south/unlock-mls.md) | MLS Grid is the administrative layer even for Trestle or Bridge feeds. |
| Canopy MLS | [south/canopy-mls.md](../mls/south/canopy-mls.md) | Attaches the MLS Grid IDX rules as Appendix A. |
| Realtracs | [south/realtracs.md](../mls/south/realtracs.md) | Also runs its own licensing platform and says it does "not follow the traditional IDX framework". |
| NWMLS | [west/nwmls.md](../mls/west/nwmls.md) | All data use must be licensed through MLS Grid. |
| REcolorado | [west/recolorado.md](../mls/west/recolorado.md) | Says it is moving to Bridge; its own policy mirrors the MLS Grid rules. |
| IRES | [west/ires.md](../mls/west/ires.md) | Appears in the member list as "ires"; the IRES research itself found no platform. |
| OneKey MLS | [northeast/onekey-mls.md](../mls/northeast/onekey-mls.md) | |
| MRED | [midwest/mred.md](../mls/midwest/mred.md) | |
| NorthstarMLS | [midwest/northstarmls.md](../mls/midwest/northstarmls.md) | |
| MARIS | [midwest/maris.md](../mls/midwest/maris.md) | |
| Heartland MLS | [midwest/heartland-mls.md](../mls/midwest/heartland-mls.md) | Founding member. |
| MIBOR BLC | [midwest/mibor-blc.md](../mls/midwest/mibor-blc.md) | |
| MLSOK | [midwest/mlsok.md](../mls/midwest/mlsok.md) | Its own page also mentions Trestle. |

## Gaps

- The two DMCA paragraphs were not captured verbatim.
- The VOW Rules and the Data License Agreement were read only in part.
- Rule numbers differ between notes files for fees (rule 34 or Article 19.35) and should be checked.
- Whether the Bridge route at Stellar carries the same display rules as the MLS Grid route was not found.
- The full names of most of the 37 member codes were not given in the notes.

## Sources

- [MLS Grid IDX Rules, updated September 17, 2026](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [MLS Grid VOW Rules, updated September 17, 2026](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67e36bfc54fcb26c8b_MLS%20Grid%20VOW%20Rules.pdf)
- [MLS Grid Data License Agreement](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9ed2234af92cb51055_MLS%20GRID%20Data%20License%20Agreement.pdf) and [alternate copy](https://mlsgrid.com/s/MLS-GRID-Data-License-Agreement.pdf)
- [MLS Grid AI Use Addendum](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9a0a3923671b3ed1d9_MLS%20Grid%20AI%20Use%20Addendum.pdf)
- [MLS Grid developer docs](https://docs.mlsgrid.com/llms-full.txt)
- [MLS Grid FAQ](https://www.mlsgrid.com/faq)
- [MLS Grid resources](https://www.mlsgrid.com/resources)
- [MLS Grid home page, participating MLS list](https://www.mlsgrid.com/)
- [RMLS EULA (NorthstarMLS end-user licence text)](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67822b8334ce98968d_RMLS%20EULA.pdf)
- Stellar MLS Article 19: [19.06](https://rules.stellarmls.com/article/article-1906-control-and-branding), [19.10](https://rules.stellarmls.com/article/article-1910-criteria-for-thumbnail-display), [19.11](https://rules.stellarmls.com/article/article-1911-refresh-of-mls-grid-data-downloads), [19.13](https://rules.stellarmls.com/article/article-1913-identifying-member-participants-brokerage-firm), [19.14](https://rules.stellarmls.com/article/article-1914-third-party-comments-and-automated-value-estimates), [19.16](https://rules.stellarmls.com/article/article-1916-co-mingling-of-data), [19.18](https://rules.stellarmls.com/article/article-1918-unauthorized-idx-advertising), [19.19](https://rules.stellarmls.com/article/article-1919-display-of-fields-of-data), [19.22](https://rules.stellarmls.com/article/article-1922-identifying-the-listing-brokerage), [19.23](https://rules.stellarmls.com/article/article-1923-identifying-the-source-of-idx-listings), [19.24](https://rules.stellarmls.com/article/article-1924-consumer-use-of-idx-listings), [19.25](https://rules.stellarmls.com/article/article-1925-map-display-of-idx-listings), [19.26](https://rules.stellarmls.com/article/article-1926-limit-on-number-of-listings-displayed), [19.27](https://rules.stellarmls.com/article/article-1927-display-of-off-market-or-sold-listings), [19.30](https://rules.stellarmls.com/article/article-1930-required-dmca-notice), [19.32](https://rules.stellarmls.com/article/article-1932-prohibited-language), [19.35](https://rules.stellarmls.com/article/article-1935-service-fees-charges-and-fines)
- [Canopy MLS Rules, Appendix A (MLS Grid IDX Rules)](https://brokerrelations.canopyrealtors.com/mls-compliance-training/rules-regulations/)
- [Canopy MLS data licensing](https://go.canopymls.com/data)
- [Heartland MLS data feeds](https://kcrar.com/kcrar-members/heartland-mls/data-feeds-and-vendor-inquiries/)
