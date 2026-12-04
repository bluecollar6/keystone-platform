# Midwest Real Estate Data (MRED)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

MRED is governed by the shared MLS Grid rule set. Read [MLS Grid rules](../../national/mls-grid-rules.md) first; this sheet lists only what is local to MRED.

## Basics

- States/coverage: Illinois ("IL" on the MLS Grid participant list); the MLS Grid developer docs label the feed "mred (Chicago)".
- Members: approximately 47,478 agents. This is a third-party vendor's approximation (Showcase IDX coverage page), not an MLS-published figure.
- MLS system: Not found.
- Feed platform: MLS Grid.
- Rules document and date: MRED Rules and Regulations, "Revised 5/14/2026". The notes quote Section 32 (IDX) and Section 40.6.2 (data share) only. The shared rule set is the MLS Grid IDX Rules, "Updated September 17, 2026".
- State rules: [Illinois](../../states/illinois.md) and the [state table](../../states/state-requirements.md).
- Membership: MRED made Realtor-association membership optional in March 2026 (trade-press report).

## Vendor licensing and fees

- MRED's rules say IDX "shall be governed by the MLS Grid IDX Rules" (Section 32). The licensing process is the MLS Grid process; see [MLS Grid rules](../../national/mls-grid-rules.md).
- MRED's own vendor fee schedule: Not found. The data-access notes list MRED among the MLSs with no published vendor fee schedule found.
- A vendor (Showcase IDX) passes through $5 per month to each agent. The notes point out that this shows MRED charges the vendor something, but not how much.
- Approval timeline: Not found.

## Attribution

See MLS Grid rules; nothing local found in the notes. The notes state that the listing agent name is not in the general MLS Grid rule 22 and is required only for named MLSs, which do not include MRED.

## Disclaimer, copyright and logo

See MLS Grid rules for the shared disclaimer, source credit, logo and DMCA notice. One local wording difference: where listings are filtered, the MLS Grid rules give MRED its own sentence (rule 9):

> Some listings have been excluded from this website.

(The general MLS Grid wording is "Some IDX listings have been excluded from this website.")

## Refresh

See MLS Grid rules; nothing local found in the notes.

## Limits and prohibited fields

See MLS Grid rules; nothing local found in the notes.

## Sold and pending display

See MLS Grid rules; nothing local found in the notes. The notes list no MRED-specific sold or status exception in MLS Grid rule 27.

## Registration and VOW

See MLS Grid rules; nothing local found in the notes.

## Co-mingling, AI, photos and lead forms

- Data-share listings: under MRED's data-share Section 40.6.2, participants may not "use any portion of an Other MLS database on any IDX or Broker Reciprocity web site". Listings that reach MRED subscribers through a data share therefore may not appear on an MRED IDX site.
- Co-mingling source filter: MLS Grid rule 16 exempts data sourced from "Unlock MLS, MARIS MLS, Northstar MLS, NIRA MLS" from the user source-filter requirement. MRED is not in that exemption list as quoted in the notes, so the shared rule applies.
- AI: the MLS Grid AI Use Addendum applies. Notes inference: embedding listings into a vector index for semantic search would breach the addendum's ban on persistent embeddings unless the MLS approves in writing; per-query AI ranking over live data is the permitted pattern. The notes name MRED among the MLSs this affects.
- Photos: MRED has photo-submission rules that the notes did not examine for watermark terms.
- Lead forms: See MLS Grid rules; nothing local found in the notes.

## Unusual rules

- The ban on showing data-share ("Other MLS") listings on IDX sites (Section 40.6.2) is local to MRED.
- Reported, not rule text: a MRED and NoCoast MLS data share was announced (headline-level snippet only). In April 2026 MRED and Compass announced a partnership to take MRED's Private Listing Network national. Zillow sued MRED and Compass on 12 May 2026; in September 2026 the court dissolved the order that had kept Zillow's MRED feed on. These items affect which listings reach an IDX feed, and the notes did not establish how Private Listing Network listings are treated in MRED's IDX feed.

## Site configuration checklist

- Apply the full MLS Grid configuration profile (see [MLS Grid rules](../../national/mls-grid-rules.md)).
- If the site filters MRED listings by objective criteria, show the MRED wording "Some listings have been excluded from this website."
- Exclude any listing that originates from another MLS through an MRED data share from the IDX display.
- Keep MRED listing data out of persistent embeddings, retrieval indices and model training unless MRED gives written approval.
- Apply the Illinois advertising rules in [Illinois](../../states/illinois.md).

## Source depth and gaps

Source depth: rule text read. The shared MLS Grid IDX Rules were read, and two MRED rule sections (32 and 40.6.2) are quoted. The rest of the MRED rulebook was not summarised in the notes.

Gaps:

- MRED's MLS-level vendor fee inside MLS Grid was not found.
- MLS system vendor was not found.
- The member count is a vendor approximation.
- MRED's photo-submission rules were not examined for watermark terms.
- Treatment of Private Listing Network listings in IDX and VOW feeds was not established.
- Approval timeline was not found.

## Sources

- [MLS Grid IDX Rules, "Updated September 17, 2026"](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74e67ce009865c8680501_MLS%20Grid%20IDX%20Rules.pdf)
- [MLS Grid AI Use Addendum](https://cdn.prod.website-files.com/6af63af5bf7db619fd0c63e9/6af74f9a0a3923671b3ed1d9_MLS%20Grid%20AI%20Use%20Addendum.pdf)
- [MLS Grid home page, participating MLS list](https://www.mlsgrid.com/)
- [MLS Grid docs](https://docs.mlsgrid.com/llms-full.txt)
- [MRED Rules and Regulations](https://www.mredllc.com/comms/resources/MREDRulesAndRegulations.pdf)
- [Showcase IDX MRED coverage page](https://showcaseidx.com/mls-coverage/midwest-real-estate-data-mred/) (third-party vendor; agent count and pass-through fee only)
- [The Real Deal, 17 Mar 2026](https://therealdeal.com/chicago/2026/03/17/chicago-mls-drops-mandatory-realtor-membership)
- [Real Estate News, 18 Mar 2026](https://www.realestatenews.com/2026/03/18/mred-mls-moves-to-make-association-membership-optional)
- [HousingWire, Zillow, MRED and Compass lawsuit](https://www.housingwire.com/articles/zillow-mred-compass-lawsuit/)
- [Zillow, Zillow sues MRED and Compass](https://www.zillow.com/news/zillow-sues-mred-compass/)
- [Insurance Journal, 17 Sep 2026](https://www.insurancejournal.com/news/midwest/2026/09/17/885491.htm)
- [HousingWire, MRED and NoCoast](https://www.housingwire.com/articles/mred-nocoast-mls-partner-to-expand-midwest-market-access/) (snippet, headline only)
