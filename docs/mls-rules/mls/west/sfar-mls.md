# San Francisco Association of REALTORS MLS (SFARMLS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States and coverage: Not found. The association's name places it in San Francisco.
- Members: Not found
- MLS system: Not found
- Feed platform: Unknown. The feed is described as a "WebAPI data feed"; the platform behind it is not named (search snippet; the article itself returned HTTP 404 when fetched).
- Rules document and date: Not found. The source used is the SFAR help-centre folder "Data Feeds (IDX) and MLS Data"; the SFAR MLS Rules and Regulations (IDX section) were not read.
- State rules: see [state requirements](../../states/state-requirements.md) and [California](../../states/california.md).

## Vendor licensing and fees

- The application starts with an onboarding form and a "New Data License Application Questionnaire" (search snippet; the article returned HTTP 404 when fetched).
- Contact for eligibility and compliance: resfar@sfrealtors.com (search snippet, page not opened).
- SFAR describes three licence models: IDX, VOW and BBO.
- Fees, agreement names, timeline and compliance review: Not found.

## Attribution

- For VOW, the licence-models article says email and telephone are displayed for listing attribution.
- IDX attribution wording: Not found.

## Disclaimer, copyright and logo

Not found

## Refresh

Not found

## Limits and prohibited fields

- IDX displays may show only listings marked for public display (IDX=YES). Confidential agent remarks and IDX=NO listings are VOW-only.
- Maximum results per search: Not found.

## Sold and pending display

- IDX statuses are Active and Sold, plus non-confidential Pending data. SFAR includes contingent and pending listings.
- Sold history in IDX goes back to January 1, 2012 for chartered (REALTOR) MLSs; the article says non-REALTOR MLSs usually go back 3 to 5 years.

## Registration and VOW

- VOW requires an established broker-consumer relationship. Registrants must agree to terms and a prominently displayed privacy policy that prohibits scraping and harvesting, supply valid identity data (name, email, password), and passwords expire after a set period.
- A listing set "Show to VOW = NO" is sent to no VOW sites.
- A broker or office that opts out of IDX cannot get an IDX feed but may still request a VOW feed, which cannot be used for public marketing.

## Co-mingling, AI, photos and lead forms

Not found

## Unusual rules

- SFARMLS's BBO (broker back office) feed contains all MLS data, not just the brokerage's own listings. Public display from a BBO feed follows IDX rules for IDX=YES listings and VOW rules for anything non-public.
- SFAR guidance says compensation values are included in feeds to IDX sites, brokerage systems and vendor products so public displays can show them (search snippet, page not opened). The notes flag that this conflicts with post-2024 practice at most MLSs and should be re-checked against the SFAR article titled "Removal of compensation from MLS".
- Any public display, including IDX and VOW, triggers Clear Cooperation (CC 8.0), integrated into SFARMLS in 2020.
- Name collision warning from the notes: "SFAR" search results also return the Santa Fe Association of REALTORS (New Mexico). Its participant IDX form surfaced in results and must not be mixed up with San Francisco.

## Site configuration checklist

- Show on public IDX pages only listings flagged IDX=YES; keep confidential agent remarks and IDX=NO listings out of public display.
- Do not send listings flagged "Show to VOW = NO" to any VOW display.
- Gate any VOW display behind registration (name, email, password with expiry) with accepted terms and a prominently displayed privacy policy that prohibits scraping and harvesting.
- Do not display compensation values until the conflict between the two SFAR articles is resolved with SFAR.
- Attribution, disclaimer, refresh and results-limit settings cannot be configured from these notes.

## Source depth and gaps

Source depth: thin.

- The SFAR MLS Rules and Regulations (IDX section) were not read.
- Fees were not found.
- The compensation-field position is contradictory between two SFAR article titles and needs a direct read.
- Exact disclaimer text and display rules were not found.

## Sources

- [SFAR help centre: Data Feeds (IDX) and MLS Data](https://sfar.freshdesk.com/support/solutions/folders/69000638373)
- [SFAR article: applying for a WebAPI data feed](https://sfar.freshdesk.com/support/solutions/articles/69000796165-applying-for-a-webapi-data-feed) (search snippet; HTTP 404 on fetch)
- [SFAR article: Removal of compensation from MLS](https://sfar.freshdesk.com/support/solutions/articles/69000855752-removal-of-compensation-from-mls) (search snippet, page not opened)
- [SFAR licence models article](https://sfar.freshdesk.com/support/solutions/articles/69000869923)
- [SFAR article on compensation values in feeds](https://sfar.freshdesk.com/support/solutions/articles/69000803895) (search snippet, page not opened)
- [Santa Fe form](https://torchx.com/wp-content/uploads/2020/04/NM-SFARMLS.pdf) (a different organisation; listed only as a name-collision warning)
