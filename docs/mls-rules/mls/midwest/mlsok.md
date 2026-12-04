# MLSOK, Inc. (MLSOK)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

MLSOK is governed by the shared MLS Grid rule set. Read [MLS Grid rules](../../national/mls-grid-rules.md) first; this sheet lists only what is local to MLSOK.

## Basics

- States/coverage: Oklahoma ("OK" on the MLS Grid participant list). The data page is hosted by the Oklahoma City Metropolitan Association of REALTORS (okcmar.org).
- Members: Not found.
- MLS system: Matrix.
- Feed platform: MLS Grid, with a conflict in the source. The MLSOK data page says IDX displays listings "from Matrix via our Trestle platform" and, on the same page, "If you are a technology provider you must create a MLS Grid account to receive the MLSOK data". MLSOK is on the current MLS Grid participant list. Notes inference: MLS Grid is probably the current path and the Trestle wording is stale.
- Rules document and date: the shared MLS Grid IDX Rules, "Updated September 17, 2026". MLSOK's own rulebook: Not found.
- State rules: see the Oklahoma row of the [state table](../../states/state-requirements.md).

## Vendor licensing and fees

- The agent or broker emails data@okcmar.org stating the purpose.
- "Broker must approve access to the data for an Agent".
- "MLSOK will review your request within 5 business days".
- Technology providers "must create a MLS Grid account".
- MLSOK's vendor fee: Not found.
- A vendor (Showcase IDX) passes through $5 per month to each agent. The notes point out that this shows the MLS charges the vendor something, but not how much.

## Attribution

See MLS Grid rules; nothing local found in the notes.

## Disclaimer, copyright and logo

See MLS Grid rules; nothing local found in the notes.

## Refresh

See MLS Grid rules; nothing local found in the notes.

## Limits and prohibited fields

See MLS Grid rules; nothing local found in the notes.

## Sold and pending display

See MLS Grid rules; nothing local found in the notes. The notes list no MLSOK-specific sold or status exception.

## Registration and VOW

See MLS Grid rules; nothing local found in the notes.

## Co-mingling, AI, photos and lead forms

- AI: the MLS Grid AI Use Addendum applies. Notes inference: embedding listings into a vector index for semantic search would breach the addendum's ban on persistent embeddings unless the MLS approves in writing. The notes name MLSOK among the MLSs this affects.
- Co-mingling, photos and lead forms: See MLS Grid rules; nothing local found in the notes.

## Unusual rules

See MLS Grid rules; nothing local found in the notes.

## Site configuration checklist

- Apply the full MLS Grid configuration profile (see [MLS Grid rules](../../national/mls-grid-rules.md)).
- Confirm with MLSOK (data@okcmar.org) that the feed is taken through MLS Grid and not Trestle before building the integration.
- Hold each agent site in a pending state until the broker has approved the agent's access and MLSOK has reviewed the request.
- Keep MLSOK data out of persistent embeddings, retrieval indices and model training unless written approval is given.

## Source depth and gaps

Source depth: rule text read. The shared MLS Grid IDX Rules and the MLSOK data page were read. MLSOK's own rulebook was not read.

Gaps:

- The MLSOK data page mentions both Trestle and MLS Grid; the current platform should be confirmed.
- MLSOK's MLS-level vendor fee inside MLS Grid was not found.
- Member count was not found.
- MLSOK's own rules and regulations were not found or read.

## Sources

- [MLSOK Data page](https://okcmar.org/mlsok-data/)
- [MLS Grid IDX Rules, "Updated September 17, 2026"](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [MLS Grid AI Use Addendum](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9a0a3923671b3ed1d9_MLS%20Grid%20AI%20Use%20Addendum.pdf)
- [MLS Grid home page, participating MLS list](https://www.mlsgrid.com/)
- [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- [Showcase IDX MLSOK coverage page](https://showcaseidx.com/mls-coverage/oklahoma-city-metropolitan-association-of-realtors-mlsok-amlsok/) (third-party vendor; pass-through fee only)
