# Texas

Research date: 3 December 2026. Regulator: Texas Real Estate Commission (TREC). These are research notes; TREC's current rules govern. Status words follow [state-requirements.md](state-requirements.md): "verified" means the rule text or the regulator's own page was read in the research session.

## What the site must render

| Item | Requirement | Citation | Status |
|---|---|---|---|
| IABS link on the home page | A link to a completed Information About Brokerage Services form, in a readily noticeable place on the home page of each business website, using one of the two prescribed link texts and font minimums below. | 22 TAC 531.20(b) | Verified (rule text via Cornell LII and TREC FAQ) |
| Consumer Protection Notice link on the home page | A link in a readily noticeable place on the home page of each business website, using one of the two prescribed link texts and font minimums below. | 22 TAC 531.18 | Verified (rule text via Cornell LII and TREC guidance page) |
| Broker's name in every ad | At least half the size of the largest contact information for any sales agent, associated broker or team name. | 22 TAC 535.155(b)(3) | Verified (TREC FAQ) |
| No URL or email address implying the agent is responsible for a brokerage | A URL or email address that implies this violates the rule. | 22 TAC 535.155(d)(4) | Verified (TREC FAQ) |
| Team names | Must end in "team" or "group" and be registered with TREC before use. | 22 TAC 535.154 | Verified (TREC FAQ) |

Notes inference: every agent site template needs a home-page footer slot for the IABS and Consumer Protection Notice links with the minimum font sizes.

## Brokerage name and team-name rules

- The broker's name must appear in every ad at least half the size of the largest contact information for any sales agent, associated broker or team name (22 TAC 535.155(b)(3)). Verified.
- Team names must end in "team" or "group", cannot contain words such as "brokerage", "company", "associates", and must be registered with TREC by the sponsoring broker before use (22 TAC 535.154). An individual sales agent cannot use an assumed business name. Verified.
- All electronic media (email, text, social media, internet) count as advertising. Verified.
- TREC defines an advertisement (Rules 535.154/535.155) as any communication "designed to attract the public to use real estate brokerage services", including the internet and social media.
- Notes inference: first emails and texts are advertising in Texas, so drip and alert templates need a brokerage identification block.

## Licence-number display

A licence number is not required in advertising. Verified (TREC FAQ).

## Mandatory home-page links and notices

**IABS (22 TAC 531.20).** The rule requires:

> a link to a completed IABS Notice in a readily noticeable place on the homepage of each business website

The link must be labelled with one of:

> Texas Real Estate Commission Information About Brokerage Services

in at least 10-point font, or

> TREC Information About Brokerage Services

in at least 12-point font.

IABS form version IABS 1-2 took effect 1 January 2026. This comes from a search result summary of TREC's site and was not opened directly.

**Consumer Protection Notice (TREC No. CN 1-5; 22 TAC 531.18).** A link is required on the home page of each business website in a readily noticeable place. The link must be labelled with one of:

> Texas Real Estate Commission Consumer Protection Notice

in at least 10-point font, or

> TREC Consumer Protection Notice

in at least 12-point font.

On social media the link may sit on the account profile or a page directly linked from it (22 TAC 531.18(d)).

## Non-disclosure status and sold prices

- Texas is named as a non-disclosure state in all three lists the notes read (HomeLight, Redfin, HouseCanary count). These are secondary commercial sources. No Texas statute confirming the legal basis was read.
- Texas REALTORS position (via MetroTex): non-disclosure status "means governmental entities... cannot force anyone to provide the sales price"; it does not excuse reporting sale prices to the MLS.
- Sold-price display on a site is governed by each MLS's rules. HAR imposes sold-price confidentiality by its own rules 18.3.9 and Rule 20, and the MLS Grid IDX Rules carry an Unlock-only ban on sale price on closed listings. See the MLS files below.
- Notes inference: the constraint is contractual and data-availability, not a display ban. Use a per-MLS flag for sold-price and AVM display, defaulting to off or registration-gated.

## Buyer-agreement timing

- Effective 1 January 2026 (Occupations Code 1101.562 and 1101.563): a licence holder working with a prospective residential buyer must have a written agreement before showing any residential real property, or, if no property is shown, before presenting an offer. Verified (TREC page).
- A non-exclusive, non-representation "showing only" agreement is allowed: maximum 14 days; no opinions or advice; must disclose any representation of the owner; IABS provided otherwise.
- Agreements must state services, termination date, exclusivity, whether the buyer is represented, the amount or rate of compensation, and that broker compensation is not set by law and is fully negotiable.
- The requirement does not apply to commercial buyers or to tenants.
- Open-house visitors: agents outside the listing brokerage must provide IABS and get a written agreement before showing; if the buyer refuses to sign, the agent cannot show.
- **Conflict:** HousingWire (2 April 2026) describes Texas as requiring a written agreement "before taking any substantive action" and says an agent "may unlock a property for a buyer without a signed agreement". TREC's own page says a written agreement (representation or non-representation) is required before showing. The notes treat TREC as the primary source.
- **Unverified bill number:** the notes used "SB 1968" in a query, but TREC's page does not name the bill. Treat the number as unverified.
- Notes inference: a "schedule a showing" form submission is not itself a showing. The request form should show a short notice, and the agent workflow should block or warn on confirming a showing until an agreement type is recorded (representation, or a 14-day non-representation showing agreement). The digital open-house sign-in should capture whether the agent is from the listing office or outside it and present IABS.

## Texting, calling and email

- Texas SB 140 (effective 1 September 2025) brings SMS and MMS within "telephone solicitation". It applies to businesses in Texas or marketing to Texans. There is a private right of action through the DTPA with possible treble damages and fees. Source: secondary (law-firm coverage).
- Telemarketer registration ($200 fee, $10,000 security) applies in principle, but after a lawsuit settlement the Secretary of State and Attorney General agreed to state that consent-based text senders need not register.
- Chapter 301 hours: 9 am to 9 pm Monday to Saturday, noon to 9 pm Sunday. Kelley Drye says it is reasonable to apply these to marketing texts.
- Notes inference: send marketing texts only 9 am to 8 pm in the recipient's local time, and noon to 8 pm on Sundays for Texas numbers.
- Email, text and social media count as advertising under TREC rules (see above).

## Privacy

- Texas is on the vendor-compiled list of 12 states that require businesses to honour GPC or an equivalent signal. There is no single official citation for that list.
- The effective date of the Texas privacy law was not re-verified.
- Unverified in the notes: a Texas small-business consent rule for selling sensitive data, and a recollection that Texas uses an SBA small-business exemption rather than a consumer count.

## Other (rentals, AI, flood, fair housing)

- Flood: Texas is rated as having strong flood disclosure (NRDC). The notes found no display duty for listing pages.
- Wire fraud: no statute mandating a wire-fraud notice was found for Texas.
- Source of income: Texas pre-empts local source-of-income laws at state level according to Wikipedia.
- Rentals and AI/chatbot rules specific to Texas: Not found.

## MLSs in this state covered in this folder

- [HAR](../mls/south/har.md)
- [NTREIS](../mls/south/ntreis.md)
- [Unlock MLS](../mls/south/unlock-mls.md)
- [SABOR](../mls/south/sabor.md)

## Unverified items and gaps

- IABS 1-2 version date (1 January 2026) is from a search summary only.
- Texas buyer-agreement bill number is unverified; HousingWire and TREC conflict on the mechanics.
- No Texas statute on non-disclosure was read.
- SB 140 details come from law-firm summaries, not the statute.
- Privacy law thresholds and effective date were not verified.

## Sources

- [TREC, "TREC's Advertising Rules: What you need to know"](https://www.trec.texas.gov/article/trecs-advertising-rules-what-you-need-know)
- [22 TAC 531.20 (Cornell LII)](https://www.law.cornell.edu/regulations/texas/22-Tex-Admin-Code-SS-531-20)
- [TREC FAQ, IABS link](https://www.trec.texas.gov/link-iabs-form-required-my-website)
- [22 TAC 531.18 (Cornell LII)](https://www.law.cornell.edu/regulations/texas/22-Tex-Admin-Code-SS-531-18)
- [TREC guidance page](https://www.trec.texas.gov/node/2055)
- [TREC IABS page](https://www.trec.texas.gov/special-links/information-about-brokerage-services)
- [MetroTex](https://mymetrotex.com/fact-or-fiction-must-i-report-sales-prices-to-the-mls)
- [TREC, What changes in 2026 about buyer/tenant representation](https://www.trec.texas.gov/article/what-changes-2026-about-buyertenant-representation-texas)
- [HousingWire, patchwork of buyer agency laws](https://www.housingwire.com/articles/states-buyer-agency-rules/)
- [Byte Back, July 2026](https://www.bytebacklaw.com/2026/07/looking-back-on-the-last-year-of-state-level-tcpa-updates/)
- [Orrick](https://www.orrick.com/en/insights/2025/08/navigating-changes-to-texas-telemarketing-law)
- [Kelley Drye Texas FAQ](https://www.kelleydrye.com/viewpoints/blogs/ad-law-access/texas-mini-tcpa-law-faqs-for-marketing-texts.md)
- [HomeLight](https://www.homelight.com/blog/non-disclosure-states/); [Redfin](https://www.redfin.com/blog/non-disclosure-states/); [HouseCanary](https://www.housecanary.com/blog/non-disclosure-states)
- [Didomi, GPC 2026](https://www.didomi.io/blog/global-privacy-control-gpc-2026); [CookieScript state-by-state](https://cookie-script.com/privacy-laws/universal-opt-out-mechanisms-in-us-privacy-laws-gpc-requirements-by-state/amp)
- [NRDC, growing trend](https://www.nrdc.org/bio/joel-scata/growing-nationwide-trend-states-requiring-flood-disclosure)
- [NAR wire fraud notices](https://www.nar.realtor/data-privacy-security/wire-fraud-notices)
- [Wikipedia, source of income discrimination](https://Www.wikipedia.org/wiki/Source_of_Income_Discrimination)
