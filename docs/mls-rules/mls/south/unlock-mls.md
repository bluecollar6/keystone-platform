# Unlock MLS (ACTRIS, Austin)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

Unlock MLS is governed by the shared MLS Grid rule set. Read [MLS Grid rules](../../national/mls-grid-rules.md) first; this sheet lists only what is local to Unlock.

## Basics

- States/coverage: Texas (Austin). Jurisdiction: 18 Central Texas counties.
- Members: "over 14,000 real-estate professionals" (vendor-reported, Showcase IDX).
- MLS system: Not found.
- Feed platform: MLS Grid, Trestle and Bridge. "All platforms offer IDX, VOW, and Back Office feeds." MLS Grid is the administrative layer for every feed: "Unlock MLS uses MLS Grid as an administrative tool, so even if you're... signing up for a Trestle or Bridge feed, you will still need to sign up with MLS Grid". The MLS Grid system code is "actris" and local fields carry the `ACT_` prefix.
- Rules document and date: MLS Grid IDX Rules, "Updated September 17, 2026". Unlock's own rules document and its date were not opened.
- State rules: see [Texas](../../states/texas.md) and the [state table](../../states/state-requirements.md).

## Vendor licensing and fees

- "a company must have at least one active Unlock MLS subscriber ready to sign up".
- The vendor registers on MLS Grid, then picks MLS Grid, Trestle or Bridge delivery; "staff will reach out to verify your application and provide more information, including pricing". Pricing is disclosed only after staff verify the application. Contact: mlsdata@unlockmls.com.
- Pricing: not published. Fee schedule: Not found.
- Vendor pass-through to the agent: $5/month (Showcase IDX). This is the IDX vendor's pass-through, not Unlock's vendor fee.
- Participant tiers (reported by HousingWire, 20 Aug 2026): Unlock created three participant tiers. From 15 Sep 2026 a "Platform Brokerage" (takes a feed but earns most revenue other than by representing consumers, or uses data beyond recognized purposes) must commercially license the feed and pay a fee. "Direct Services" brokerages may use feed data for purposes such as CMAs and back-office systems. Most brokerages take no feed of others' listings at all.
- Notes inference: a SaaS vendor serving real brokerages is a designee of Direct Services brokers, but tenants who are referral-model or portal-like could push fees up.
- Approval timeline: Not found.

## Attribution

See MLS Grid rules; nothing local found in the notes.

## Disclaimer, copyright and logo

See MLS Grid rules; nothing local found in the notes. The source line names the applicable MLS, following the MLS Grid example:

> Listings courtesy of APPLICABLE MLS as distributed by MLS GRID

## Refresh

See MLS Grid rules; nothing local found in the notes.

## Limits and prohibited fields

See MLS Grid rules; nothing local found in the notes. The local closed-listing restriction is under "Sold and pending display".

## Sold and pending display

MLS Grid IDX Rules, Rule 27 (17 Sept 2026 text), Unlock-only carve-out:

> For Unlock Participants only: On Closed listings, Member Participants may not display the sale price or photographs other than the primary photograph as designated in the data feed.

Notes inference: Unlock's closed-listing photo restriction means sold-listing pages need a single-photo template.

## Registration and VOW

See MLS Grid rules; nothing local found in the notes.

## Co-mingling, AI, photos and lead forms

- Co-mingling: the MLS Grid Rule 16 requirement that a mixed search let the user filter results by source "does not apply to data sourced from Unlock MLS, MARIS MLS, Northstar MLS, NIRA MLS".
- HAR-Unlock data share: shared listings "will not be included in any data feeds (IDX, VOW, syndication portals, etc.)".
- Photos on closed listings: primary photograph only (see "Sold and pending display").
- AI: see the AI Use Addendum in [MLS Grid rules](../../national/mls-grid-rules.md); nothing local found in the notes.
- Lead forms: See MLS Grid rules; nothing local found in the notes.

## Unusual rules

- No sale price and no photographs other than the primary photograph on closed listings (Unlock-only clause in the MLS Grid rules).
- Every feed, including Trestle and Bridge feeds, is administered through MLS Grid.
- "Platform Brokerage" commercial licensing tier from 15 Sep 2026 (reported).
- "Flex Listing" lets listings be privately marketed inside the MLS without accruing days on market (reported by RISMedia, 7 Oct 2026). Whether Flex Listings appear in IDX feeds is not stated in the notes.
- Off-MLS marketing rule: a $100 fine, rising to $500. Unlock refused Compass's demand to stop enforcing off-MLS marketing rules on 6 Oct 2026 (reported).

## Site configuration checklist

- Apply the full MLS Grid profile in [MLS Grid rules](../../national/mls-grid-rules.md).
- On closed listings, hide the sale price.
- On closed listings, show only the primary photograph as designated in the data feed.
- The MLS Grid source-filter requirement for mixed searches does not apply to Unlock-sourced data.
- Do not expect HAR data-share listings in the feed, and do not add them from another source.
- Have at least one active Unlock subscriber ready to sign before applying, and register on MLS Grid even if delivery is by Trestle or Bridge.
- Strip the `ACT_` prefix from keys for display and re-add it for queries.
- Apply the Texas home-page links in [Texas](../../states/texas.md).

## Source depth and gaps

Source depth: rule text read (MLS Grid IDX Rules; Unlock's own rules document was not opened).

- Unlock's fee schedule was not found; pricing is given only after application.
- The approval timeline was not found.
- Unlock's own rules document and its date were not opened.
- The MLS system vendor was not found.
- The tier, Flex Listing and fine details come from trade press reports, not Unlock documents.
- The notes cite two URLs for the Unlock data licensing page (unlockmls.com and abor.com); both are listed below.

## Sources

- [MLS Grid IDX Rules, Sept 17 2026](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [Unlock MLS Data Licensing](https://abor.com/unlockmls/data-licensing)
- [Unlock MLS data licensing](https://www.unlockmls.com/data-licensing)
- [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- [HAR/Unlock data share page](https://cms.har.com/abor)
- [Showcase IDX](https://showcaseidx.com/mls-coverage/austin-central-texas-realty-information-service-actris/) (vendor-reported)
- [HousingWire, 20 Aug 2026](https://www.housingwire.com/articles/unlock-mls-data-licensing/) (trade press)
- [RISMedia, 7 Oct 2026](https://www.rismedia.com/2026/10/07/another-mls-defies-compass-brokerage-privately-endorsed-rules/) (trade press)
