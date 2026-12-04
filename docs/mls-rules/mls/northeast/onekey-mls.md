# OneKey MLS (OneKey)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

OneKey licenses IDX and VOW data through MLS Grid. The shared rule set (attribution, disclaimer, logo, DMCA notice, refresh, limits, AI addendum, technical limits) is in [MLS Grid rules](../../national/mls-grid-rules.md). This file lists only what is local to OneKey.

## Basics

- States/coverage: New York (the notes label it "OneKey MLS (NY)").
- Members: Approx. 48,269 agents (a third-party vendor's approximation from Showcase IDX, not an MLS-published figure).
- MLS system: Matrix (the OneKey data page offers a "Frameable Data Link for Matrix Search").
- Feed platform: MLS Grid (originating system code `onekey2`). "A technology vendor who wishes to access OneKey MLS application development data on behalf of a OneKey MLS broker participant must first register with MLS Grid".
- Rules document and date: MLS Grid IDX Rules, "Updated September 17, 2026", and MLS Grid VOW Rules, "Updated September 17, 2026". OneKey's own rules section (support.onekeymls.com, "Rules, Policy and Procedure") was blocked to automated access and was not read.
- State rules: See [New York](../../states/new-york.md) and [state requirements](../../states/state-requirements.md).

## Vendor licensing and fees

- "Vendor fees are $250 monthly fee for the feed and $20 monthly fee per license." (OneKey "Data Delivery Resources", article updated Aug 29, 2024; read from an archived copy of Feb 28, 2026. A second notes file records the same figures as a snippet because the live page returned 403.)
- Steps: the vendor registers with MLS Grid, creates a data subscription, adds the broker or agent and sends a Data License Request; the broker or agent signs; "OneKey will be notified of the request and will review the website and the signature on the Data license agreement. If corrective action is required, Technology Vendor will be notified"; after approval the vendor pays and receives an access token.
- A staging URL can be supplied "for review during the approval process".
- Vendor pass-through to agent reported by Showcase IDX: $20/month.
- Estimate in the notes (arithmetic on the sourced fees): about $3,000 a year plus $240 per licence.
- Approval timeline: Not found.
- Common MLS Grid terms (one agreement, fines, direct access for monitoring): see MLS Grid rules.

## Attribution

See MLS Grid rules; nothing local found in the notes.

## Disclaimer, copyright and logo

See MLS Grid rules; nothing local found in the notes.

## Refresh

See MLS Grid rules; nothing local found in the notes.

## Limits and prohibited fields

See MLS Grid rules; nothing local found in the notes.

## Sold and pending display

See MLS Grid rules; nothing local found in the notes. The MLS Grid rules list no OneKey-specific exceptions.

## Registration and VOW

See MLS Grid rules; nothing local found in the notes. Whether registration is required specifically for sold data on IDX was not confirmed for OneKey.

## Co-mingling, AI, photos and lead forms

- Framing: OneKey offers its own frameable Matrix search ("Frameable Data Link for Matrix Search").
- All other items: see MLS Grid rules; nothing local found in the notes. Notes inference: embedding listings into a vector index for semantic search would breach the MLS Grid AI addendum's ban on persistent embeddings unless the MLS approves in writing; this affects OneKey.

## Unusual rules

- OneKey reviews the live website (or a staging URL) and the signed licence before approving a feed.
- New York State website duties apply regardless of MLS; see [New York](../../states/new-york.md).

## Site configuration checklist

- Apply the MLS Grid profile in full (see [MLS Grid rules](../../national/mls-grid-rules.md)).
- Provide a staging or live URL for OneKey's pre-approval website review and track "awaiting OneKey approval" in onboarding.
- Apply the New York site requirements from [New York](../../states/new-york.md).
- Confirm with OneKey whether its own rules add anything, since they were not read.

## Source depth and gaps

Source depth: rule text read. The text read is the MLS Grid rule set; OneKey's own rules were not read.

- OneKey's "Rules, Policy and Procedure" section was blocked to automated access; OneKey's own rules on SOP and fair-housing links were not read.
- The fee page was read from an archived copy (Feb 28, 2026) of an article updated Aug 29, 2024; the live page returned 403.
- Approval timeline: not found.
- OneKey-specific sold or pending exceptions: none listed in the MLS Grid rules; not otherwise confirmed.

## Sources

- [OneKey "Data Delivery Resources" (article updated Aug 29, 2024; archived copy of Feb 28, 2026)](https://web.archive.org/web/2026/https://support.onekeymls.com/hc/en-us/articles/27251536794644-Data-Delivery-Resources)
- [OneKey Data Delivery Resources (live page; returned 403)](https://support.onekeymls.com/hc/en-us/articles/27251536794644-Data-Delivery-Resources)
- [support.onekeymls.com Rules, Policy and Procedure](https://support.onekeymls.com/hc/en-us/sections/29052247341076-Rules-Policy-and-Procedure) (blocked to automated access; not read)
- [MLS Grid IDX Rules, "Updated September 17, 2026"](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [MLS Grid VOW Rules, "Updated September 17, 2026"](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67e36bfc54fcb26c8b_MLS%20Grid%20VOW%20Rules.pdf)
- [MLS Grid home page, participating MLS list](https://www.mlsgrid.com/)
- [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- [Showcase IDX: OneKey](https://showcaseidx.com/mls-coverage/onekey-mls/) (third-party vendor)
