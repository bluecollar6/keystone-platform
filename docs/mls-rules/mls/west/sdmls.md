# San Diego MLS (SDMLS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States and coverage: Not found. The MLS's name places it in San Diego.
- Members: Not found
- MLS system: Not found
- Feed platform: "Direct access via MLS Router API (RESO Data Dictionary 2.0 format)" (SDMLS support article). The notes do not say who operates the MLS Router API. The data-access notes separately describe a Realtyna product called "MLS Router"; the notes do not state whether it is the same thing.
- Rules document and date: Not read. The SDMLS rules page lists a 2026 rules summary, a Data Use Policy and a Schedule of Fines (search snippet, page not opened).
- State rules: see [state requirements](../../states/state-requirements.md) and [California](../../states/california.md).

## Vendor licensing and fees

- Step 1: "Brokers and agents must work with a licensed IDX provider approved by SDMLS" (approved vendor list linked).
- Step 2: complete the Participant Data License agreement; "Processing Time: Up to 2 business days".
- Step 3: the vendor does API integration, website display setup and "Compliance Verification – Ensuring IDX rules are met".
- Step 4: go live.
- Agreement types: Participant Data License Agreement (IDX/VOW); Broker Data Access Agreement (VOW and back-office). A "Master Data Access Agreement" online form also exists (search snippet, page not opened).
- Fees conflict between sources. SDMLS's member IDX page lists a $25 processing fee to San Diego MLS plus the third-party vendor's own fee (search snippet; the page returned HTTP 404 when fetched). A vendor page states the subscriber's share of an SDMLS data-feed fee is $10 per month (search snippet, page not opened, undated).
- Contact given by SDMLS for fees: idx@sdmls.com (search snippet).
- Notes inference: because SDMLS requires an approved vendor, a platform would need to get onto the SDMLS approved vendor list before any agent client can file the Participant Data License.

## Attribution

Not found

## Disclaimer, copyright and logo

- SDMLS's checklist requires the home page to carry the SDMLS public disclaimer and a notice that the information is derived from SDMLS's IDX service, and states that:

> "redistribution or copying of this information, any photographs or video tours is strictly prohibited"

- This comes from a search snippet; the page returned HTTP 404 when fetched, so the exact disclaimer text was not captured.
- Copyright wording and logo: Not found.

## Refresh

Not found

## Limits and prohibited fields

Not found

## Sold and pending display

Not found

## Registration and VOW

- VOW "allow[s] users to access more MLS data after registering on an agent's website" and needs a Broker Data Access Agreement.

## Co-mingling, AI, photos and lead forms

- Photos and video: redistribution or copying is prohibited (see Disclaimer, copyright and logo).
- Co-mingling, framing, indexing, AI/AVM and lead forms: Not found.

## Unusual rules

- The broker's and agents' California DRE licence numbers must appear on the site (search snippet; page 404 on fetch).
- Agents on the reciprocal network cannot obtain the feed unless they become a full SDMLS subscriber (search snippet).
- A vendor-hosted broker agreement still references 2012 rules and the former Sandicor system and should be treated as obsolete.

## Site configuration checklist

- Put the SDMLS public disclaimer on the home page, with a notice that the information is derived from SDMLS's IDX service and that redistribution or copying of the information, photographs or video tours is strictly prohibited. The exact disclaimer text must be obtained from SDMLS (not captured in the notes).
- Display the broker's and the agent's California DRE licence numbers on the site (snippet-level source; confirm with SDMLS).
- Hold activation until the platform is on the SDMLS approved vendor list and the client's Participant Data License has been processed.
- Gate VOW data behind registration and a Broker Data Access Agreement.
- Attribution, refresh, limits and sold rules cannot be configured from these notes.

## Source depth and gaps

Source depth: thin.

- The "IDX Rules & Compliance" PDF and the 2026 rules were not read.
- Exact disclaimer wording, attribution, refresh, sold-data rules and current fees remain unconfirmed.
- Fee figures conflict between sources ($25 processing fee against $10 per month pass-through).
- Coverage, member count and system vendor were not found.

## Sources

- [SDMLS support: types of data access and how to apply](https://support.sdmls.com/support/solutions/articles/150000215163-types-of-data-access-and-how-to-apply)
- [SDMLS Rules and Regulations page](https://support.sdmls.com/support/solutions/articles/150000225558-rules-and-regulations) (search snippet, page not opened)
- [Jotform: Master Data Access Agreement](https://form.jotform.com/261817640472055) (search snippet, page not opened)
- [SDMLS IDX page](https://sdmls.com/members/idx-rets-vow.html) (search snippet; HTTP 404 on fetch)
- [Showcase IDX SDMLS page](https://showcaseidx.com/mls-coverage/san-diego-mls-sdmls/) (search snippet, page not opened, undated)
- [SDMLS data access requirements](https://sdmls.com/data-access/requirements.html) (search snippet; HTTP 404 on fetch)
- [Old Sandicor agreement](https://torchx.com/wp-content/uploads/2020/04/CA-SANDICOR-broker.pdf) (obsolete)
