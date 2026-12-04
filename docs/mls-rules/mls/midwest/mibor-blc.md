# MIBOR Broker Listing Cooperative (MIBOR BLC)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

MIBOR BLC is governed by the shared MLS Grid rule set. Read [MLS Grid rules](../../national/mls-grid-rules.md) first; this sheet lists only what is local to MIBOR.

## Basics

- States/coverage: Indiana ("IN" on the MLS Grid participant list); the MLS Grid developer docs label the feed "mibor (Indianapolis)".
- Members: approximately 11,171 agents. This is a third-party vendor's approximation (Showcase IDX coverage page), not an MLS-published figure.
- MLS system: Not found.
- Feed platform: MLS Grid. The API feed is "available through our partnership with MLS Grid".
- Rules document and date: BLC Rules & Regulations (file dated 01/30/2026). The shared rule set is the MLS Grid IDX Rules, "Updated September 17, 2026".
- State rules: see the Indiana row of the [state table](../../states/state-requirements.md). The notes did not verify a current Indiana advertising rule.

## Vendor licensing and fees

- The licence request goes to the BLC for approval, "which may take up to five business days for processing for new vendors. Once an account is established, subsequent subdomain licenses are approved within two business days".
- Broker-only data (a broker's own listings) is free.
- MIBOR's vendor fee: Not found.
- A vendor (Showcase IDX) passes through $5 per month to each agent. The notes point out that this shows the MLS charges the vendor something, but not how much.

## Attribution

See MLS Grid rules for the shared attribution rule. Local addition from the MIBOR data licensing page:

- Licensee displays "must include the Participant's company name or logo in compliance with Indiana license law requirement".

## Disclaimer, copyright and logo

See MLS Grid rules; nothing local found in the notes.

## Refresh

See MLS Grid rules; nothing local found in the notes.

## Limits and prohibited fields

- "Only those data fields available on the Consumer Full Detail report may be included" (MIBOR data licensing page).
- Otherwise see MLS Grid rules.

## Sold and pending display

- The feed offers "sold listing data starting from January 1, 2012" (BLC Rules & Regulations).
- MIBOR reports total sales price "as disclosed on the Sales Disclosure" form (BLC Rules & Regulations).
- Otherwise see MLS Grid rules. The notes list no MIBOR-specific status exception.

## Registration and VOW

See MLS Grid rules; nothing local found in the notes.

## Co-mingling, AI, photos and lead forms

- Wording: MLS Grid rule 32 says sites shall not say consumers may "search the MLS" / "search the BLC". The "BLC" wording is relevant to MIBOR.
- AI: the MLS Grid AI Use Addendum applies. Notes inference: embedding listings into a vector index for semantic search would breach the addendum's ban on persistent embeddings unless the MLS approves in writing. The notes name MIBOR among the MLSs this affects.
- Co-mingling, photos and lead forms: See MLS Grid rules; nothing local found in the notes.

## Unusual rules

- Each subdomain is licensed separately ("subsequent subdomain licenses are approved within two business days"), which matters for a platform that gives each agent a subdomain.
- Reported, not rule text: a Stellar MLS and MIBOR data share was reported in November 2026 (headline-level snippet only). The notes did not establish whether shared listings carry IDX display rights.

## Site configuration checklist

- Apply the full MLS Grid configuration profile (see [MLS Grid rules](../../national/mls-grid-rules.md)).
- Show the participant's company name or logo on every display.
- Limit displayed fields to those on MIBOR's Consumer Full Detail report.
- Do not say consumers can "search the BLC" or "search the MLS".
- Request a licence for each agent subdomain and wait for approval before it goes live.
- Keep MIBOR data out of persistent embeddings, retrieval indices and model training unless written approval is given.

## Source depth and gaps

Source depth: rule text read. The shared MLS Grid IDX Rules, the MIBOR data licensing page and the BLC Rules & Regulations (01/30/2026) were read.

Gaps:

- MIBOR's MLS-level vendor fee inside MLS Grid was not found.
- MLS system vendor was not found.
- The member count is a vendor approximation.
- The list of fields on the Consumer Full Detail report is not given in the notes.
- Indiana's advertising rule was not verified in the state-law notes.

## Sources

- [MIBOR BLC Data Licensing page](https://www.mibor.com/join-mibor/broker-listings-cooperative/data-licensing/)
- [BLC Rules & Regulations (file dated 01/30/2026)](https://www.mibor.com/wp-content/uploads/2026/01/BLC_Rules_and_Regulations_01302026.pdf)
- [MLS Grid IDX Rules, "Updated September 17, 2026"](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [MLS Grid AI Use Addendum](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9a0a3923671b3ed1d9_MLS%20Grid%20AI%20Use%20Addendum.pdf)
- [MLS Grid home page, participating MLS list](https://www.mlsgrid.com/)
- [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- [Showcase IDX MIBOR coverage page](https://showcaseidx.com/mls-coverage/mibor-service-corporation-mibor/) (third-party vendor; agent count and pass-through fee only)
- [Real Estate News, Nov 2026, Stellar and MIBOR share data](https://www.realestatenews.com/2026/11/05/redistribute-expands-broker-access-stellar-mibor-share-data) (snippet, headline only)
