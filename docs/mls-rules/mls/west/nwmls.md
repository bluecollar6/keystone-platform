# Northwest MLS (NWMLS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

NWMLS is governed by the shared MLS Grid rule set. Read [MLS Grid rules](../../national/mls-grid-rules.md) first; this sheet lists only what is local to NWMLS.

## Basics

- States and coverage: Washington (from the notes' heading; detailed coverage not found). The notes describe NWMLS as not NAR-affiliated.
- Members: Not found
- MLS system: Not found
- Feed platform: MLS Grid. "Any use, distribution, display and provision of any products or services using NWMLS Listing Data requires licensing the data from MLS GRID and compliance with the NWMLS Data Use Policy, the MLS GRID Data License Agreement, the MLS GRID IDX Rules, the MLS GRID VOW Rules, and the NWMLS Bylaws and Rules" (NWMLS Data Use Compliance Policy, effective May 1, 2024).
- Rules document and date: MLS Grid IDX Rules "Updated September 17, 2026"; MLS Grid AI Use Addendum (PDF created August 12, 2026); NWMLS Data Use Compliance Policy, effective May 1, 2024. NWMLS's own Data Use Policy text and the NWMLS Bylaws and Rules were not read.
- State rules: see [state requirements](../../states/state-requirements.md) and [Washington](../../states/washington.md).

## Vendor licensing and fees

- Agreement and process: see [MLS Grid rules](../../national/mls-grid-rules.md). The MLS Grid Data License Agreement is signed per broker or agent customer.
- Fees: "Fees and charges for participation in IDX services from MLS GRID shall be as established by Member Participant's applicable MLS" (rule 34). Amounts for NWMLS: Not found. The data-access notes also found no published vendor fee schedule for NWMLS.
- NWMLS fine schedule (Data Use Compliance Policy, effective May 1, 2024): 10 days to correct after notice, then "$250 may be assessed for each identified violation", a further $250 every five business days, and feed termination possible after 30 days. A repeat within 180 days rises to $500. Unlicensed use is $500 immediately and every five business days, and $1,000 for repeats within 365 days. "Any fine shall be the responsibility of both the Vendor and the Participant".
- Approval timeline: Not found.

## Attribution

- NWMLS-only clause in MLS Grid IDX Rules, rule 22:

> "all listings displayed pursuant to IDX on web or mobile shall identify the listing firm as follows: 'Listing Broker: [firm name]; [broker name]; [contact phone]; [contact email].' The listing firm attribution must be in a font size and color that are as prominent as any call to action or contact broker buttons, and must be adjacent to any contact broker button. If no contact broker button exists, attribution must be made above the fold. When displaying a sold listing, the name of the cooperating brokerage (buyer brokerage firm) must be displayed adjacent to the listing firm name."

- The general MLS Grid attribution rules (listing number and status adjacent to the property information, median typeface, thumbnail limits) also apply; see [MLS Grid rules](../../national/mls-grid-rules.md).
- Notes inference: on an NWMLS detail page the "Listing Broker: ..." line should sit directly beside the lead form or contact button at the same size and contrast as the button label.

## Disclaimer, copyright and logo

See MLS Grid rules; nothing local found in the notes. NWMLS logo requirements were not confirmed.

## Refresh

See MLS Grid rules; nothing local found in the notes.

## Limits and prohibited fields

See MLS Grid rules; nothing local found in the notes (apart from the status prohibition under Sold and pending display).

## Sold and pending display

- NWMLS-only clause in rule 27: "the display of Expired, Canceled, Temporarily Off Market, and Sale-Fail release listings is prohibited".
- On a sold listing the name of the cooperating brokerage (buyer brokerage firm) must be displayed adjacent to the listing firm name (rule 22, NWMLS clause).
- Years of sold data for NWMLS: Not found.

## Registration and VOW

See MLS Grid rules; nothing local found in the notes. The MLS Grid VOW Rules were not read by the West notes.

## Co-mingling, AI, photos and lead forms

- Co-mingling: the MLS Grid source-filter requirement for searches that mix MLS and non-MLS sources (rule 16, effective January 1, 2025) applies to NWMLS; the exemption list does not include NWMLS.
- Lead forms: the NWMLS attribution clause ties the listing-firm credit to "any contact broker button" (see Attribution).
- AI: the MLS Grid AI Use Addendum applies; see [MLS Grid rules](../../national/mls-grid-rules.md). Notes inference: embedding NWMLS listings in a vector index for semantic search would fall inside the addendum's "AI Training" definition (persistent embeddings and retrieval indices) and so would need express authorisation, even though AI-assisted search as such is a permitted use. The notes say this reading should be confirmed with MLS Grid before building.
- Framing, indexing, scraping, AVM, spam and prohibited-language rules: see MLS Grid rules; nothing local found in the notes.

## Unusual rules

- NWMLS is the only MLS in the West notes with its own fixed attribution string and a rule that the buyer brokerage be named next to the listing firm on sold listings.
- Trade press reported NWMLS shut off Compass's IDX feed and reinstated it only after Compass agreed to follow its rules (year not given in the snippet; search snippet, page not opened).
- A vendor help attachment describes NWMLS's Data Use Policy as covering DMCA designated-agent registration for member IDX sites, with separately owned broker-branded sites registering separately (search snippet, page not opened).
- The policy notes report (trade press) that Compass v. NWMLS settled on 31 August 2026 with NWMLS adding a new listing category, and that Washington passed a law in June 2026 restricting private listings; details of that law were not retrieved.

## Site configuration checklist

- Apply the MLS Grid profile in [MLS Grid rules](../../national/mls-grid-rules.md).
- Render the fixed string "Listing Broker: [firm name]; [broker name]; [contact phone]; [contact email]." on every NWMLS listing on web and mobile.
- Make that line as prominent in font size and colour as any call-to-action or contact-broker button, and place it adjacent to the contact button. If the page has no contact button, place it above the fold.
- On sold listings show the buyer brokerage firm name adjacent to the listing firm name.
- Do not display Expired, Canceled, Temporarily Off Market or Sale-Fail release listings.
- When NWMLS listings are searched together with non-MLS sources, let the user filter results by source.
- Do not build persistent embeddings or retrieval indices from NWMLS data without express authorisation (notes inference; confirm with MLS Grid).

## Source depth and gaps

Source depth: rule text read (via the MLS Grid IDX Rules and AI Use Addendum).

- Not read: NWMLS's own Data Use Policy text, the NWMLS Bylaws and Rules, the MLS Grid VOW Rules (by the West notes) and the MLS Grid Data License Agreement (by the West notes).
- Not found or not confirmed: NWMLS fee amounts, sold-data years, logo requirements, coverage, member count, MLS system vendor, approval timeline.
- Washington DOL firm-name advertising rules were not confirmed from a primary source by the West notes; a Washington DOL "Real estate advertising guidelines" PDF surfaced in search and was not opened.

## Sources

- [NWMLS Data Use Compliance Policy, effective May 1, 2024](https://mlsgrid.com/s/NWMLS-Data-Use-Compliance-Policy-Eff-05012024.pdf)
- [MLS Grid IDX Rules, updated September 17, 2026](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [MLS Grid AI Use Addendum](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9a0a3923671b3ed1d9_MLS%20Grid%20AI%20Use%20Addendum.pdf)
- [MLS Grid resources](https://www.mlsgrid.com/resources)
- [MLS Grid Data License Agreement](https://mlsgrid.com/s/MLS-GRID-Data-License-Agreement.pdf) (not read by the West notes)
- [MLS Grid VOW Rules](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67e36bfc54fcb26c8b_MLS%20Grid%20VOW%20Rules.pdf) (not read by the West notes)
- [RISMedia on NWMLS and Compass's IDX feed](https://www.rismedia.com/?p=450823) (search snippet, page not opened)
- [Real Geeks attachment](https://support.realgeeks.com/hc/en-us/article_attachments/360094173954) (search snippet, page not opened)
- [WA DOL real estate advertising guidelines](https://dol.wa.gov/sites/default/files/2023-03/real-estate-advertising-guidelines.pdf) (surfaced in search; not opened)
- [RISMedia, 31 Aug 2026: Compass and NWMLS settlement](https://www.rismedia.com/2026/08/31/breaking-compass-nwmls-reach-settlement-bitter-private-listing-lawsuit/) (cited in the policy notes)
