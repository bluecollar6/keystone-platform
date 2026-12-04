# California Regional MLS (CRMLS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States and coverage: Not found in the sources opened. The MLS's name and the notes' heading place it in California.
- Members: Not found in the regional notes. The data-access notes carry an older count of "over 110,000" (February 2022, Business Wire).
- MLS system: Not found. CRMLS help content refers to free "links from Matrix or the IDX Link Generator" (search snippet, page not opened), which the notes say suggests a Matrix front end.
- Feed platform: Trestle, according to the data-access notes (snippet, third-party source MLS Import). The regional notes did not find the feed platform in the CRMLS documents opened. Licensing is handled through REcore (licensing@recore.net).
- Rules document and date: "IDX Standards of Practice", footer "Updated February 24, 2026". Supporting "IDX and Listing Credit FAQs", first published August 3, 2021, last updated May 13, 2025. The full CRMLS Rules and Regulations were not read; an older copy hosted by an association (dated 2024 in its URL) was not opened.
- State rules: see [state requirements](../../states/state-requirements.md) and [California](../../states/california.md).

## Vendor licensing and fees

- There are two routes: use an IDX vendor, or apply for a direct feed to build your own site (CRMLS FAQ).
- For a direct feed, "the individual or company making the request will need to enter into a data licensing agreement with CRMLS prior to obtaining access to the feed". CRMLS says it does not charge an additional cost for this option, but the user pays the vendor's own fees (search snippet, page not opened).
- The data-licensing contact printed on the 2026 Standards is "CRMLS Data Licensing via email at licensing@recore.net".
- REcore Solutions is described in trade press as CRMLS's licensing vendor. CRMLS said REcore was on track to begin distributing listing-data revenue back to brokers in early 2026 (search snippet, page not opened). The data-access notes separately report that CRMLS began redistributing listing-data revenue to brokerages in April 2026 (snippet).
- Compliance review is not mandatory per the FAQ, but the CRMLS Licensing and Legal teams will review a display and give guidance on request.
- Vendor licence fee: Not found. Set-up, annual and per-client fees and the approval timeline were not found.
- Broker-side figures from the data-access notes (snippet, third-party MLS Import; not a vendor licence fee): brokers get two Trestle feeds free, further IDX feeds are $85/month through Trestle, and CRMLS's own IDX fee is $7 per website URL after the first two.
- A secondary blog puts large-MLS commercial licences at up to "$200,000+ a year (CRMLS, Bright)" depending on commercial scope (snippet, unverified and not matched by any fee schedule in the notes).

## Attribution

All of the following is quoted from the Standards of Practice, updated February 24, 2026.

> "Attribution must be directly adjacent to either: Price, Bed/Bath, sq. ft. or Photo."

> "Attribution Font size must be no smaller than Property Description."

> "Attribution Font must be no lighter in color than Property Description."

> "Attributions must clearly label that they credit the Listing Broker, Listing Office, or Listing Agent. No use of 'Courtesy of' or other unclear language."

- Exception: if the display truncates the property description and that short description sits next to one of those fields, the credit may sit next to the description instead.
- Rule 19.2.5 (per the CRMLS FAQ) requires that a reasonable consumer can tell who the listing agent and broker are, who the advertising broker is, and how to contact them. The display must identify the listing broker and the listing agent. Listing credit is required on all statuses in the IDX feed, including sold. The feed's "IDXContactInfo" field must be shown in public contact information.

## Disclaimer, copyright and logo

Not found. No disclaimer text, copyright wording, logo rule or last-updated rule appears in either CRMLS document opened.

## Refresh

Not found

## Limits and prohibited fields

Maximum results per search and prohibited fields: Not found.

## Sold and pending display

- IDX feeds include for-sale and sold listings (CRMLS FAQ).
- Listing credit is required on all statuses in the IDX feed, including sold.
- Years of sold data: Not found.

## Registration and VOW

Not found

## Co-mingling, AI, photos and lead forms

- Lead forms (Standards of Practice):

> "Any Call-to-Action button, box, or link must specify which agent will be responding. Use of the word 'Agent' alone is not compliant. There must be some clear indication that the contact information being provided is NOT going to the Listing Agent if applicable. This standard also applies to 'Tour' home link or button"

- Notes inference: a lead form on a CRMLS listing detail page should carry the site agent's name (for example "Contact Jane Doe, Acme Realty") plus a line that the enquiry does not go to the listing agent; a generic "Contact Agent" button would fail standard 5.
- Photos: the state-law notes say CRMLS adopted an MLS rule matching California AB 723 (disclosure of digitally altered listing images, with access to the unaltered image). See [California](../../states/california.md).
- Co-mingling, framing, indexing and AI/AVM rules: Not found.

## Unusual rules

- The "IDX Transparency Initiative" (launched September 2021) is the source of the listing-credit rules above.
- A listing broker who opts out of IDX cannot display other brokers' listings. CRMLS reported no opt-outs "as of this writing" (CRMLS FAQ).
- A trade-press tag page reports a dispute in which REcore alleged Homes.com (CoStar) signed a licence but did not pay, with feed cut-off threatened for "Nov. 1" (year not confirmed; search snippet, page not opened).
- The policy notes report that CRMLS launched an "MLS Cooperation Legal Defense Fund" after Compass's September 2026 letters to MLSs about off-MLS marketing rules.
- CRMLS has reciprocal data-sharing agreements with Bright MLS and Stellar MLS (snippet). Whether such shares carry IDX display rights for vendors was not found.

## Site configuration checklist

- Place the listing credit directly adjacent to price, bed/bath, square footage or photo (or next to a truncated description that itself sits next to one of those).
- Render the credit at a font size no smaller, and a colour no lighter, than the property description.
- Label the credit "Listing Broker:", "Listing Office:" or "Listing Agent:". Never use "Courtesy of".
- Identify both the listing broker and the listing agent, and show the feed's "IDXContactInfo" value.
- Show listing credit on every status in the feed, including sold.
- Every call-to-action and "Tour" button must name the agent who will respond and make clear that the enquiry is not going to the listing agent. Do not use "Agent" alone.
- Disclaimer, refresh, limits and VOW settings cannot be configured from these notes; they need the full CRMLS rulebook.

## Source depth and gaps

Source depth: rule text read (IDX Standards of Practice and FAQ only, not the rulebook).

- The full CRMLS Rules and Regulations (current version and date) were not read, so disclaimer text, refresh interval, sold-data years, prohibited fields, VOW rules, co-mingling and AVM rules are all unconfirmed.
- The fee schedule and the REcore application workflow were not found. The data-access notes found no published vendor licence fee for CRMLS.
- California DRE licence-number display on IDX sites was not confirmed from a CRMLS or DRE source.
- Data-retention periods and AI clauses in the CRMLS licence agreement were not reviewed.
- Coverage, member count, MLS system vendor and feed platform were not found in the CRMLS sources opened.

## Sources

- [CRMLS 2026 IDX Standards of Practice](https://go.crmls.org/wp-content/uploads/2026/02/2026_IDX_Standards_of_Practice-1.pdf)
- [CRMLS IDX and Listing Credit FAQs](https://kb.crmls.org/knowledgebase/idx-and-listing-credit-faqs)
- [CRMLS KB](https://kb.crmls.org/?p=5372) (search snippet, page not opened)
- [OC Realtors copy of CRMLS Rules and Regulations](https://www.ocrealtors.org/sites/default/files/2024-01/CRMLS%20Rules%20and%20Regulations.pdf) (not opened; dated 2024 in its URL)
- [CRMLS March 2026 broker report](https://blog.crmls.org/brokers/march-2026-broker-report/) (search snippet, page not opened)
- [Inman tag page](https://www.inman.com/tag/mls-data-licensing/) (search snippet, page not opened)
- [MLS Import: California Regional MLS](https://mlsimport.com/california-regional-mls/) (snippet, third-party; cited in the data-access notes)
- [CRMLS knowledge base: California's altered image law FAQs](https://kb.crmls.org/knowledgebase/californias-altered-image-law-ca-ab-723-faqs/) (cited in the state-law notes)
