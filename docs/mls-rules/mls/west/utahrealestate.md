# UtahRealEstate.com (WFRMLS)

Research notes dated December 2026. The MLS's current rules document and licence agreement govern. See [README](../../README.md).

## Basics

- States and coverage: Utah (from the MLS's name). Detailed coverage: Not found.
- Members: Not found
- MLS system: Not found
- Feed platform: Direct. "As of November 1, 2019, access to MLS data from UtahRealEstate.com is only available via our application programming interface ('API')"; legacy RETS is only for existing licensees (search snippet; the vendor FAQ returned HTTP 403 when fetched). Licensing runs through the vendor portal at vendor.utahrealestate.com. The data-access notes list UtahRealEstate.com as a founding member of MLS Aligned (2018 press release, snippet); whether MLS Aligned is still active was not established.
- Rules document and date: "Rules and Regulations Reference Guide", revised February 11, 2026. This is a summary, not the rules themselves; the rule text (section 18) was not read. A Fine Policy effective October 17, 2025 exists (not read).
- Support phone: 801-676-5400 (search snippet).
- State rules: see [state requirements](../../states/state-requirements.md). The Utah row there rests on the 2017 baseline only. The state-law notes say Utah is named as a non-disclosure state by some sources only, and advise flagging it "check locally".

## Vendor licensing and fees

- "An 'approved IDX vendor' refers to a third-party company/vendor that has a licensing agreement with UtahRealEstate.com that allows the vendor to provide IDX Products to brokers and agents who are members". The company actually accessing the data must hold the licensing agreement. Syndication (a third-party search site) needs its own separate licence. Use must be exclusively for products for member brokers, agents and appraisers (search snippets; FAQ 403 on fetch).
- Fee: "UtahRealEstate.com charges a one-time $50 registration fee for all new IDX subscriptions"; the member can later change domain or vendor without further MLS fees (search snippet, page not opened).
- Vendor-side licence fees, timeline and live-site review: Not found.

## Attribution

- "Attribution to the listing brokerage must be given on all listings displays on websites which advertise using IDX [Rule 18.2.12]" (Reference Guide).
- Placement and size wording: Not found.

## Disclaimer, copyright and logo

- "IDX websites are required to contain certain disclosures ... [Rules 18.2.7, 18.3.7, 18.3.8]"; the exact wording is not in the guide.
- For statistics and advertising claims (rule 13.1, not the IDX disclaimer) the guide gives:

> "Based on information from UtahRealEstate.com for the period [Insert Date] through [Insert Date]."

- IDX disclaimer wording, copyright wording and logo: Not found.

## Refresh

"IDX websites must automatically be refreshed, at a minimum, every 12 hours [Rule 18.2.5]" (Reference Guide).

## Limits and prohibited fields

- "If DelayedMarketingYN = True, then the listing CANNOT be displayed on IDX or Syndication websites (but can still be displayed on VOW websites)" (search snippet, page not opened).
- The 2026 guide confirms delayed-marketing listings "will not be visible on UtahRealEstate.com, any broker or agent Internet Data Exchange ('IDX') websites, or any syndication websites".
- Maximum results and other prohibited fields: Not found.
- Notes inference: the feed filter for Utah must exclude DelayedMarketingYN = true from IDX queries.

## Sold and pending display

Not found

## Registration and VOW

- VOW sites may show delayed-marketing listings that IDX sites may not.
- Other VOW rules: Not found.

## Co-mingling, AI, photos and lead forms

- Framing: "Vendor shall include code provided by UtahRealEstate that will automatically prohibit a Licensed Listing from being framed by an unapproved website." (search snippet; FAQ 403 on fetch).
- Co-mingling, indexing, AI/AVM, photos and lead forms: Not found.

## Unusual rules

- IDX registration is tracked per subscription and domain inside the member's MLS account, with the member (not only the vendor) registering the site (search snippet).
- The "Active – No Show" status and the DelayedMarketingYN flag are local constructs that affect IDX visibility.

## Site configuration checklist

- Give attribution to the listing brokerage on every listing display.
- Refresh automatically at least every 12 hours.
- Exclude listings with DelayedMarketingYN = true from IDX queries and public display (they may appear on a VOW).
- Include the anti-framing code supplied by UtahRealEstate.com (snippet-level source; confirm in the licensing agreement).
- Have each member register the IDX subscription and domain in their MLS account before launch.
- The required disclosures under rules 18.2.7, 18.3.7 and 18.3.8 must be added once their wording is obtained; it is not in the notes.

## Source depth and gaps

Source depth: thin.

- The full Rules section 18, the licensing agreement text, vendor licence fees and disclaimer wording were not obtained; the vendor portal blocks automated fetches.
- The Fine Policy (effective October 17, 2025) was not read.
- Coverage and member count were not found.

## Sources

- [UtahRealEstate vendor FAQ](https://vendor.utahrealestate.com/faq) (search snippet; HTTP 403 on fetch)
- [vendor.utahrealestate.com](https://vendor.utahrealestate.com)
- [URE Rules and Regulations Reference Guide, effective 02-11-26](https://help.utahrealestate.com/wp-content/uploads/2026/02/URE-Rules-and-Regulations-Reference-Guide-Effective-02-11-26.pdf)
- [URE Fine Policy, effective 10-17-25](https://help.utahrealestate.com/wp-content/uploads/2025/10/URE-Fine-Policy-Effective-10-17-25.pdf) (not read)
- [URE help](https://help.utahrealestate.com/?p=2245) (search snippet, page not opened)
- [Setting Up Your IDX Subscription](https://wfrmls-training.s3.amazonaws.com/Setting-Up-Your-IDX-Subscription.pdf)
- [URE Web API: internet visibility](https://vendor.utahrealestate.com/webapi/internet_visibility) (search snippet, page not opened)
- [PRWeb 2018: MLS Aligned](https://www.prweb.com/releases/mls_aligned_five_leading_mlss_launch_a_single_platform_to_solve_data_problems_in_the_real_estate_industry/prweb15770806.htm) (snippet; cited in the data-access notes)
