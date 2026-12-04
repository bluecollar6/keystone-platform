# Heartland MLS (Kansas City)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

Heartland MLS is governed by the shared MLS Grid rule set. Read [MLS Grid rules](../../national/mls-grid-rules.md) first; this sheet lists only what is local to Heartland.

## Basics

- States/coverage: Kansas and Missouri ("KS, MO" on the MLS Grid participant list); Kansas City.
- Members: approximately 8,248 agents. This is a third-party vendor's approximation (Showcase IDX coverage page), not an MLS-published figure.
- MLS system: Matrix.
- Feed platform: MLS Grid. "Technology vendors can access Heartland MLS data under standard content licensing through MLS Grid, of which we are a founding member". The MLS Grid developer docs list the feed as "hmls (Heartland, Kansas City)".
- Rules document and date: the shared MLS Grid IDX Rules, "Updated September 17, 2026". Heartland's own rulebook: Not found.
- State rules: see the Kansas and Missouri rows of the [state table](../../states/state-requirements.md).

## Vendor licensing and fees

| Feed | Setup fee | Monthly fee |
|---|---|---|
| IDX | $100 | $175, "billed to the Vendor" |
| VOW | $100 | $175 |
| Back office | $325 | $400 |

- Order of signing: the vendor creates an MLS Grid account, adds a subscription and signs the MLS Grid Master Data License Agreement; the participant and subscriber then sign; "followed last with approval by Heartland MLS".
- Estimate from the data-access notes (arithmetic on the fees above, not a published figure): first-year vendor cost of $2,200 for an IDX feed, and break-even at 4 customers on the $49 Solo plan before any other cost.
- Approval timeline: Not found.

## Attribution

See MLS Grid rules; nothing local found in the notes. One related point: MLS Grid rule 22 notes, for South Central Kansas MLS, that the listing brokerage name must appear on each thumbnail "as required by Kansas law". South Central Kansas MLS is a different MLS, but the notes say the Kansas-law basis would also be relevant to Heartland's Kansas listings.

## Disclaimer, copyright and logo

See MLS Grid rules; nothing local found in the notes.

## Refresh

See MLS Grid rules; nothing local found in the notes.

## Limits and prohibited fields

See MLS Grid rules; nothing local found in the notes. Status prohibitions are under the next heading.

## Sold and pending display

- MLS Grid rule 27: "For Heartland MLS Participants only: ... the display of Temporarily Off Market, and Cancelled listings is prohibited".
- MLS Grid rules 9-10: Heartland Coming Soon listings must show the Activate Date next to the status, and as a photo banner on thumbnails.
- MLS Grid rule 27 lists no sold-price restriction for Heartland. The only Kansas sold-price restriction named in the rules is for South Central Kansas MLS.
- Notes inference: Heartland spans Kansas and Missouri, and no Heartland sold-price exception appears in the MLS Grid rules, which suggests sold price is displayable if present in the IDX feed. This is unconfirmed.

## Registration and VOW

See MLS Grid rules; nothing local found in the notes.

## Co-mingling, AI, photos and lead forms

- AI: the MLS Grid AI Use Addendum applies. Notes inference: embedding listings into a vector index for semantic search would breach the addendum's ban on persistent embeddings unless the MLS approves in writing. The notes name Heartland among the MLSs this affects.
- Co-mingling, photos and lead forms: See MLS Grid rules; nothing local found in the notes.

## Unusual rules

- Coming Soon listings need the Activate Date beside the status and as a photo banner on thumbnails.
- Temporarily Off Market and Cancelled listings may not be displayed.

## Site configuration checklist

- Apply the full MLS Grid configuration profile (see [MLS Grid rules](../../national/mls-grid-rules.md)).
- Never display Heartland listings in Temporarily Off Market or Cancelled status.
- For Coming Soon listings, print the Activate Date next to the status on every display, and overlay it as a banner on the photo in thumbnails.
- Confirm with Heartland that sold price may be displayed for both Kansas and Missouri listings before showing it.
- For Kansas listings, show the listing brokerage name on each thumbnail (confirm with Heartland; the Kansas-law note in the MLS Grid rules is written for South Central Kansas MLS).
- Keep Heartland data out of persistent embeddings, retrieval indices and model training unless written approval is given.

## Source depth and gaps

Source depth: rule text read. The shared MLS Grid IDX Rules, including the Heartland-only clauses, and Heartland's data feeds page were read. Heartland's own rulebook was not read.

Gaps:

- Heartland's own rules and regulations were not found or read.
- Sold-price display for Kansas and Missouri listings is unconfirmed.
- A reliable, sourced list confirming Kansas and Missouri as non-disclosure states was not found.
- The member count is a vendor approximation.
- Approval timeline was not found.

## Sources

- [Heartland MLS Data Feeds & Vendor Inquiries](https://kcrar.com/kcrar-members/heartland-mls/data-feeds-and-vendor-inquiries/)
- [MLS Grid IDX Rules, "Updated September 17, 2026"](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [MLS Grid AI Use Addendum](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9a0a3923671b3ed1d9_MLS%20Grid%20AI%20Use%20Addendum.pdf)
- [MLS Grid home page, participating MLS list](https://www.mlsgrid.com/)
- [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- [Showcase IDX Heartland coverage page](https://showcaseidx.com/mls-coverage/heartland-mls-heartland/) (third-party vendor; agent count only)
