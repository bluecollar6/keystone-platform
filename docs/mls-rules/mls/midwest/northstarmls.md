# NorthstarMLS (Regional MLS of Minnesota)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

NorthstarMLS is governed by the shared MLS Grid rule set. Read [MLS Grid rules](../../national/mls-grid-rules.md) first; this sheet lists only what is local to NorthstarMLS.

## Basics

- States/coverage: Minnesota and Wisconsin ("MN, WI" on the MLS Grid participant list).
- Members: approximately 21,700 agents. This is a third-party vendor's approximation (Showcase IDX coverage page), not an MLS-published figure.
- MLS system: Not found.
- Feed platform: MLS Grid. "NorthstarMLS provides data through the MLS Grid Web API".
- Rules document and date: NorthstarMLS Rules, "Effective 07/01/2026". The shared rule set is the MLS Grid IDX Rules, "Updated September 17, 2026".
- State rules: see the Minnesota and Wisconsin rows of the [state table](../../states/state-requirements.md).

## Vendor licensing and fees

- "Any new vendors must be set up through MLS Grid and NorthstarMLS will review all requests".
- One-time fees: "New data vendors are assessed a one-time development fee of $1,000 for a new account and a one-time startup fee of $500".
- Monthly access, billed by MLS Grid, by number of customers using the data:

| Users | Monthly fee |
|---|---|
| 1 user | $125 |
| 2-9 users | $250 |
| 10-100 users | $400 |
| 101+ users | $500 |

- Estimate from the data-access notes (arithmetic on the fees above, not a published figure): first-year vendor cost of $3,000 to $4,500, and break-even at 5 to 8 customers on the $49 Solo plan before any other cost.
- Notice: the brokerage must give notice "at least 2 days before" a platform starts.
- Compliance checks: the brokerage must let the service "pose as visitors or customers" to check compliance.
- Approval timeline: Not found.

## Attribution

See MLS Grid rules for the shared attribution rule. Local additions:

- The platform "shall display all fields required by the service to appear in LEA disclosures" (NorthstarMLS Rules 5.11(e)).
- A broker's site must "indicate the listing broker's name on each listing displayed, give credit to Regional MLS as the source" (search-result summary of the Broker Reciprocity Website Requirements article; the page was not opened).

## Disclaimer, copyright and logo

See MLS Grid rules for the shared disclaimer, source credit, logo and DMCA notice. NorthstarMLS adds a click-through End-User License Agreement (EULA):

- MLS Grid rule 35:

> The consumers must assent affirmatively to the terms by clicking a button that prominently says I AGREE

> The language used in the agreement must be exactly the language available in the following linked document

- The EULA text is the linked "RMLS EULA" document (see Sources). The notes do not reproduce its wording.
- NorthstarMLS Rules 5.8(j):

> Once during each viewing session, the technology platform must require the visiting consumer to assent

  The assent must come before the consumer views any MLS data. New EULA versions must be adopted within 30 days.

## Refresh

See MLS Grid rules; nothing local found in the notes.

## Limits and prohibited fields

- Only permitted fields may be shown (NorthstarMLS Rules 5.11).
- Otherwise see MLS Grid rules.

## Sold and pending display

- "The platform may not disclose listing records in the following statuses: Incomplete, Withheld, Canceled, Expired, or TNAS" (NorthstarMLS Rules 5.11).
- Otherwise see MLS Grid rules.
- Delayed marketing: trade press reports that NorthstarMLS adopted NAR's "Multiple Listing Options for Sellers" policy but will not implement delayed marketing or limit IDX and syndication feeds.

## Registration and VOW

- No account is required for IDX, but the EULA assent is required "by means of the consumer's affirmative act before the consumer views any portion MLS data", once per viewing session (5.8(j)).
- Platforms must "maintain an audit trail of each user's activities for at least 18 months" (5.9).
- VOW: see MLS Grid VOW rules; nothing local found in the notes.
- Notes inference: the per-session "I AGREE" gate is the only requirement found in the Northeast and Midwest notes that blocks anonymous browsing of ordinary IDX listings. It can be built as a per-session modal or an "I agree" control beside the search button, as MLS Grid rule 35 suggests.

## Co-mingling, AI, photos and lead forms

- Co-mingling: other-MLS IDX data is "subject to the IDX rules of the Other MLS" (NorthstarMLS Rules 15.3.3). MLS Grid rule 16's requirement to let users filter mixed results by source "does not apply to data sourced from Unlock MLS, MARIS MLS, Northstar MLS, NIRA MLS".
- Indexing: "The platform may, but is not required to, prevent indexing".
- AVM and third-party comments: the seller opt-out applies (listed for Northstar in the notes without a rule number).
- AI: the MLS Grid AI Use Addendum applies. Notes inference: embedding listings into a vector index for semantic search would breach the addendum's ban on persistent embeddings unless the MLS approves in writing. The notes name Northstar among the MLSs this affects.
- Photos and lead forms: See MLS Grid rules; nothing local found in the notes.

## Unusual rules

- The per-session EULA gate with exact prescribed language.
- The 18-month audit trail of each user's activities.
- The 2-day advance notice before a platform starts, and compliance checks in which the MLS poses as a visitor or customer.

## Site configuration checklist

- Apply the full MLS Grid configuration profile (see [MLS Grid rules](../../national/mls-grid-rules.md)).
- Before any NorthstarMLS data is shown in a session, present the exact RMLS EULA text and require a click on a button that prominently says "I AGREE". Repeat once per viewing session.
- Replace the EULA text within 30 days of a new version.
- Keep an audit trail of each user's activities for at least 18 months.
- Never show listings in the statuses Incomplete, Withheld, Canceled, Expired or TNAS.
- Show only permitted fields, and show every field the service requires in LEA disclosures.
- Show the listing broker's name on each listing and credit Regional MLS as the source (confirm the wording with NorthstarMLS; the source is a search-result summary).
- For listings from another MLS shown alongside NorthstarMLS data, apply that other MLS's IDX rules.
- Have the brokerage notify NorthstarMLS at least 2 days before the site starts.
- Keep NorthstarMLS data out of persistent embeddings, retrieval indices and model training unless written approval is given.

## Source depth and gaps

Source depth: rule text read. The NorthstarMLS Rules (effective 07/01/2026), the fee page and the shared MLS Grid IDX Rules were read.

Gaps:

- MLS system vendor was not found.
- The member count is a vendor approximation.
- Approval timeline was not found.
- The Broker Reciprocity Website Requirements article was seen only as a search-result summary.
- The text of the RMLS EULA is linked but not reproduced in the notes.
- The list of fields required in LEA disclosures is not given in the notes.
- The notes on the Western MLSs record that searches for "NNRMLS" (Northern Nevada) returned NorthstarMLS documents; those were discarded and are not part of this sheet.

## Sources

- [NorthstarMLS Rules, "Effective 07/01/2026"](https://northstarmls.com/wp-content/uploads/2026/06/NorthstarMLS-Rules-2026.pdf)
- [NorthstarMLS Third Party Data Usage page](https://northstarmls.com/third-party-data-usage/)
- [NorthstarMLS fee page as cited in the data-access notes](https://northstarmls.com/?p=661)
- [NorthstarMLS IDX page](https://northstarmls.com/mls-tools/idx/)
- [Broker Reciprocity Website Requirements](https://resources.northstarmls.com/hc/en-us/articles/54550026491035-Broker-Reciprocity-Website-Requirements) (search-result summary; not opened)
- [MLS Grid IDX Rules, "Updated September 17, 2026"](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [RMLS EULA](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67822b8334ce98968d_RMLS%20EULA.pdf)
- [MLS Grid AI Use Addendum](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9a0a3923671b3ed1d9_MLS%20Grid%20AI%20Use%20Addendum.pdf)
- [MLS Grid home page, participating MLS list](https://www.mlsgrid.com/)
- [Showcase IDX NorthstarMLS coverage page](https://showcaseidx.com/mls-coverage/northstarmls-mlsnorthstar/) (third-party vendor; agent count only)
- [HousingWire, MLSs gear up for delayed marketing](https://www.housingwire.com/articles/mlss-gear-up-for-the-implementation-of-nars-delayed-marketing/)
