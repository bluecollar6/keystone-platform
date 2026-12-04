# MLS Now (MLS Now / YES-MLS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States/coverage: Not found. The notes do not state the state or metro area.
- Members: Not found.
- MLS system: Not found.
- Feed platform: Not found. MLS Now is not on the MLS Grid participant list.
- Rules document and date: MLS Now Rules and Regulations, "Effective [050426]" (adopted 2026), that is, effective May 4, 2026. Display rules are in Section 9; data-use rules in Section 7.
- State rules: [state table](../../states/state-requirements.md). No state is linked because the notes do not give one.

## Vendor licensing and fees

- "Operators and vendors must execute MLS Now's standard data license".
- Fees "are established by the MLS Now Board and published in fee schedules". Amounts: Not found.
- Agent sites need a broker-signed IDX application.
- MLS Now "may require implementation of monitoring code ... and may audit displays".
- Approval timeline: Not found.

## Attribution

- Rule 9.5.1:

> Each listing display must be clear so that a reasonable consumer understands: (a) the identity of the listing broker; (b) the identity of the advertising broker; and (c) the listing broker's email or phone (or agent's if supplied)

- The host brokerage name must appear "on every page where listings are displayed" (9.4.4).
- Type-size rule: Not found.

## Disclaimer, copyright and logo

- Rule 9.5.2 requires the site to disclose:

> (a) the information is for consumers' personal, non-commercial use; (b) it may not be used for any purpose other than to identify prospective properties for purchase or lease; (c) data is deemed reliable but not guaranteed; and (d) properties may no longer be available

- Statistical claims need this line (7.4):

> Based on information from MLS Now for the period (date) through (date).

- Copyright wording, logo and last-updated timestamp: Not found.

## Refresh

"IDX and VOW displays must refresh at least as frequently as daily." (9.9.1). The notes single this out as an exception to the usual 12-hour rule.

## Limits and prohibited fields

- "not more than 500 current listings and not more than 500 sold listings in response to any inquiry" (9.10.3).
- Feeds exclude "showing instructions, security information, broker-only remarks" (9.2).
- Compensation (9.6.2): "Do not display or facilitate broker-to-broker, broker-to-agent, or blanket offers of compensation. Display of seller-paid concessions entered in designated concessions fields is permitted".

## Sold and pending display

- The per-inquiry cap of 500 sold listings applies (9.10.3).
- VOW may not show "Expired or withdrawn listings" (9.14.4).
- VOW may not show "Sales price on sold data if the actual sales price of completed transactions is not accessible from public records" (9.14).
- IDX sold and pending status rules beyond the cap: Not found.

## Registration and VOW

- VOW users need a broker-consumer relationship, a valid email and name, and a unique login (9.14).
- VOW operators must use "rate limiting, bot detection, and secure transport (HTTPS)" (9.14).
- No registration requirement for IDX display was found.

## Co-mingling, AI, photos and lead forms

- Co-mingling (9.10): "clearly identify the source for each listing" and "Sites must provide a filter that allows users to limit to MLS Now listings or MLS-sourced listings".
- Framing: "Do not frame other Participants' IDX displays without permission".
- Scraping: operators must take "commercially reasonable steps to prohibit and impede scraping".
- "MLS" wording: "Do not misrepresent the display as 'the MLS'".
- AI and third-party transfers (7.3): information "may not be transferred to any third party (including software vendors or online AI tools) without a separate license agreement".
- AVM and third-party comments: the seller opt-out applies (9.9.3).
- Modification (9.7): only resizing or reformatting, correcting manifest technical errors, or adding permitted badges is allowed.
- Reuse of content (7.5): reuse of "photos, narratives, floorplans" from a prior listing is barred without the rights owner's permission.
- Lead forms (9.12.1): "Lead forms must not misrepresent the identity of the operator and must not route leads in a manner that implies the advertising broker is the listing broker". Paid advertising must not "obscure required attribution".

## Unusual rules

- A mandatory source filter when listings from several sources are mixed.
- An explicit lead-form rule on operator identity and lead routing.
- An explicit ban on sending data to "online AI tools" without a separate licence.
- Seller-paid concessions may be displayed while offers of compensation may not.
- Daily refresh rather than 12 hours.
- Technical VOW requirements: rate limiting, bot detection and HTTPS.

## Site configuration checklist

- Refresh at least daily (the platform's 12-hour default satisfies this).
- On each listing make clear who the listing broker is, who the advertising (host) broker is, and the listing broker's email or phone, or the agent's if supplied.
- Show the host brokerage name on every page where listings are displayed.
- Show the four-point notice: personal non-commercial use; only to identify prospective properties for purchase or lease; deemed reliable but not guaranteed; properties may no longer be available.
- Return no more than 500 current and 500 sold listings per inquiry.
- Where MLS Now listings are mixed with other sources, label the source on each listing and provide a filter that limits results to MLS Now or MLS-sourced listings.
- Do not display or filter on offers of compensation; seller-paid concessions from the designated fields may be shown.
- Word lead forms so they name the operator and do not imply the host broker is the listing broker; keep ads from obscuring attribution.
- Do not describe the search as "the MLS".
- Do not send MLS Now data to any third-party software vendor or online AI tool without a separate licence agreement.
- Do not alter listing data beyond resizing, reformatting, fixing manifest technical errors or adding permitted badges.
- Support a per-listing switch that turns off AVMs and third-party comments.
- Add any monitoring code MLS Now requires.
- For a VOW: require name, valid email and unique login; apply rate limiting, bot detection and HTTPS; hide expired and withdrawn listings; hide sold price where it is not in public records.

## Source depth and gaps

Source depth: rule text read. The MLS Now Rules and Regulations effective May 4, 2026 were read.

Gaps:

- State, coverage area, member count, MLS system and feed platform were not found.
- Fee amounts and approval timeline were not found.
- Copyright wording and logo requirements were not found.
- IDX sold and pending status rules beyond the per-inquiry cap were not found.
- The relationship between the "MLS Now" and "YES-MLS" names is not explained in the notes.

## Sources

- [MLS Now Rules and Regulations, "Effective [050426]" (adopted 2026)](https://mlsnow.com/wp-content/uploads/2026/04/MLS-Now-Rules-and-Regulations-Adopted-2026.pdf)
- [MLS Grid home page, participating MLS list](https://www.mlsgrid.com/) (MLS Now is not on it)
