# Mid America Regional Information Systems (MARIS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

MARIS is governed by the shared MLS Grid rule set. Read [MLS Grid rules](../../national/mls-grid-rules.md) first; this sheet lists only what is local to MARIS.

## Basics

- States/coverage: Missouri and Illinois ("MO, IL" on the MLS Grid participant list). MARIS covers St. Louis and many Missouri boards plus Southwestern Illinois.
- Members: approximately 16,088 agents. This is a third-party vendor's approximation (Showcase IDX coverage page), not an MLS-published figure.
- MLS system: Not found.
- Feed platform: MLS Grid. IDX and VOW are administered by MLS Grid; the MLS Grid developer docs list the feed as "maris2 (MARIS, St. Louis)".
- Rules document and date: MARIS Rules and Regulations, "Last Revised and Updated August 23, 2024". The notes flag that this date is old and a later revision was not confirmed. The shared rule set is the MLS Grid IDX Rules, "Updated September 17, 2026".
- State rules: [Illinois](../../states/illinois.md) for Illinois listings and tenants, and the Missouri and Illinois rows of the [state table](../../states/state-requirements.md).

## Vendor licensing and fees

- "IDX rules and license agreements can be obtained at" MLS Grid (MARIS Rules Section 18.1). The licensing process is the MLS Grid process; see [MLS Grid rules](../../national/mls-grid-rules.md).
- MARIS's own vendor fee: Not found. Showcase IDX lists no pass-through fee for MARIS.
- Approval timeline: Not found.

## Attribution

See MLS Grid rules; nothing local found in the notes.

## Disclaimer, copyright and logo

See MLS Grid rules; nothing local found in the notes.

## Refresh

See MLS Grid rules; nothing local found in the notes.

## Limits and prohibited fields

See MLS Grid rules; nothing local found in the notes.

## Sold and pending display

- MARIS Rules Section 13 restricts advertising use of sold reports where sale prices are not public: "in counties where the disclosure of sale price is not required, the information from any sold or comparable report may only be used by MLS Participants as the basis for aggregated demonstrations of market share or comparisons of firms". Section 13 does not allow advertising "information about specific properties which were sold by other Participants".
- MLS Grid rule 27 lists no sold-price restriction for MARIS.
- Notes inference: MARIS's IDX programme is delegated to MLS Grid, which lists no MARIS sold-price exception, while Section 13 restricts advertising use of sold reports in non-disclosure counties. Whether MARIS's IDX feed suppresses close price in Missouri non-disclosure counties needs confirming with MARIS before sold prices are shown.
- The state-law notes describe Missouri as a partial, county-dependent non-disclosure state, based on secondary sources that conflict.

## Registration and VOW

See MLS Grid rules; nothing local found in the notes.

## Co-mingling, AI, photos and lead forms

- Co-mingling source filter: MLS Grid rule 16's requirement to let users filter mixed results by source "does not apply to data sourced from Unlock MLS, MARIS MLS, Northstar MLS, NIRA MLS".
- AI: the MLS Grid AI Use Addendum applies. Notes inference: embedding listings into a vector index for semantic search would breach the addendum's ban on persistent embeddings unless the MLS approves in writing. The notes name MARIS among the MLSs this affects.
- Photos and lead forms: See MLS Grid rules; nothing local found in the notes.

## Unusual rules

- MARIS is the only MLS in the Northeast and Midwest notes with explicit county-level language on sold data in non-disclosure counties (Section 13).
- Reported, not rule text: an FMLS and MARIS data share was announced (headline-level snippet only). The notes did not establish whether shared listings carry IDX display rights.

## Site configuration checklist

- Apply the full MLS Grid configuration profile (see [MLS Grid rules](../../national/mls-grid-rules.md)).
- Before showing sold prices for MARIS listings, confirm with MARIS how close price is treated in Missouri counties where sale-price disclosure is not required. Until confirmed, treat sold price for those counties as not displayable.
- Do not advertise specific properties sold by other participants using sold or comparable reports in non-disclosure counties.
- Keep MARIS data out of persistent embeddings, retrieval indices and model training unless written approval is given.
- Apply the Illinois advertising rules in [Illinois](../../states/illinois.md) for Illinois listings and tenants.

## Source depth and gaps

Source depth: rule text read. The MARIS Rules and Regulations (dated August 23, 2024) and the shared MLS Grid IDX Rules were read.

Gaps:

- The MARIS rules read are dated August 23, 2024; the notes carry this as a version caveat.
- MARIS's MLS-level vendor fee inside MLS Grid was not found.
- MLS system vendor was not found.
- The member count is a vendor approximation.
- Whether the IDX feed suppresses close price in non-disclosure counties is unconfirmed.
- A reliable, sourced list confirming Missouri as a non-disclosure state was not found.
- Approval timeline was not found.

## Sources

- [MARIS Rules and Regulations, "Last Revised and Updated August 23, 2024"](https://marismls.com/userfiles/kcfinder/files/240823%20MARIS%20rules%283%29.pdf)
- [MLS Grid IDX Rules, "Updated September 17, 2026"](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [MLS Grid AI Use Addendum](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9a0a3923671b3ed1d9_MLS%20Grid%20AI%20Use%20Addendum.pdf)
- [MLS Grid home page, participating MLS list](https://www.mlsgrid.com/)
- [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- [Showcase IDX MARIS coverage page](https://showcaseidx.com/mls-coverage/mid-america-regional-information-systems-maris/) (third-party vendor; agent count only)
- [HousingWire, FMLS and MARIS data sharing](https://www.housingwire.com/articles/fmls-maris-data-sharing/) (snippet, headline only)
