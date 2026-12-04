# MLS and state rules reference

This folder answers one question for a developer: what must an agent's IDX property-search site show or do for an agent in MLS X, state Y. It restates existing research notes as one rule sheet per MLS, one table of state requirements, and three national background pages. It is meant to be turned into per-MLS and per-state configuration later.

## Read this first

- **Research date: December 2026** (the notes are dated 3 December 2026). Nothing here was checked after that date.
- **These are research notes, not legal advice and not the rules themselves.** Each MLS's current rules document and its data licence agreement govern. State rules must be checked against each regulator's current text. Read the source document before shipping configuration for any MLS or state.
- The launch market is Southwest Florida. Start with [FGCMLS](mls/florida/fgcmls.md), then [NABOR / SWFLA MLS](mls/florida/nabor-swfla-mls.md) and [Florida](states/florida.md).
- Nothing in an MLS file was filled in from the NAR model rule or from general knowledge. Where the research found nothing, the file says "Not found". "Not found" means the researcher did not find the item in a source they could open. It does not mean the MLS has no rule.
- Many figures come from vendor pages or search-result summaries. The files keep those caveats ("vendor-reported", "search snippet, page not opened", "estimate"). Treat them as leads to verify.

## Folder layout

| Path | Contents |
|---|---|
| [report.md](report.md) | Start here for the overview: how MLS policy affects the product, where the advantages are, how to reach most US MLSs and at what cost, and what the codebase must change per MLS and per state. |
| [research-notes/](research-notes/) | The six raw research notes files that the report and every rule sheet were built from. |
| [national/nar-idx-vow-policy.md](national/nar-idx-vow-policy.md) | NAR model IDX, VOW and back-office rules (2023 text), the 2024 settlement effects, Clear Cooperation and delayed-marketing listings, the November 2026 local data-feed policy. Background only; local rules govern. |
| [national/mls-grid-rules.md](national/mls-grid-rules.md) | The shared MLS Grid rule set, AI Use Addendum, technical limits and member list. Fourteen MLS files point here. |
| [national/data-access-routes.md](national/data-access-routes.md) | Platforms, aggregators, white-label IDX, the fee table, cost estimates and suggested market order. |
| mls/florida, mls/south, mls/west, mls/northeast, mls/midwest | One rule sheet per MLS (86 files). |
| [states/state-requirements.md](states/state-requirements.md) | State-by-state table: advertising and brokerage-name rules, licence-number display, mandatory home-page links, non-disclosure status, buyer-agreement timing, texting rules, privacy law, each with its verification status. |
| states/*.md | Short files for states with confirmed site-affecting rules: [Texas](states/texas.md), [New York](states/new-york.md), [Florida](states/florida.md), [California](states/california.md), [Georgia](states/georgia.md), [Tennessee](states/tennessee.md), [New Jersey](states/new-jersey.md), [Oregon](states/oregon.md), [Illinois](states/illinois.md), [Washington](states/washington.md). |
| [gaps.md](gaps.md) | Everything not found, thin, conflicting or unread, grouped for a follow-up pass. |

## How to read a rule sheet

Every MLS file has the same headings in the same order.

| Heading | What it holds |
|---|---|
| Basics | Coverage, member count, MLS system, feed platform, the rules document and its date, links to state rules. |
| Vendor licensing and fees | Application steps, agreement names, published or reported fees, review and audit terms. |
| Attribution | What must identify the listing firm, agent and host brokerage, and where. |
| Disclaimer, copyright and logo | Required notices. Wording the notes quote exactly is in a blockquote and should be used verbatim. |
| Refresh | Maximum age of displayed data. |
| Limits and prohibited fields | Result caps, prohibited fields, seller opt-outs. |
| Sold and pending display | Which off-market statuses may be shown, sold price, sold photos, sold-data depth. |
| Registration and VOW | Whether IDX needs registration, and the VOW rules that were read. |
| Co-mingling, AI, photos and lead forms | Mixing sources, framing, indexing, AVMs, AI terms, photo rules, lead-form placement. |
| Unusual rules | Anything that departs from the common pattern. |
| Site configuration checklist | The concrete things the site must do for this MLS, derived only from the rules in that file. |
| Source depth and gaps | One of three depth labels (below) and what is still missing. |
| Sources | The URLs the notes cite for that MLS. |

Conventions:

- **Source depth** is one of: "rule text read" (the notes quote the MLS's own rules or policy document, or the MLS Grid rules that govern it), "thin" (only MLS web pages, vendor pages or search snippets; no display rule text), "not found" (no rules found, often only a vendor pass-through fee or nothing at all). "Rule text read" does not mean the whole rulebook was read. Each file says which document was read.
- **"Notes inference:"** marks the researcher's reading, not a rule.
- **MLS Grid MLSs** list only local differences and link to the shared rule set. Apply the shared rules plus the local items.
- **Vendor pass-through** figures (often from Showcase IDX) are what an IDX vendor charges an agent. They show that an MLS charges something, not how much it charges a vendor.
- For a given agent, combine three things: the MLS file, the state file or state table row, and (if applicable) the MLS Grid rules.

## What the rulebooks have in common, and where they differ

This summary is from the notes' own cross-MLS comparisons. It is not a substitute for the MLS files.

Common core across the rulebooks actually read: 12-hour refresh; listing firm name plus the listing broker's email or phone, at no smaller than the median listing-data type; the MLS named as source; a "personal non-commercial use / deemed reliable but not guaranteed" notice; no confidential or seller fields; seller opt-outs; AVM and comments switchable per listing; no duty to block search-engine indexing; a 500-or-50% minimum on results.

Differences that need per-MLS configuration (examples, see each file):

| Switch | Examples from the notes |
|---|---|
| Refresh other than 12 hours | MLS PIN (every 3 days); MLS Now ("at least as frequently as daily") |
| Mandatory logo or icon | NABOR (BR icons with pixel minimums); BeachesMLS (every listing); RMLS (every listing, including map pop-ups); MLS Grid (first page); Realcomp, West Penn, Cincinnati. MLS PIN forbids using its logo. |
| Timestamp required | HAR; MLS Grid; bridgeMLS/Bay East/CCAR; RMLS; HiCentral |
| Fixed attribution format or placement | CRMLS (adjacent to price, bed/bath, sq ft or photo; no "Courtesy of"); NWMLS (fixed "Listing Broker: ..." string beside the contact button); LVR; West Penn ("Courtesy of") |
| Listing agent name required | FGCMLS; bridgeMLS/Bay East/CCAR; CRMLS; NWMLS; MLS PIN; Columbus; Cincinnati; Des Moines. NABOR and West Penn bar agent fields. |
| Sold price or sold display restricted | HAR (price confidential, ranges only); Unlock (no sold price); SWMLS (reads as prohibiting sales price; to confirm); Columbus (sold prohibited in IDX) |
| Sold photos limited to the primary photo | Unlock; HiCentral; Realcomp (also pending); Garden State MLS; Bay East rule 11.5.3 (third-party sites) |
| Sold age limit | REcolorado (three years unless approved) |
| Results ceiling | MLS Grid and REcolorado (2,500 per search) |
| Host branding barred in listing body or card | NABOR; realMLS; Realcomp; Cincinnati; MLS Grid thumbnails |
| Advertising or co-branding on IDX pages barred | FGCMLS 18.3.16 |
| Forbidden phrases | "Search the MLS" and similar: NABOR, MLS Grid, Bright, REcolorado, MLS Now |
| Click-through licence before viewing | NorthstarMLS (each session) |
| Lead-form wording | CRMLS (name the responding agent); NWMLS; MLS Now |
| Brokerage name above the fold | ARMLS (every page, every screen size); RMLS |
| AI terms | MLS Grid AI Use Addendum; Bright; MLS Now; Metro MLS; Realtracs (standards unread) |
| DMCA notice block | MLS Grid; REcolorado |

Configuration fields the notes suggest a per-MLS record needs (notes inference): attribution template and label; whether agent name is required; attribution placement rule; disclaimer template with timestamp token; copyright template; logo asset and placement (page, listing, first page); allowed statuses and native status labels; sold display mode (full, no price, ranges-only, off); sold-photo limit; sold-age limit; results cap; thumbnail definition (2 lines and 150 px, 5 lines, 8 criteria, or 200 characters); footer text blocks for search and detail pages; branding exclusion zone; forbidden phrases; source-filter requirement when co-mingling; DMCA block; lead-form wording rule; brokerage-name-above-the-fold rule; EULA gate; refresh interval.

## Index of MLSs

Feed platform is one of Trestle, Bridge, MLS Grid, Spark, direct or unknown, as the notes give it. "States" are as the notes give them; where the notes name no state the cell says so. Fees are vendor fees published by the MLS unless marked otherwise; see each file for caveats.

### Florida

| MLS | States | File | Feed platform | Published vendor fee | Source depth |
|---|---|---|---|---|---|
| Florida Gulf Coast MLS (FGCMLS), launch market | Florida | [mls/florida/fgcmls.md](mls/florida/fgcmls.md) | Trestle | Not published. One executed 2025 agreement shows an "IDX Plus" recurring fee of 2000.00, billing frequency unknown. | rule text read |
| NABOR / SWFLA MLS (Naples) | Florida | [mls/florida/nabor-swfla-mls.md](mls/florida/nabor-swfla-mls.md) | unknown (Bridge per vendor pages; not confirmed by NABOR) | Not published. Vendor-reported: $250 first-year annual fee plus $250 setup. | rule text read |
| Bonita Springs-Estero | Florida | [mls/florida/bonita-springs-estero.md](mls/florida/bonita-springs-estero.md) | unknown (Bridge per one vendor source) | Not found | not found |
| Marco Island | Florida | [mls/florida/marco-island.md](mls/florida/marco-island.md) | unknown | Not found | not found |
| Stellar MLS | Florida | [mls/florida/stellar-mls.md](mls/florida/stellar-mls.md) | MLS Grid (also Bridge) | Vendor product $7,500/year plus $2,500 per additional product; no fee listed for IDX itself | rule text read |
| Miami REALTORS / MIAMI MLS | Florida | [mls/florida/miami-realtors.md](mls/florida/miami-realtors.md) | Bridge (also Trestle) | Vendor IDX Plus $1,310/year for 1-10 clients, rising by tier to $102,375 | thin |
| BeachesMLS | Florida | [mls/florida/beaches-mls.md](mls/florida/beaches-mls.md) | unknown | Not found | rule text read |
| realMLS (Northeast Florida) | Florida | [mls/florida/realmls.md](mls/florida/realmls.md) | Spark (also RETS) | $72/year per licence type | rule text read |
| Space Coast | Florida | [mls/florida/space-coast.md](mls/florida/space-coast.md) | unknown | Not found | not found |
| Emerald Coast (ECAR) | Florida | [mls/florida/emerald-coast.md](mls/florida/emerald-coast.md) | unknown | Not found | not found |
| Navarre | Florida | [mls/florida/navarre.md](mls/florida/navarre.md) | unknown | Not found | not found |
| Pensacola | Florida | [mls/florida/pensacola.md](mls/florida/pensacola.md) | unknown | Not found | not found |
| Florida Keys | Florida | [mls/florida/florida-keys.md](mls/florida/florida-keys.md) | unknown | Not found | not found |

### South

| MLS | States | File | Feed platform | Published vendor fee | Source depth |
|---|---|---|---|---|---|
| HAR / HRIS (Houston) | Texas | [mls/south/har.md](mls/south/har.md) | unknown | Not found | rule text read |
| NTREIS (Dallas-Fort Worth) | Texas | [mls/south/ntreis.md](mls/south/ntreis.md) | Trestle | Not found (paid to Trestle) | thin |
| Unlock MLS / ACTRIS (Austin) | Texas | [mls/south/unlock-mls.md](mls/south/unlock-mls.md) | MLS Grid (Trestle and Bridge delivery also offered) | Not published (given after application) | rule text read |
| SABOR (San Antonio) | Texas | [mls/south/sabor.md](mls/south/sabor.md) | direct (FTP/RETS per agreement template) | $200 per quarter (a 2010 figure in the template) | thin |
| FMLS (Atlanta) | Georgia | [mls/south/fmls.md](mls/south/fmls.md) | Bridge | $250 application fee plus a tiered monthly fee per subscription (exhibit effective 1 Aug 2019) | thin |
| Georgia MLS (GAMLS) | Georgia | [mls/south/georgia-mls.md](mls/south/georgia-mls.md) | unknown | Not found | not found |
| Canopy MLS (Charlotte) | North Carolina, South Carolina | [mls/south/canopy-mls.md](mls/south/canopy-mls.md) | MLS Grid | $500 setup, $100/month | rule text read |
| Doorify MLS (Raleigh) | North Carolina | [mls/south/doorify-mls.md](mls/south/doorify-mls.md) | unknown | Not found | thin |
| CHS Regional MLS (Charleston) | Not stated in the notes | [mls/south/chs-regional-mls.md](mls/south/chs-regional-mls.md) | unknown | Not found | not found |
| Hilton Head | Not stated in the notes | [mls/south/hilton-head.md](mls/south/hilton-head.md) | unknown | Not found | not found |
| Realtracs (Nashville) | Tennessee | [mls/south/realtracs.md](mls/south/realtracs.md) | MLS Grid (plus its own licensing platform) | Not found (negotiated) | thin |
| MAAR MLS (Memphis) | Tennessee | [mls/south/memphis-maar.md](mls/south/memphis-maar.md) | unknown | Not found | rule text read |
| East Tennessee REALTORS (Knoxville) | Tennessee | [mls/south/knoxville-east-tennessee.md](mls/south/knoxville-east-tennessee.md) | unknown | Not found | not found |
| Greater Alabama MLS | Alabama | [mls/south/greater-alabama-mls.md](mls/south/greater-alabama-mls.md) | unknown | Not found | not found |
| ValleyMLS | Not stated in the notes | [mls/south/valleymls.md](mls/south/valleymls.md) | unknown | Not found | not found |
| GSREIN / ROAM MLS (New Orleans) | Louisiana | [mls/south/gsrein.md](mls/south/gsrein.md) | unknown | Not found | not found |
| Central Virginia Regional MLS | Virginia | [mls/south/cvr-mls.md](mls/south/cvr-mls.md) | unknown | Not found | not found |
| REIN (Hampton Roads) | Not stated in the notes | [mls/south/rein.md](mls/south/rein.md) | unknown | IDX $575/quarter; VOW $825/quarter (schedule dated 1 July 2023 by a search summary) | thin |
| Greater Louisville ("APEX MLS") | Not stated in the notes | [mls/south/louisville-apex-mls.md](mls/south/louisville-apex-mls.md) | unknown | Not found | not found |
| Lexington-Bluegrass | Not stated in the notes | [mls/south/lexington-bluegrass.md](mls/south/lexington-bluegrass.md) | unknown | Not found | not found |

### West

| MLS | States | File | Feed platform | Published vendor fee | Source depth |
|---|---|---|---|---|---|
| CRMLS | California | [mls/west/crmls.md](mls/west/crmls.md) | Trestle (third-party snippet) | Not found (broker-side figures only) | rule text read |
| MLSListings (Silicon Valley) | California | [mls/west/mlslistings.md](mls/west/mlslistings.md) | unknown | "around $100 a month on up", billed quarterly (snippet) | not found |
| San Francisco Association of REALTORS MLS | California | [mls/west/sfar-mls.md](mls/west/sfar-mls.md) | unknown ("WebAPI") | Not found | thin |
| bridgeMLS / Bay East / Contra Costa (CCAR) | California | [mls/west/bridgemls-bay-east-ccar.md](mls/west/bridgemls-bay-east-ccar.md) | unknown | Not found (an annual fee exists; amount not shown) | rule text read |
| MetroList (Sacramento) | California | [mls/west/metrolist.md](mls/west/metrolist.md) | unknown | Not found | not found |
| SDMLS (San Diego) | California | [mls/west/sdmls.md](mls/west/sdmls.md) | direct ("MLS Router API") | Conflicting snippets: $25 processing fee or $10/month pass-through | thin |
| NWMLS | Washington | [mls/west/nwmls.md](mls/west/nwmls.md) | MLS Grid | Not found | rule text read |
| RMLS | Oregon, SW Washington | [mls/west/rmls.md](mls/west/rmls.md) | unknown (API; platform not named) | VOW $50/month (undated FAQ snippet); IDX fee exhibit not found | rule text read |
| ARMLS (Phoenix) | Arizona | [mls/west/armls.md](mls/west/armls.md) | direct | Vendor typically $1,000–$1,500 per product per month | rule text read |
| MLS of Southern Arizona (Tucson) | Arizona | [mls/west/mlssaz.md](mls/west/mlssaz.md) | Spark | Amount not on the page (set in the Spark Datamart) | thin |
| Las Vegas REALTORS (formerly GLVAR) | Nevada | [mls/west/las-vegas-realtors.md](mls/west/las-vegas-realtors.md) | unknown | $250 set-up (vendor-reported) | thin |
| Northern Nevada Regional MLS | Nevada | [mls/west/nnrmls.md](mls/west/nnrmls.md) | unknown | $15/month to the firm (2017 agreement, snippet) | not found |
| UtahRealEstate.com (WFRMLS) | Utah | [mls/west/utahrealestate.md](mls/west/utahrealestate.md) | direct | $50 one-time IDX registration per subscription; vendor fee not found | thin |
| REcolorado (Denver metro) | Colorado | [mls/west/recolorado.md](mls/west/recolorado.md) | Bridge (moving from MLS Grid) | Not published by the MLS. Third-party: $500 then $150/month IDX. | rule text read |
| IRES (Northern Colorado) | Colorado | [mls/west/ires.md](mls/west/ires.md) | unknown (listed as "ires" in the MLS Grid member list; not confirmed) | Not found | not found |
| Pikes Peak MLS (Colorado Springs) | Colorado | [mls/west/pikes-peak-mls.md](mls/west/pikes-peak-mls.md) | unknown | Not found | not found |
| Intermountain MLS | Idaho | [mls/west/intermountain-mls.md](mls/west/intermountain-mls.md) | unknown | Not found | not found |
| HiCentral MLS (Honolulu) | Hawaii | [mls/west/hicentral-mls.md](mls/west/hicentral-mls.md) | Trestle | Not found | rule text read |
| Hawaii Information Service | Hawaii | [mls/west/hawaii-information-service.md](mls/west/hawaii-information-service.md) | unknown | Not found | not found |
| Alaska MLS | Alaska | [mls/west/alaska-mls.md](mls/west/alaska-mls.md) | Spark (vendor page) | Not found | thin |
| Southwest MLS (Greater Albuquerque) | New Mexico | [mls/west/southwest-mls.md](mls/west/southwest-mls.md) | Trestle | Not found | rule text read |
| Montana Regional MLS | Montana | [mls/west/montana-regional-mls.md](mls/west/montana-regional-mls.md) | unknown | Not found | not found |

### Northeast

| MLS | States | File | Feed platform | Published vendor fee | Source depth |
|---|---|---|---|---|---|
| Bright MLS | "Mid-Atlantic" (states not listed in the notes) | [mls/northeast/bright-mls.md](mls/northeast/bright-mls.md) | unknown | Only a stale January 2018 figure: $1,000/year per product or feed, or $7,500/year per product plus $200 per brokerage above 20 | rule text read |
| OneKey MLS | New York | [mls/northeast/onekey-mls.md](mls/northeast/onekey-mls.md) | MLS Grid | $250/month for the feed plus $20/month per licence | rule text read |
| REBNY RLS | New York | [mls/northeast/rebny-rls.md](mls/northeast/rebny-rls.md) | Trestle | Not found | thin |
| Brooklyn MLS | New York | [mls/northeast/brooklyn-mls.md](mls/northeast/brooklyn-mls.md) | unknown | Not found | not found |
| MLS PIN | "New England" (states not listed in the notes) | [mls/northeast/mls-pin.md](mls/northeast/mls-pin.md) | direct | $525/month | rule text read |
| SmartMLS | Not stated in the notes | [mls/northeast/smartmls.md](mls/northeast/smartmls.md) | unknown | Not found | thin |
| State-Wide MLS | Rhode Island | [mls/northeast/state-wide-mls-ri.md](mls/northeast/state-wide-mls-ri.md) | Bridge and Trestle | Tiered per member; amounts not found | rule text read |
| PrimeMLS (NEREN) | Not stated in the notes | [mls/northeast/primemls.md](mls/northeast/primemls.md) | unknown | Not found | not found |
| Maine Listings | Maine | [mls/northeast/maine-listings.md](mls/northeast/maine-listings.md) | unknown | Not found | thin |
| NJMLS | New Jersey | [mls/northeast/njmls.md](mls/northeast/njmls.md) | unknown | $300 setup (vendor-reported) | not found |
| Garden State MLS | New Jersey | [mls/northeast/garden-state-mls.md](mls/northeast/garden-state-mls.md) | direct | "No fee" per the vendor agreement (search-result summary) | rule text read |
| Monmouth Ocean (MOREMLS) | New Jersey | [mls/northeast/monmouth-ocean-mls.md](mls/northeast/monmouth-ocean-mls.md) | unknown | Annual $250 to $2,000 by client tier; setup fee blank on the form | rule text read |
| CJMLS (All Jersey MLS) | New Jersey | [mls/northeast/cjmls.md](mls/northeast/cjmls.md) | unknown | Not found | not found |
| West Penn Multi-List | Not stated in the notes | [mls/northeast/west-penn-mls.md](mls/northeast/west-penn-mls.md) | unknown | Not found | rule text read |
| NYS Alliance of MLSs: CNYIS, UNYREIS, WNYREIS | New York (upstate) | [mls/northeast/nys-alliance-upstate.md](mls/northeast/nys-alliance-upstate.md) | unknown | Not found | rule text read |
| NY State MLS / My State MLS | New York | [mls/northeast/ny-state-mls.md](mls/northeast/ny-state-mls.md) | unknown | Not found | not found |
| Global MLS (Albany) | New York | [mls/northeast/global-mls.md](mls/northeast/global-mls.md) | unknown | Not found | not found |

### Midwest

| MLS | States | File | Feed platform | Published vendor fee | Source depth |
|---|---|---|---|---|---|
| MRED | Illinois | [mls/midwest/mred.md](mls/midwest/mred.md) | MLS Grid | Not found | rule text read |
| Realcomp | Michigan | [mls/midwest/realcomp.md](mls/midwest/realcomp.md) | direct (API account created by Realcomp, per search summary) | No vendor schedule; subscriber pays $15/month | rule text read |
| MichRIC | Michigan | [mls/midwest/michric.md](mls/midwest/michric.md) | unknown | Not found | not found |
| NorthstarMLS | Minnesota, Wisconsin | [mls/midwest/northstarmls.md](mls/midwest/northstarmls.md) | MLS Grid | $1,000 development plus $500 startup; monthly $125 to $500 by user count | rule text read |
| Metro MLS | Wisconsin | [mls/midwest/metro-mls.md](mls/midwest/metro-mls.md) | unknown | $300 per new feed; IDX/AVM $15/month; VOW $30/month (search summary; billed to the participant) | thin |
| MARIS | Missouri, Illinois | [mls/midwest/maris.md](mls/midwest/maris.md) | MLS Grid | Not found | rule text read |
| Heartland MLS | Kansas, Missouri | [mls/midwest/heartland-mls.md](mls/midwest/heartland-mls.md) | MLS Grid | IDX or VOW $100 setup plus $175/month | rule text read |
| MIBOR BLC | Indiana | [mls/midwest/mibor-blc.md](mls/midwest/mibor-blc.md) | MLS Grid | Not found | rule text read |
| Columbus and Central Ohio Regional MLS | Ohio | [mls/midwest/columbus-realtors.md](mls/midwest/columbus-realtors.md) | unknown | Not found | rule text read |
| MLS Now / YES-MLS | Not stated in the notes | [mls/midwest/mls-now.md](mls/midwest/mls-now.md) | unknown | Not found | rule text read |
| MLS of Greater Cincinnati | Ohio | [mls/midwest/cincinnati-mls.md](mls/midwest/cincinnati-mls.md) | Bridge | $250 administrative fee per Data Feed Agreement | rule text read |
| Great Plains Regional MLS | Nebraska, Iowa | [mls/midwest/great-plains-regional-mls.md](mls/midwest/great-plains-regional-mls.md) | unknown | Not found | rule text read |
| Des Moines (DMAAR) | Not stated in the notes | [mls/midwest/des-moines-dmaar.md](mls/midwest/des-moines-dmaar.md) | unknown | Not found | rule text read |
| MLSOK | Oklahoma | [mls/midwest/mlsok.md](mls/midwest/mlsok.md) | MLS Grid (its page also mentions Trestle) | Not found | rule text read |

### Totals

| Source depth | MLS files |
|---|---|
| rule text read | 37 |
| thin | 17 |
| not found | 32 |
| Total | 86 |

Three files cover more than one MLS because the notes treat them as one rule set: bridgeMLS / Bay East / CCAR, the NYS Alliance upstate MLSs (CNYIS, UNYREIS, WNYREIS), and MLS Now / YES-MLS. Some states in the index come from the MLS's name or the notes' grouping rather than an explicit statement; the MLS file says so where that applies.

## Source notes

The folder was built only from six research notes files in [research-notes/](research-notes/): `industry_policy_landscape.md`, `data_access_routes.md`, `rules_west.md`, `rules_south.md`, `rules_northeast_midwest.md` and `state_law_requirements.md`. No new research was done when writing it.
