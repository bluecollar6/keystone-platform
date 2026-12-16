# Build bot list

Last updated: 2026-12-07. Made from `build-and-dont-build.md`, `estate-vision-todo.md`
and what the bot found in the code. Colin's rules for this run: work the to-do list in
order; never change how a finished feature works (flyers, promo video, social posts);
keep the Heritage look; anything that needs him goes on `your-to-do-list.md`.

## Where the bot is (2026-12-08, afternoon)

Run at most one builder, one reviewer and one tester together where possible. New helper panes often fail to start (the Mac is short of memory): reuse the helpers already open.

- **Contacts Back: done.** The list is remembered per history step with no history writes (0c6ea0d, 6b00bf7): real-browser walks on both paths passed (140 type-then-click tries, no miss; Back restored every time) and the code review said safe. A try in real Safari is on Colin's list.
- **Unsubscribe link: done** (e50c1ee, 2026-12-08). Seven reviews, the last safe to save; walks: agent side C then fixed and re-reviewed, recipient side B. Stops are kept by ADDRESS (emailAddressDecisions is the log, emailAddressStates the current row per address). A random UNSUBSCRIBE_LINK_SECRET is set on the DEV backend only (for the walk; value in no file in the repo). A small wording follow-up on the public pages is with builder-3. Not verifiable without a real email service: the "Email me again" round trip, the spam-complaint state, whether Resend passes the List-Unsubscribe headers per email in a batch, and Gmail accepting a convex.site one-click URL.
- **Onboarding "bring your contacts" (#26)**: builder-2, paused behind the Back fix.
- Walks owed: "Put in walkthrough order" with read photos (only Colin can: paid reading).
- The site runs on port 3000, started by the bot on 2026-12-08.

## Up next

Order: first anything that shows the agent something untrue, then the to-do list top to
bottom, then the build list.

| # | What | Section | Size | Needs backend change | State |
|---|------|---------|------|----------------------|-------|
| 8 | Headshot and bio from the same website (assistant, a few cents, stand-in for the test) | Getting started | medium | yes | ready (stand-in) |
| 41 | (waiting for Colin's yes: it changes the Photos tool's upload) Attach photos as they upload; say when an upload was interrupted; clean up leftovers. Plan written by builder-2 on 2026-12-08 | Getting started | medium | yes | needs the owner |
| 52 | True per-visitor limits on the public forms and property search (rule 5): route them through HTTP actions or Next handlers | Security, before those pages are public | medium | yes | done fc2d2bf (2026-12-08): per-visitor limits through HTTP routes for open house sign-in, contact form, search and similar listings; pages still hidden. Left open: open-house number (owner), unbounded read in portalSearch/getSimilar (owner: results line), public-field allowlist when the MLS feed is connected, portalGet uncounted, rate-limiter rows never expire, dead cleanupExpired, in-page 5/min on the open-house page, public search returns nothing |
| 13 | The agent's own checklist steps for each stage, reused on every property | Personalize | large | yes | ready |
| 15 | "Check more deeply" beside the flyer's wording check (a button that only adds; a few cents, stand-in for the test) | Launch kit | medium | yes | ready (stand-in) |
| 16 | The fair housing and facts check on social posts and on the listing description, advice only | Launch kit | medium | no | ready |
| 17 | "Property flyer" ticks itself on the Marketing checklist once the flyer is downloaded | Launch kit | small | tiny | ready |
| 18 | A 9:16 story shape for picture posts, beside the two shapes already there | Launch kit | small | no | ready |
| 19 | Open house QR code and sign-in sheet made from the property | Launch kit | medium | yes | slice 1 done 4d37369 (paper sign-in sheet, typing in, who came; three reviews, three walks: C, C, B). Follow-ups with builder-3: same-name question for name-only lines, paper visitors start with marketing email off (owner C38). Slice 2 (QR sign) needs the owner: real domain, Turnstile account, the sign-in page made public; when that page opens, change the sentences "the online sign-in form, which is not available yet" in convex/lib/openHouseVisits.ts |
| 20 | The caption and hashtags next to each reel, with a Copy button | Launch kit | small | no | ready |
| 21 | Content page: watch and download the film and reels, and download the flyer | Property page | medium | tiny | ready |
| 22 | Log showings and feedback on a Live property; a drafted seller update to approve and copy | Property page / Live | large | yes | done b560c9a (2026-12-08); three reviews, walks C, C, B. Open for the owner: the get-back-to reminder on Today/Tasks; showings booked for later; five-year records on property delete (attorney) |
| 23 | Moving a property to Under contract offers to open and link a transaction checklist | Property page / Live | medium | yes | ready (the deals screen is hidden) |
| 26 | Onboarding "bring contacts" step opens the working import | Old Keystone plan | small | no | done 82bf300 |
| 27 | Upload a file to a deal; download all as one file | Old Keystone plan | medium | yes | ready (hidden screen) |
| 28 | Deal deadlines card on Today, in-app reminders, month calendar | Old Keystone plan | large | yes | ready (hidden screen) |
| 29 | Open house sign-in: match returning visitors by phone, work without a QR code | Old Keystone plan | medium | yes | ready (hidden page) |
| 30 | Admin tools: extend a trial, switch an account off, view as the agent, with a log | Old Keystone plan | large | yes | ready (hidden screen) |
| 31 | Agent website: blog editor, search titles, logo upload, contact form alert | Old Keystone plan | large | yes | ready (hidden pages) |
| 32 | A plain notice on agent websites that viewing activity is shown to the agent | Research | small | no | ready (hidden pages) |
| 33 | Accessibility test pass of the site templates | Research | medium | no | ready |
| 34 | A record for each deal document: status, versions, history, five-year keeping | Research | large | yes | ready (hidden screen) |
| 35 | "New price" on a Live property: price history and a relaunch with the existing posts | Build list #4 | large | yes | slice 1 done 15f3101 (New price button, history, list of what still shows an earlier price; four reviews, two walks: C, B). Not built: relaunch with the existing posts (changes the finished social tool); Property info recording the change itself (owner); a printable history (owner) |
| 36 | Florida stage checklist steps (flood disclosure, condo and estoppel clocks, wire warning) | Build list #10 | medium | yes | ready (wording needs an attorney) |
| 37 | Seller net sheet with costs the agent types | Build list #8 | medium | yes | done 555ef8c (two reviews, walks C then B; a small follow-up set from the second walk is with builder-2; county-aware part waits for title companies) |
| 38 | Offer comparison sheet | Build list #16 | medium | yes | done 0657d27 (three reviews, walks C, C, B; seconds in the file name to follow) |
| 39 | Homestead filing reminder step on Closed | Build list #19 | small | tiny | ready |

## Done
| What | Saved as | Date | New-person grade |
|------|----------|------|------------------|
| Contacts past 10,000 (slice 3, all six steps): match keys, import by index, incoming texts by key with STOP reaching everyone, public forms by index, tags in batches, reports bounded | 12ee0a3, 31f5da9, 0b2e568, d6cfe63, 54df6e9, c5fbc05, aec1391, bb39e4e | 2026-12-08 | not walked: no screen changed for under 500 contacts; each step reviewed |
| Newsletters (hidden): a record per recipient; "Send now" and Schedule send what is on screen; merge values escaped; unknown fields refused; template and campaign screens say which fields work | 11f30ee, fa9c02c, 972cdaf, 08b219b, 20d2d54 | 2026-12-08 | not walked: hidden screens; reviewed |
| Stop marketing emails: walk fixes, original request shown, same-address contacts stop together | 75aef7d, f63c306 | 2026-12-08 | B (second walk) |
| Email: permanently bounced addresses marked, skipped, clearable; repeated webhook events applied once | 9d68f28, 7623c41 | 2026-12-08 | not walked: needs a real email service; reviewed |
| Contacts: Back returns to the same page, search and order; First and Last; the list never claims to be empty while loading | ee9ef8e, 69dff99, c49e47a | 2026-12-08 | B (real-browser walk) |
| Contacts past 500: pickers can reach everyone; Today counts everyone | 4a209b0, 7ff80a7 | 2026-12-08 | walked as part of the Contacts walks |
| Contacts: record that a person asked to stop marketing emails; the stop follows the address | a576de3, 5f75aba | 2026-12-08 | D then B (see the row above) |
| Email: a spam complaint stops marketing email to that address for good | see git log 2026-12-08 | 2026-12-08 | not walked: needs a real email service; reviewed |
| Newsletters: recipients must be the workspace's own contacts | 8baaf33 | 2026-12-08 | not walked: hidden screen; tested |
| Settings cost card: one figure for everything the assistant has cost, with a breakdown that adds up | see git log 2026-12-08 | 2026-12-08 | walk owed |
| Contacts load in pages so nobody past 500 is hidden (slice 1 of 3) | d2f601d | 2026-12-07 | C then B after fixes (see the Back row) |
| "Put in walkthrough order" on a property's photos, and the usual photo order in Personalize | see git log 2026-12-07 | 2026-12-07 | walk owed (Personalize half and the nothing-read state only) |
| Security: a file that belongs to anything else cannot be attached as a photo or recorded as a deal document, and is never deleted | 1445de9, ba7efea | 2026-12-07 | not walked: no screen changed; tested |
| Polish from the walks (phone layout of the photo swap box, plainer words) | d67a28f | 2026-12-07 | from the walks |
| Personalize: "Your team (optional)" kept on file; "Usual city, state and property type" that Add property fills in | HEAD of 2026-12-07 after 9cc00a3 | 2026-12-07 | walk owed |
| "Replace all photos": swap a property's photos for a new set in one step; refused while the property has a promo video | c4cd205 | 2026-12-07 | B |
| Settings card: what the assistant's listing imports have cost, this month and all time | 12e755b | 2026-12-07 | B |
| Add property: small pictures of the copied photos with a tick each; the "my own listing" tick kept on the property; a truthful message when a link cannot be read; opens on the photos; warns when the house is already in Properties | d61461d | 2026-12-07 | B (fourth walk) |
| Personalize: "Read my website" brings in logo, colours and details where missing; "Use my logo's colours" | e9ad171 | 2026-12-07 | A (third walk) |
| "Last contacted" updates on a logged call or a sent or received email or text; never on a note or a failed send | 7bb4414 | 2026-12-07 | not walked: no screen changed; reviewed twice |
| A refused email is recorded and shown as failed, keeps what was typed, is not counted, is retried safely; drip, newsletter and weekly report too | 7bb4414 | 2026-12-07 | not walked: needs a real email service; reviewed twice |

## Parked
| What | Why | What would unpark it |
|------|-----|----------------------|

## Blocked: would change a working feature

Colin said not to change the flyers, the promo video or the social post tool. These to-do
items cannot be done without changing one of them, so the bot leaves them alone.

| What | Which working feature it would change |
|------|----------------------------------------|
| "Use the style from my last listing" as the default | Flyer: makes the usual flyer automatic instead of chosen |
| Words they always use; learn from their edits; past descriptions as examples; areas served; language | The description writer and social posts share one writing-style list |
| Monthly assistant budget; whether small costs need a click | Every paid button |
| Title, office phone and office address on picture posts and social posts | Picture post layout and the post writer |
| Sharper headshot and logo from a PDF; nudge a box; small print over a dark block; copy a flyer level 2 | Copy a flyer |
| Fill empty space on a flyer; slide the flyer photo; larger "Scan for the listing" words; team details printed on flyers; "call for price" | The flyer page drawing |
| Spoken voice on a reel; follow-the-subject crop; reel shot order; text looks; square and 4:5 reels; 45-second reels; reel text in the agent's look | The video maker app |
| Picture beside the words on each social tab | Social posts screen |
| Count and cap the editor's chat cost; a small picture for each take; video cost in the spend total; a cover for each reel | Film editor and video actions |
| Delete the house in the video maker too | The video maker app (its own delete leaves files behind) |
| Photo readings to the planner; usual scene order; rules for every house; count plan changes; several scenes in one job; plan automatically; one plan-and-make button | The promo video planner and film flow |
| Slide the photo on a picture post; block a picture post download without a brokerage name | Picture posts |

## Waiting on the owner
See `your-to-do-list.md`: every decision, account, key, legal question and real-listing
try-out is there.

## Dropped
| What | The do-not-build or removed-feature line it matches |
|------|------------------------------------------------------|
| AI that writes or rewrites contract or addendum wording | "AI that drafts contract clauses or answers a client's questions about rights and deadlines" |
| "Do not build: AI that writes or rewrites contract or addendum wording" (to-do list, Contract documents; moved here 2026-12-14) | the same line |

## Pretend people the bot created
- buildbot.pat.0050165+clerk_test@example.com ("Pat Palmetto Homes"; two test houses)
- buildbot.pat.2227411+clerk_test@example.com ("Pat Rivers Realty"; one test house)
- buildbot.pat.3793815+clerk_test@example.com ("Pat Rivers Realty")
- buildbot.pat.9670364+clerk_test@example.com ("Pat Sandoval Homes"; one test house)
- buildbot.pat.4263471+clerk_test@example.com ("Pat Heron Realty")
- buildbot.pat.7181028+clerk_test@example.com ("Pat Rivera Homes"; one test house)
- buildbot.pat.0997011+clerk_test@example.com (sign-up left half done when the site went down)

## Colin's answers, 2026-12-08 (afternoon): work these are now allowed to change

Colin answered the "waiting on me" list. Each line below is his decision; items marked FINISHED SCREEN are finished features he has now said may change for that one purpose only.

| # | Decision | What to build | State |
|---|---|---|---|
| A2 | Grey example text out of boxes, older screens too | "For example: …" under the box (FINISHED SCREENS: Property info "More facts", Personalize, contact stop boxes, portal forms) | ready |
| A3 | Paid "Fill in the form" button below the address box, outline (he plans to move away from showing prices on task buttons later) | FINISHED SCREEN: Add property form | ready |
| A4 | Ask "Is this already listed?" when a house comes in from a live listing; start it further along | FINISHED SCREEN: Add property | ready |
| A5 | Photos visible on any stage, but tidy: not every picture dumped on the page | plan needed (a compact strip that opens the photo tool) | plan |
| A6 | "Add a property" on Today opens the form | FINISHED SCREEN: Today | ready |
| A7 | Phone numbers printed as (201) 555-0102 | FINISHED: flyer, net sheet, seller update, offers PDF, open house sheet | ready |
| A8 | Banner reads "Marketing emails are stopped for this contact." | FINISHED SCREEN: contact page | ready |
| A9 | Warn before leaving Personalize unsaved | FINISHED SCREEN: Personalize | ready |
| A10 | Ask the brokerage's name separately the first time a flyer is made | FINISHED: flyer flow | plan |
| A11 | Photos attach as they upload (queue #41) | plan exists (builder-2, 2026-12-08) | ready |
| A12 | No moving/removing photos while a promo video's photos are being sent | FINISHED: photo controls | ready |
| A13 | Showings "get back to" and open house follow-ups on Today | FINISHED SCREEN: Today | plan |
| A14 | An open house visit shows on the contact's main page; and (his question) people interested in a house listed on the property | plan needed | plan |
| A15 | Offers: "withdrawn" mark | ready | ready |
| A16 | Net sheet can start from an offer's price | ready | ready |
| A17 | "3 offers" on the Properties list | FINISHED SCREEN: Properties list | ready |
| A18 | Open house sign-in limit 20 a minute per open house, 60 across | change OPEN_HOUSE_SIGN_INS_PER_MINUTE and the page's own limiter; CLAUDE.md rule 5 line is Colin's to edit (ask him to, or to say "edit it") | ready |
| A19 | Search: drop exact count and numbered pages; index and page the read | hidden screen | ready |
| A21 | Clear the testers' pretend workspaces | do at the end of the session with removePeople | ready |
| A23 | Delete the old hidden "Property flyers" screen | ready | ready |
| A24 | Block a picture post download with no brokerage name | FINISHED: picture posts | ready |
| A25 | Keep what a deleted house cost in the Settings total; never on the net sheet | ready | ready |
| B26 | All hidden screens eventually, held cleanly so the menu is not overloaded | needs a menu plan for Colin to approve | plan for owner |
| B28 | A note does not count as "contact" (it may be the agent's own reminder) | ready | ready |
| B29 | Sends stop at the plan's number unless the agent has a higher plan or bought more | ready (hidden screens) | ready |
| B33 | Push murging to GitHub: Colin said yes; the bot's push was blocked by its permissions, so Colin runs it | owner | owner |
| B36 | Fewer links in the Live box | plan (a short list, or drop the links since the tool row is right below) | plan |
| B37 | New price: a message to the seller confirming the price, to copy | after New price slice 1 | ready |
| C38 | Marketing email only to people who opted in (check Florida and federal law) | paper open house visitors and imported contacts start with marketing email OFF | ready |
| C39 | Email footer carries the brokerage's licensed name | needs the brokerage name field (A10) | ready after A10 |
| C40 | An unsubscribe stops automated email only; the agent's own one-to-one email still goes | FINISHED: communicationActions.sendEmail refusal | ready |
| C43 | Showings and offers are kept when a house is deleted | archive, not delete | ready |
| C41/C42 | Colin: a paper tick should count for texts, and the agent should be able to agree for a client | NOT BUILT: this is federal texting law (TCPA); the bot will not build agent-asserted consent without the attorney's written yes | needs attorney |

## Colin's answers, 2026-12-08 (evening)

**"Yes to all a through m"**, and **"add all the hidden screens and I'll decide what we need to take off after I see it on the page, but build them completely."**

| # | Decision | What to build | State |
|---|---|---|---|
| E-a | The Add property button change may be made with the Edit tool (a shell script was blocked) | A3, builder-2 | ready |
| E-b | Phone formatted on picture posts too | FINISHED: picture-post.ts | ready |
| E-c | Grey example text under the box in the social, picture, flyer, video and reel tools | FINISHED tools, placeholder lines only | ready |
| E-d | Property info records a price change in the history itself (Live) | properties.update + price files; also skip the "old price" net sheet line when the sheet uses an offer's price | ready |
| E-e | Picture posts: carry over "Price change" and fill in the price it knows | FINISHED: picture posts | ready |
| E-f | Tags: an unused tag really renames; the tags box splits on commas; existing tags suggested and matched whatever the capitals | FINISHED: tags, contact form | ready |
| E-g | Personalize keeps unsaved typing as a tab draft (Back button cannot lose it) | FINISHED: personalize-form | ready |
| E-h | Personalize Email filled from the sign-in the first time | ready | ready |
| E-i | The paid "Read N photos" button becomes an outline button | FINISHED: Photos | ready |
| E-j | After adding a contact, show that contact | FINISHED: contacts | ready |
| E-k | A private "was withdrawn on…" note when a buyer comes back; never on the seller's page | offers | ready |
| E-l | "First open house held" ticks itself once a sheet is typed in | stage checklist | ready |
| E-m | A printable price history for the seller | price tool | ready |
| E-H | ALL hidden screens: finish each one completely and switch it on (deals, templates, campaigns, newsletters, billing, agent websites, portal, QR codes, open house sign-in page, audiences, social, showings, admin, settings sub-pages, contact activity/compose). He will remove what he does not want after seeing them. | inventory first (what each needs to be complete; what needs a service he has not signed up for), then one screen at a time through plan, build, review, walk; a screen goes on READY_DASHBOARD_ROUTES only when nothing on it is untrue. The do-not-build list still stands. | inventory |

### E-H: hidden screens, the order (from the read-only inventory, 2026-12-08)

39 hidden pages. Facts that shape the work: (1) the one switch also SWAPS whole finished pages (Today, Settings overview, sign-up steps, the marketing home) for older versions, so it cannot simply be turned on; each piece needs its own switch. (2) The stand-in web address realplatform.com is written into about 20 places with no single constant (printed QR codes, email from-addresses, the texting application, screen text). (3) Plan send limits are never enforced, yet an alert says "Sends are blocked until you upgrade". (4) Trial end posts "Subscribe to continue" with no way to subscribe. (5) With ENABLE_DEMO_TOOLS on, some backend code reports success it did not achieve: never on in production. No cross-workspace leak was found in the 37 backend files read.

| Step | Screen | Size | Needs a service? | What is untrue or missing today |
|---|---|---|---|---|
| H0 | Groundwork: a switch per screen; no whole-page swaps; one PLATFORM_DOMAIN constant; delete old Property flyers (A23) and the developer Debug page | medium | no | see above |
| H1 | Contact Timeline and Activity tabs | small | no | works; Activity mostly empty until the portal exists |
| H2 | Email templates | small | no | delete has no confirmation; category always "general"; deleting one used by an inactive campaign orphans it |
| H3 | Notifications page and bell | small | no | heading "Alerts" vs menu "Notifications"; no unread count; the two untrue alert texts |
| H4 | Settings: Team | small | no (Clerk works) | extra seats not billed |
| H5 | Settings: Texting | small | Twilio to truly work | website box prefilled with the stand-in address; a sentence that would become untrue if keys were set |
| H6 | Deals (+ Tasks "Link Transaction", contact Transactions/Documents tabs), then #23, #27, #28, #34 | medium, large with the four | no | 500-contact picker; documents are links only while the screen says "upload"; contact tab lists nothing |
| H7 | Showings, rebuilt on the finished per-property showings | medium | no | lists only portal requests (never any); reply text never delivered |
| H8 | Compose email on the contact page | small | Resend to send | refusal only after typing the whole email; C40 undecided |
| H9 | Newsletters | medium | Resend | no up-front notice; plain HTML box; no send limit (B29); opt-in rule (C38); brokerage name (C39) |
| H10 | Campaigns | medium-large | Resend | nothing on screen can put a contact into a campaign; no edit, no list of who is enrolled |
| H11 | Audiences | medium | no | "Meta"/"Google" export downloads a file with only the header row; attorney check on uploading client lists |
| H12 | QR codes and the open house sign-in page | medium | real web address (or the backend address as a stand-in), Turnstile | every printed code points at an address that does not answer |
| H13 | Website builder, Domain, agent website and client portal | large | real domain, Turnstile, Cloudflare, Resend, MLS | client sign-up says "We have sent a login link" and sends nothing; search always empty; listing page has dead buttons; blog has no editor |
| H14 | Billing and the sign-up Plan step | medium-large | Stripe | shows "STRIPE_SECRET_KEY not set"; usage meters imply limits |
| H15 | Admin (Colin only) | large | no | Impersonate and re-sync are stubs; flags read by nothing |
| H16 | Public Features and Pricing pages | medium | no | many untrue claims; "Commission tracking" matches the do-not-build list; "Is SMS TCPA compliant? Yes." is a legal claim |

Ask Colin before building: the Social scheduler (on the "only if demand shows up" list, and it duplicates the finished social posts tool); the behavioural score / "Hot Leads" (leans toward the banned "likely to sell" scores, and is always empty until the portal is live). Replace with an honest "not connected yet" list rather than build: Integrations. Keep off until a paid service is chosen: email/phone Verify badges. Never switch on: the old full Today page, the old Settings overview (move their useful parts into the current pages).

## Colin's answers, 2026-12-09

| # | Decision | What to build | State |
|---|---|---|---|
| F-1 | Yes: fix Today's "Add a task" link so the task form opens | tasks page reads the address as Properties now does | ready |
| F-2 | Yes: "Paste and fill in for about $X" on Add property becomes an outline button | one line | ready |
| F-3 | Yes, if it helps the agent: every offer's net side by side | net sheet / offers, after the net-from-an-offer fixes are saved | ready |
| F-4 | Social scheduler: "build the features we might have left out". Bot's reading: do not build a second social tool; add to the finished social posts tool what the hidden scheduler has and it lacks (a calendar of what is planned, a date on a post). Publishing straight to Facebook, Instagram or LinkedIn needs those companies' approval: Sign up list. | plan first | plan |
| F-5 | Behavioural score and "Hot Leads": build it, knowing it will need fine tuning. Bot's reading: a score of what a client has actually done (opened, viewed, saved, asked for a showing), shown with its reasons; never a "likely to sell" prediction, which stays on the do-not-build list. Needs the client portal for most of its signals. | after the portal (H13) | later |
| F-6 | Integrations: replace with an honest "not connected yet" list | with H-groundwork | ready |
| F-7 | Remove the "Commission tracking" claim from the Features page | H16 | ready |
| F-8 | He wants the project pushed to his personal GitHub. The bot is not allowed to push; he runs the command. Which repository counts as "personal" is asked. | needs Colin | asked |

## Where the bot stopped, 2026-12-09 about 7:35 pm (the owner was losing internet)

Saved on 9 December (newest last): 058b571 Personalize (sign-in email, tab drafts) · bdca90a new contact shows after Create Contact · 32a0480 picture posts on Price change, price history PDF, Today's task links, outline button · 3ce1d4e First open house held ticks itself · ba21d3d Property info records a price change · db56ec6 old Property flyers and debug pages removed · e3ab617 hidden-screens groundwork (one web address constant; a switch per screen, all off).

NOT saved, in the working folder (pick up here):

| Set | Builder | State | Next step |
|---|---|---|---|
| A16 net sheet from an offer (+ concessionsFrom.kept) | builder-3 | Passed its third review (no must-fix); S12-S14 fixed; pushed to dev | fix-only check by the same reviewer, then a FRESH newcomer walk (one was started and may have died with the connection: start a new one), B or better, then save: schema.ts, lib/netSheet.ts, netSheets.ts, lib/offers.ts, net-sheet-drafts.ts, property-net-sheet(.tsx/-pdf.tsx), property-offers.tsx, 3 test files |
| E-f2 tags split on commas | builder-3 | Reviewed: one fix owed (never rewrite tags the agent did not touch; caps 50/60; nits) | fix, fix-only review by reviewer-15, save (tagText.ts, tagChanges.ts, contact-form, contact-details incl. builder-2's four gate lines, contact-import, tests incl. meridian-contact-details) |
| E-f3 tag suggestions and capitals | builder-3 | in its scratch staging copy only | land after E-f2 is saved |
| SECURITY: a campaign step could use another workspace's template | builder-2 | Fixed and pushed to dev; 4 files (campaigns.ts, dripProcessor.ts, dripProcessorActions.ts, campaignTemplates.test.ts) | review by reviewer-13 (asked), then save FIRST |
| H2 Email templates (switch off) | builder-2 | Reviewed NOT safe: editor never showed a version saved elsewhere (M1 done), list returns bodies (S1 in progress; phase2.test.ts had 2 failures mid-change), nits | finish, re-review, save; switch goes on only with Campaigns |
| H3 Notifications (switch off) | builder-2 | Built, pushed; reviewer-15 mid-review; one fault known: Undo can outlive the delete (toast pauses on hover, the page timer does not) | fix, save |
| H10 Campaigns | builder-2 | Plan approved (H10a the campaign, H10b the people; send once a day 14:00 UTC; say plainly when the email service is missing; one shared may-we-email check ready for the opt-in rule) | build after H2/H3 |

Queued behind A16: E-k private withdrawn note (staged, tested), F-3 nets side by side (lib function offerNets.ts written, unused), E-f1 real tag rename (schema), email opt-in S1-S3 (staged), S3 (net sheet "old price" line skips a sheet that uses an offer's price).
Before these switches go on: contactTabs/contactCompose (links to Deals/Showings must be gated; split the compose block); agentWebsite/portal (overlap).
For Colin still: a read-only member sees the task form from Today (one-line fix, asked); stage names (item 1); sign-in sheet columns (35); weekly email says "on RealPlatform".
Pretend accounts to remove at the end: every buildbot.pat.* account, including the one walk 10 may have made.

H3 Notifications review result (arrived as work stopped): safe to save with the switch OFF; before `alerts` is switched on: MUST: the bell asks for the unread count on every dashboard page, and on the sign-up page (no workspace yet) that throws and breaks sign-up: unreadCount must return zero when there is no workspace, with a test. SHOULD: close the Undo message the moment the delete is sent (it can outlive the delete); badge colour `bg-gold-bright text-forest` for contrast. Nits: "already removed elsewhere" treated as done; a hidden row still counts for six seconds; "Yesterday" means 24-47 hours; seed data order; each row's buttons need distinct names.

builder-2's stopping note (arrived after the connection came back): nothing committed or pushed. Tests green one file at a time: phase2 19, templates 5, campaignTemplates 4, mergeFieldSafety 13, template-screens 17, template-form-editor 2. BOTH TYPE CHECKS NOT CONFIRMED since the S1 edits (the run was killed for low memory): run `tsc -p convex` and `tsc -p .` once before anything is saved.
- Security fix (4 files): complete; still needs its review (reviewer-13 was cut off mid-probe).
- H2 fix: M1 done (editor rebuilt when the saved version is loaded; real-editor test added). S1 done (body cap 50,000 bytes, at most 100 templates, list returns no bodies; campaigns/page.tsx minimally adapted). Nits done except break-words on the read-only heading. HALF DONE: the server refuses a save based on an older version (basedOn), but the form does not send it yet, so it has no effect. Tests owed: basedOn, byte cap with multi-byte text, the full list, campaigns past 500.
- Then H10a (cron to 14:00 UTC; check what else shares that cron entry).

builder-3's stopping note: nothing committed or pushed. Its last check run was killed for low memory.
- A16 S12-S14: complete, green (112/34/47/10), already pushed to dev; needs the fix-only check and a fresh newcomer walk.
- E-f2 fix: HALF DONE, server side only (tagText.ts tagsToStore and caps 50/60; tagChanges.ts cleans only tags not already stored, rename applied first; call sites pass stored tags; public sign-in never refused). THE TAG TESTS HAVE NOT BEEN RUN ON THIS and the dev backend does not have it. Not done: the screens ("Already tagged as" in the stored spelling, Add greyed for only commas, cap message under the boxes), the byte-for-byte tests, lint, app tsc.
- E-f3: only in /private/tmp/claude-501/s/608946262647/scratchpad/ef3 (may be cleared by a restart); must be rebased onto the new withTags before it lands.
First step back: run the tag tests and both type checks, one at a time.

## 2026-12-09 late evening (after the connection came back)

Saved: 6a50106 security (campaign step templates) · 76855e2 H2 Email templates (switch off) · 58fd7e2 E-f2 tags on commas · H3 Notifications (switch off; reviewed safe to switch on; a newcomer walk is owed first).
PROJECT-WIDE NOTE (reviewer-15): Convex replaces a plain `Error` message with "Server Error" in a PRODUCTION deployment. Every sentence a screen shows from a thrown mutation reads well only on dev. Before launch: throw ConvexError for messages meant for people (or have screens check first), and audit every toast that shows err.message.
Later: hide the menus and the bell while a person has no workspace (every menu link throws there today, not new). Notifications dismiss should return quietly when the alert is already gone.
In progress: A16 net sheet (walk 11 running; S15 option (a) waits for it) · E-f3 tag suggestions + import page cap check (builder-3) · H10a Campaigns (builder-2).

## 2026-12-09 about 10:45 pm

Saved since the last note: 8916050 tag suggestions + import tag box limits · 3b41ba1 open house sign-in limit 20 · 7c8b9f0 real tag rename + open house visits on the contact (schema.ts whole) · 932245a Today's To get back to. convex/_generated/api.d.ts is deliberately NOT saved yet (it names modules of unsaved sets): save it with the last of Campaigns / net sheet.
B28 (a note is not contact) was already built in 7bb4414: closed.

NEEDS THE OWNER
- A24 (no picture post download without a brokerage name): built, unsaved, and INERT: a missing brokerage is replaced by the workspace name ("<name>'s Real Estate") in convex/personalize.ts agentCard, and Personalize then saves that as if typed. The flyer's own "brokerage missing" stop (adCheck.ts:78) cannot fire for the same reason. Fix = drop that fallback, which also changes flyers, seller PDFs, the showings update and Personalize: needs his yes.
- A25: a cost made while the assistant is writing or changing social posts at the moment a house is deleted is not kept (the social tool is not to be touched). Ask if he wants that one change.
- A14 part 2: which "people interested in a house" he meant. C43: delete for good vs archive. B36: which Live box links. B29: what happens at the plan's send limit.
- CLAUDE.md rule 5 still says 5/min for open house sign-in; the code is 20 (his number).
- Before real clients get a campaign email: one walk with a real Resend key and his own addresses, incl. a bounce and an unsubscribe.
- The contact block uses the sign-in email when no email is saved (may be personal).

IN FLIGHT: A16 net sheet (walk 11 still running; S15 and F-3 staged behind it) · Campaigns M1-M4 + unreachable retry (builder-2; then fix-only review by reviewer-13, then a walk of Templates + Campaigns) · B37 seller price message (plain-name greeting owed, then save) · A25 (builder-3) · A19 held for H13.
Walks owed for sets saved on review + tests only: everything saved 9 December.


## 2026-12-10 about 12:15 am

Saved since the 10:45 pm note (local only): d4e22c6 B37 seller price message · 8e19911 A25 deleted-house cost · 659f609 A16 net sheet from an offer · 52f615d S15 · 22c0e0c Campaigns H10 (switch off) · 7282d03 net sheet walk fixes · 0c3f791 A25 follow-ups · 1e610ca H1b Activity · e4a6246 Activity fixes · d471793 Campaigns backstop F1 + N1-N4 · f09f45d H1a Timeline · c8acc69 F-3 nets side by side + S16 · 3e60204 note box + Undo · b0048cd evening test fix.
LOCAL ONLY, NOT SAVED: src/lib/feature-readiness.ts has templates, campaigns, alerts set true for walk12 and for the owner to look. Save as on only if the walk grades B or better; otherwise set back to false. Its test fails meanwhile (expected).
UNSAVED, IN REVIEW: H4 Team + live join step in dashboard-guard (reviewer-15 Parts A-B) · texting-details privacy fix + account ids (Part C) · H5 Texting screen + sign-up wording (Part D) · E-k offer note + slip fix, saved WITH auth.ts/lib/team.ts (reviewer-13) · Campaigns settleAfterClosing · E-f1b tag rename follows newsletters · S1 email agreement record · nets S17-S19 (a0bf698) · Offers PDF long-name fix and the two contact tabs left out (builder-3, save with nets S17).
STAGING ONLY: email opt-in S2 + S3 (/Users/colin/claude-staging/murging-2026-12-09), landed only on the owner's answer about agent-recorded agreement.
IN PROGRESS: H6 Deals Set A (builder-2); Sets B, C after. contactTabs goes on after the two tabs are saved and a walk.
PUSH RULE (after a half-built push at 23:14): before every dev push, both builders say their convex/ is safe, and tsc -p convex is run.
Walk12 pretend account must be removed afterwards (see its report).

## 2026-12-10 about 7:55 pm (two builders, fresh reviewers; the owner's site is down)

State for a new session to carry on from. Everything below is saved on `murging`; about 35 commits are ahead of origin (the owner pushes with `! git push origin murging`). The dev backend was pushed 14 times this evening, last at 19:48.

Stale lines above: A7, A17 and F-7 are done; "Social scheduler" and "behavioural score" under "Ask Colin before building" were answered 2026-12-09 and are built (hidden).

Built, reviewed and saved today, every one still HIDDEN behind its switch in `src/lib/feature-readiness.ts`:
- Sign-in chooser hardening; open house public sign-in page and the property "Open house" screen (limits, tablet idle rules, late answers); contact form phone rule.
- Tags: rename, merge and remove in the background; newsletters follow tag changes (also when a change is given up); one tag starts one campaign; a hand save during a running change counts only what the agent changed. `TAG_STARTS` is still off.
- Billing page told truthfully; Team; Texting form; Integrations list; platform admin screens (need the Clerk public-metadata mark, steps on the owner's list); Features page draft.
- Planned posts replaces the social scheduler; the pretend publishing and email-sync jobs are removed.
- Contact page Deals tab; the activity count replaces the old score job ("What they did in the last 30 days", no number; searches never raise a notice).

In flight at this moment:
- Planned posts follow-ups (ten small fixes): in review, unsaved in the tree (convex/social.ts, planned-*.tsx, docs/api-reference.md, two tests).
- campaignText.ts old-wording nit: checked by its builder, waits for a reviewer.
- tags.ts `givingUp` change (a given-up change keeps its row until newsletters are gone over): in a builder's own copy, not landed.

BLOCKED ON THE OWNER'S SITE: http://localhost:3000 has not answered since about 17:56 (EMFILE, too many open files). Only the owner restarts it. No newcomer walk has been possible since, so NO hidden screen may be switched on: every one above still needs a walk graded B or better, then its "Try this" entry (draft held in the session scratchpad, not in the repo).

Local only, never commit: `feature-readiness.ts` has templates, campaigns and alerts set true in the working tree for walks.

Before switch-on, remember: "Most active lately" is in the old order until the first daily recount (07:15 UTC); people told under the old score job can get one more notice; the Monday email starts the day a Resend key is set.

Still owed: remove the pretend accounts listed under "Pretend people the bot created" plus walk11, walk12, walk13; `trialManager:restoreEndedTrials` dry run on dev; refusal messages on eight finished property screens (needs the owner's yes).

### Added about 8:20 pm, same evening

Also saved since (all hidden): website contact form notice to the agent; deal file upload; the Domain screen told truthfully. In flight: Deals refusals and private deal files (open only for a signed-in member of the workspace), texting safety (8 am to 8 pm, three per number per 24 hours), blog editor server half.

Found, not fixed, for a later item:
- `src/lib/cloudflare.ts` has no retries at all (CLAUDE.md rule 3). Fix before a real domain is connected.
- `convex/usage.ts` `checkAndAlert` reads every notification of a workspace with `.collect()`; nothing calls it today. Bound it when the plan-limit job that will call it is built.
- Mail records kept for an agent's own address drop the MX priority (needs a schema field).
- Before Deals is switched on: one real try of opening an uploaded file with a real sign-in, and one file near 20 MB through the web host.
- Before texting is switched on: check the area-code table against the official numbering list.
- `rateLimit.cleanupExpired` is dead code (nothing has written to the old `rateLimits` table since 355c76a); do not schedule it. The live limits are in the rate-limiter component, whose rows never expire and whose `clearAll` goes by when a row was first made, so it can delete a limit still in force: do not schedule that either. Before the public website is switched on: give the per-visitor limits their own copy of the component and clear that daily (it also stops visitors' IP addresses being kept for good).
- TEXTING, LIKELY BROKEN AS WRITTEN (not proven; needs a real Twilio account): each workspace has a Twilio sub-account, but `smsActions.ts` signs in with the sub-account SID and the MAIN token (neither pair Twilio documents), and `http.ts` checks incoming signatures with the main token though Twilio is believed to sign a sub-account's webhooks with the sub-account's own token: every incoming text, STOPs included, would get a 401. Fixing the second changes the signature-check lines and how each sub-account token is held: the owner decides. Delivery status (`/twilio-status`, plan agreed 2026-12-10, not built) waits for it.
- `/twilio-webhook` handles incoming texts only, no delivery status: a text the service took but could not deliver stays "sent" on the Timeline. Before texting is switched on.
- `withRetry` treats a 429 as permanent and does not retry it (rule 3 says it should).
- Nothing acts on a START text: a stopped number stays stopped. Decide how someone is re-allowed.
- Texting: codes 522 to 529 and the newest overlays are from the builder's own knowledge; check the whole table against the official numbering list.

## 2026-12-14 about 11 am (the owner's site is up again; origin has everything to ee29806)

- The owner asked the bot to restart his site: it runs from the bot's session now (`pnpm run dev:frontend` only; never the backend watcher). He pushed 95 saves himself.
- Saved today, all hidden: Deals two-people check and its follow-ups (c5427a2, f664715, 4db3e4a); deal file clean-up, built and NOT scheduled (4a10c1b, 60f6d76); workspace hold for Newsletters (97d33e8, ee29806), Templates (819dcf8), Campaigns (93fed9f); Campaigns "Save anyway" covers only what was shown (416ee3a); visitor limits in their own limiter, cleared nightly (2713723).
- Walks: Templates walk 14 graded C (not switched on). Fixes with builder-2: empty name not seen, "Insert first name" eating typing (cause: the editor takes focus a frame late), wording, phone layout. Then a NEW newcomer walks it again. Campaigns walk 15 running. Still to walk: Newsletters, Alerts, Deals, Blog.
- Not built, the owner's decision (all on his list): the film-code change so the clean-up sees reels; scheduling the file clean-up and the deal date notices; the guard change; clearing the old visitor counts; the menu word "Marketing", Today, sign-up wording, the vanished welcome question; the QR screen.
- Host: the build a host runs passed (build:ci, Node 24, three settings); the owner signs up at Vercel himself.
- Pretend people to remove before stopping: walk 14 `buildbot.pat14.1601323+clerk_test@example.com`, walk 15 (address in its report), and the earlier pat, pat12, pat13.

### To try by hand, with the site up (nobody has)
- Two real tabs, switch workspace in one: Templates, Newsletters, Campaigns (how the real backend orders its answers).
- Two real browsers on one deal: the "changed somewhere else" lines, "Save mine anyway", "Use theirs".
- Deals "Download all": a large ZIP on an iPhone, the ZIP opened on Windows, a hidden tab during a long download.
- Dates view at phone width; the Back button on New deal; Contacts opened in a new tab.

## 2026-12-14 about 3:45 pm (Campaigns and Email templates are ON; origin has everything to 219c7e8)

- SWITCHED ON for everyone (e7d28d5): Campaigns and Email templates, under Marketing. No email can go out: no email service. Try-these entries are on the owner's list. Every other switch is off; `src/lib/feature-readiness.ts` in the tree also has transactions, newsletters and contactTabs true LOCALLY for walks: never save that.
- Walks today: Templates 14 and 16 (C, C: finding it, blank phone); Campaigns 15 (C) and 17 (B); Deals 18 (B, the page "an A"); Newsletters 19 (D only because sending is off; the rest "a B"). Still to walk: Alerts, Blog; then Deals and Newsletters again after their fixes.
- Saved since 11 am: Campaigns walk fixes (796c26a, 6c13b44, d62be25), Templates walk fixes with "a template written from a campaign comes back as its next email" (c56fc8e), two stale tests in finished parts corrected, tests only (5806d5d), Deals walk fixes part one (710e251), Newsletters walk fixes (219c7e8, ecfe3f0).
- In the tree, pushed to dev (42nd push, 3:43 pm), in review, NOT saved: Deals walk fixes part two (one closing date through an optional `closing` mark on a checklist line, "Under contract" shown for pending, the stage asked on New deal, "Closed on", timeline lines for dates). 14 files, all Deals' own.
- The whole suite and a root tsc ran clean at about 2 pm (3,661 passing after the two stale tests). The machine holds if exactly one heavy thing runs: before each run `uptime` and `pgrep -fl "node.*vitest|node.*tsc"` in a separate command.
- The owner asked about automated texting (3:40 pm): told what exists, what he must do first (attorney, Twilio, tell the bot before any agent gets a number), and offered text steps in Campaigns against a stand-in. He answered at about 3:50 pm: "add the text steps to the queue now". QUEUED and with builder-2 (plan first): text-message steps in Campaigns, behind a new switch that is off, through the existing sendSMS consent and registration gate, nothing able to send; no change to consent wording, STOP matching, webhook checks or the sub-account sign-in.
- Found in finished parts, on the owner's list, nothing changed: the welcome question vanishing (four testers; the cause of blank names and phones in emails); the menu word and Today not mentioning email; Today and Tasks not knowing deal dates; one client name per deal; the "drip campaign" card on the welcome checklist; the leave warning's split-second gap; the first new contact staying on the list.
- Pretend people to remove before stopping: pat14 `buildbot.pat14.1601323+clerk_test@example.com`, pat15 `buildbot.pat15.3487997+clerk_test@example.com`, pat16 `buildbot.pat16.6970177+clerk_test@example.com`, pat17 `buildbot.pat17.2763964+clerk_test@example.com`, pat18 `buildbot.pat18.6021984+clerk_test@example.com`, pat19 `buildbot.pat19.7526858+clerk_test@example.com`, and the earlier pat, pat12, pat13.
- The owner, about 4:05 pm: "can we get the most needed things done first" and then "yes to all three": (1) fix the vanished welcome question (the guard sends an owner who has not answered back to the one question, prefilled; no skip); (2) rename the menu group "Marketing" to "Email" and add one line on Today when there are no campaigns; (3) Today shows deal dates once Deals is on. Text steps in Campaigns are PARKED behind these (plan approved, nothing written). Order now: welcome question, Deals finished and on, walks of Alerts and Blog, the site on a server (he asked the bot to take Vercel over), Billing, then text steps.

## 2026-12-14 about 4:40 pm: what is left (93)

Made by builder-2 from the four lists, checked against the code and the 57 saves of 14 December. 33 ready, 19 ready with a stand-in, 38 need the owner, 3 never. [checked] = seen in the code; [inferred] = from the lists or file names only. Sizes: small, a day, more. In the owner's order: Deals switched on; walks of Notifications and Blog; Billing; text steps; the rest.

### Ready (33)

Deals switched on
1. Other people on a deal (deal-people.tsx, builder-3): in fix review. small
2. A second newcomer walk of Deals after today's fixes, the people and Today's dates; then switch on `transactions` with `taskLinkTransaction`. small
3. Contact page tabs (`contactTabs`: Household, Timeline, Activity, Deals): walk with Deals, switch on together. small
4. Under contract on a property offers to open a deal linked to it (to-do "Link a property to the transaction checklist", listed twice; queue #23). Not started: the property page has no deal link [checked]; a deal already holds a property. a day, backend
5. A record for each deal document, slice 1: a status and a history that cannot be edited (to-do Contract documents; queue #34). Versions and five-year keeping later. Upload, private files and Download all are done. more, backend

Walks of Notifications and Blog
6. Notifications: walk, then switch on `alerts`. The bell's count is already zero with no workspace [checked]. With it, untrue words: convex/stripe.ts "Payment failed. Please update your payment method to avoid service interruption." (nothing is interrupted). small
7. Notifications: dismissing one that is already gone returns quietly. small
8. Blog: walk, then switch on `blog`. The screen already says the website is not online [checked]; posts are readable nowhere until the agent website is on. small

Billing
9. Billing says only true things: done cabc609.
10. Ending trials (trialManager expireTrials) reads every workspace with `.filter().collect()`: bound it with an index. small, backend
11. An in-app notice three days before a trial ends (to-do "Billing"). Not found [checked]. small, backend

The rest
12. Integrations screen: an honest list, built [checked]; walk, switch on. small
13. Showings screen (every house's "get back to"): walk, switch on. small
14. Planned posts (`social`): walk, switch on. small
15. Import insights (`importInsights`): walk, switch on. small [inferred]
16. A4 "Is this already listed?" for a house brought in from a live listing (owner's yes 2026-12-08; not found [checked]). small
17. C43 showings and offers kept (archived) when a house is deleted (owner's yes; no archive field [checked]). a day, backend
18. A11 / #41 photos attach as they upload, the "added before the upload was interrupted" line, leftovers cleaned (owner's yes; plan by builder-2 2026-12-08; not built [checked]). a day, backend
19. A10 ask the brokerage's name the first time a flyer is made (owner's yes, plan first); then C39, the licensed name in the email footer. a day
20. Open house sign-in page: match a returning visitor by phone too (to-do; queue #29). The paper sheet already does [checked convex/openHouseVisits.ts]; the public page by email only [inferred]. small
21. Agent website: page titles and descriptions for search engines; only the listing and search pages set them [checked]. small
22. Agent website: say plainly that viewing activity is shown to the agent; no trackers before consent (queue #32). Not found [checked]. small
23. Accessibility test of the site templates (queue #33). a day
24. Wire fraud: strip bank details from anything sent and show a fixed warning. a day
25. Terms accepted at sign-up: keep the record; the words are the attorney's. small
26. Homestead filing reminder on Closed (queue #39); not in the stage list [checked]; it adds a step to the finished stage list. small
27. Platform admin tools: extend a trial, give a credit, change a plan, switch an account off, each logged (queue #30); none found [checked]. "View as the agent" is the owner's. more, in slices
28. Refusal words that survive a live backend (ConvexError) on the hidden screens; the eight finished property screens wait for the owner. a day
29. `withRetry` treats a 429 as permanent (rule 3). small
30. `src/lib/cloudflare.ts` has no retries (rule 3), before a real domain. small
31. Mail records for an agent's own domain: the priority field (schema, optional), before email from the agent's own address. small
32. Remove the pretend accounts (pat, pat12 to pat19, walks 11 to 13). small
33. `trialManager:restoreEndedTrials` dry run on dev (owed since 2026-12-10). small

### Ready with a stand-in (19)

- S1. Text steps in Campaigns behind their own switch, nothing able to send (plan approved, parked). Twilio. more
- S2. Receipts with a yearly total inside the app. Stripe. a day
- S3. Trial-end reminder by email (after 11). Resend. small
- S4. Newsletters: record opens and clicks (name fields and the editor are done [checked]). Resend. a day
- S5. Just-listed email (listed twice in the to-do list). Resend. a day
- S6. Open house welcome email. Resend. small
- S7. Seller update by email on a set day. Resend. a day
- S8. Reminders by email or text. Resend, Twilio. a day
- S9. Compose email on the contact page (`contactCompose`, split from texting). Resend. small
- S10. Headshot and bio from the agent's website (queue #8). The assistant (a few cents). a day
- S11. A deeper wording check beside the flyer's (queue #15). The assistant. a day
- S12. Type the address, facts fill in: `src/lib/leepa.ts` is mock data only [checked]. Lee County records. more
- S13. Forward an email to create a property. Resend inbound. more
- S14. Checking helpers on uploaded deal documents (never contract wording). The assistant. more
- S15 to S19. MLS, only when other brokers' listings are shown: the source MLS, office and agent on each listing (small); refresh every 12 hours with "last updated" (small); each MLS's credit, disclaimer and logo (small); a record of each broker's approval per MLS (a day); withdrawn, expired and cancelled listings and private fields never shown (small). The MLS feed.

### Needs the owner (38)

Deals
- O1. Schedule the deal date notices (e408c95); one or two per date; a link to the deal (changes the finished Notifications screen).
- O2. Schedule the deal file clean-up (4a10c1b); may the film code change first so it sees reels.
- O3. Tries by hand before Deals is on: upload and open a file; one near 20 MB on the web host; Download all on an iPhone and on Windows; Dates on a phone; two browsers on one deal.
- O4. May a deal with documents be deleted (five-year records; attorney).
- O5. One line on Tasks: "N deal dates are due this week".
- O6. Which inspection line carries the date; lock a closed deal (recommendation: leave it).

Billing
- O7. The six Billing questions, and the yes for the two fixes below the Stripe webhook's signature check.
- O8. Plan numbers and what happens at the limit (B29). The "Sends are blocked" notice in convex/usage.ts is used only once that is true.
- O9. Prices never confirmed; the public pricing page's untrue claims.
- O10. A Stripe account and its settings.
- O11. A plan step in sign-up (only the older developer-only steps have one). Recommendation: no.

Text steps
- O12. The ending on campaign texts, which number, what happens at the plan's limit (attorney).
- O13. A Twilio account; the sub-account sign-in and incoming signature lines; delivery status; sending the carrier application.
- O14. Texting consent for the attorney: per phone number, STOP words, START, a link for existing clients, a couple sharing a phone, either number, a tick from an existing contact, replies counting toward three, a retry that may send twice, the consent box on the client register page.

The rest
- O15. Which hidden screens stay; remove Audiences (recommendation: yes; its export file is empty).
- O16. QR codes screen: wanted at all.
- O17. Open house sign-in page public: his yes, Turnstile, a real address; then the QR sign (queue #19 slice 2).
- O18. Agent website and client portal: a real domain, Cloudflare, client accounts and search (MLS), whose details in a team.
- O19. Platform admin: the Clerk mark (his steps); "view as the agent" (advised against).
- O20. Team: one real invitation.
- O21. Email: Resend key, link secret on the real backend, mailing address, reply-to address, a real from-address, one live walk, click tracking off.
- O22. Who may be emailed: agent-recorded agreement, imports, paper visitors (attorney). `TAG_STARTS` waits for it.
- O23. Email, for the attorney: an Advertisement line, the licensed name in the footer, one-to-one email after an unsubscribe (C40; still refused today [checked]), a confirmation email for an open house sign-in, the "By registering" line.
- O24. The Monday email: reword "Hot Leads (Score > 70)" or give it an off switch before the Resend key.
- O25. Activity count rules: searches, paper sign-ins.
- O26. Remove the brokerage stand-in ("<name>'s Real Estate"), so the picture post and flyer stops can fire (A24).
- O27. Changes to finished tools: #13 own checklist steps, #16 wording check on posts and the description, #17 flyer tick, #18 9:16 story shape, #20 reel caption with Copy (the queue says ready; it changes the reel maker), #21 Content page watch and download, an email signature in Personalize, which launch kit pieces per listing.
- O28. The "Blocked" list above (flyer, writing style, video maker, picture posts): which, if any.
- O29. Refusal messages on the eight finished property screens.
- O30. Typed words lost when the sign-in check fails.
- O31. The leave warning's split-second gap (shared code).
- O32. Walk findings in finished screens: a stage name moves the house; unknown words; Prep "(done)" without Approve; the own-colour ring; Personalize's Save words, emails in its sentence and a Saved word; "45 of 60"; the first contact stays on the list; the contacts count, Last, newest first; tags in the import preview; Marketing and More menus overlap; a marketing choice on New Contact; the "drip campaign" checklist card; "organization" and "workspace"; menus and bell with no workspace; a look-only member told first; Mailing address Saved and a way back; campaigns on the contact page; the first campaign email the same day; people counts on Campaigns; the Live box links (B36); the 8-photo message every visit.
- O33. Smaller product questions: Tasks in the menu; Gmail, Outlook and Calendar; replacing photos when a promo video exists; fill-in clearing the usual type; walkthrough order automatic; a bounce and Last contacted; the website's brokerage or the workspace name; a stopped person ticking again; designed newsletters plainer; a link to an inactive house; the open house sheet's six choices; what the open house sign carries; clearing a withdrawn note; showings booked for later; the "Seller update sent" step; Planned posts' three questions; names saved as the workspace name; old visitor counts; the unsubscribe link's visitor counts.
- O34. Music licence on reels, or silent export said on screen.
- O35. Privacy and Terms untrue; the Features page and its cost line; a written data breach plan; an accessibility statement; the sign-up terms' wording.
- O36. Attorney and expert list: the Zillow link import, Florida stage steps (#36), small print by state, the net sheet and offer sentences, the showings fair housing line, ShowingTime terms, title companies, five-year showings and offers, a fair housing reader, trademark, insurance, tax, Florida Realtors forms.
- O37. Services: property data (also comparable sales), FGCMLS and the other feeds, when to share one MLS copy (CLAUDE.md: per workspace until 50 agents), Dropbox and Google, Meta, video maker hosting and storage, the checking-service keys, Sentry, Vercel, production Convex and Clerk, a real domain, rotating the Clerk test key, push and merge, the done-for-you setup.
- O38. Tries only he can do: the real-listing, real-flyer, real-video and real-export tries in the to-do list; Safari Back; the Convex plan warning; the "Try these" list.

### Never (3)

- N1. "Do not build: AI that writes or rewrites contract or addendum wording": moved to Dropped.
- N2. The parked "Map on property search": the removed feature "Map view on property search".
- N3. Lead scoring as a number: "'Likely to sell' prediction scores". The activity count stays a count (F-5).

### Ticked or noted in the to-do list today

Weekly seller update (b560c9a); Campaigns (e7d28d5); deal documents (d2f5d47, c0d3c19); sending hours and the three-a-day cap (b96b93a). Noted, still open: newsletters (opens and clicks), deal reminders (scheduling), onboarding steps, agent website (search titles), open house QR code. Done earlier in the tables above: A2, A5 (photo strip), A6, A13, A14, F-2 (d5a45ac, 932245a, 7c8b9f0). A12 not confirmed.

### Hidden switches (`src/lib/feature-readiness.ts`: 30, templates and campaigns on, 28 off)

| Switch | What stands between it and on |
|---|---|
| transactions, taskLinkTransaction | ready 1 and 2; O3 |
| contactTabs | a walk with Deals |
| newsletters | O21, O22; a walk after the fixes (walk 19 graded D only for sending) |
| alerts | ready 6 |
| blog | ready 8 |
| social | ready 14 |
| showings | ready 13 |
| settingsIntegrations | ready 12 |
| importInsights | ready 15 |
| settingsBilling | O7, O10, a walk |
| pricing | O9 |
| features | O35 |
| settingsTeam | O20 |
| settingsTexting, contactTexting | O13, O14; the area-code table checked against the official list |
| contactCompose | O21, O23 |
| verifyBadges | the checking-service keys (O37) |
| behaviouralScore | the client portal for its signals; O24 |
| settingsDomain | a real domain, Cloudflare; ready 30 |
| settingsWebsite, agentWebsite | O18; ready 21 to 23 |
| portal | O18 (client sign-up says a link was sent and sends nothing; search is empty) |
| qr | a real web address |
| qrcodes | O16 |
| openHouseSignIn | O17 |
| audiences | O15 |
| admin | O19; ready 27 |

Outside that file: `TAG_STARTS` (convex/lib/campaignStart.ts) off until O22; the deal date notices and the deal file clean-up are built and not scheduled (O1, O2); the text steps switch does not exist yet (S1).

## 2026-12-14 about 7:30 pm: state of the Ready list (numbers are the 33 above)

On: Deals, the task link, Campaigns, Email templates, and now Blog (walk 22 graded it B). Notifications graded C twice; fixes from walk 22 are saved and a third short walk is planned.

Done since 4:40 pm:
- 1 people on a deal; 2 Deals walked and on; 5 the document record, slice 1 (status, history the app cannot edit, removed documents, Inspection line, Clear data on the test backend clears the history).
- 6, 7, 8 Notifications fixes (a notice goes once its cause is fixed, names its screen, one truthful waiting notice; paused-send notice points to Resume; a returning cause stays unread) and Blog fixes (writing box shows formatting for Blog only, link box follows the chosen words, list and address rules). Blog is on. Blog small fixes from walk 22 are with builder-2 (address follows the title, a line for a title already used).
- 16 A4 "Is this house already listed?" on Add a house (two reviews).
- 21 agent website page titles and search-engine rules (all pages had none), with its follow-up.
- 30 Cloudflare retries with a 10 second limit per request; 31 the mail record's priority.
- Contact tabs fixes (the deals a person was picked onto, the Timeline's true words, who may undo a call) and the Admin nits. Showings: checked clean, one test added.

Parked for the owner (each is in his Decide list): 4 a house under contract offers a deal (plan and 17 tests ready; the house's checklist step would tick itself); 17 C43; 29 the retry helper (only hidden texting changes; a second fault beside it); the unknown website address (canceled customers would get "page not found" too); 27 "Extend a trial" (planned; Billing's ground); the writing box on Email templates and compose; admins undoing others' calls.

H15 looks stale: no impersonate or re-sync is in the admin files.

Left that the bots can do alone:
- Walks, then switch on: 3 contact tabs (switching on changes the finished contact page: owner), 12 Integrations, 13 Showings, 14 Planned posts, Notifications (third walk).
- Builds: 18 photos attach as they upload (a day), 19 A10 (plan first), 23 accessibility test of the site templates, 28 refusal words on the hidden screens (a day).
- 10 the bound on expireTrials was done earlier today.

Not for the bots alone: 11 (Billing), 20, 22, 24, 25, 26, 32, 33.

Walk notes: every walk script opens a new browser session, so "type, leave, come back" must be one script. Never run dripProcessorActions:processDueEnrollments to make notices: it goes over every workspace. Seed with dripProcessor:alertSendingWaits and dripProcessor:recordFailedSend for the one workspace.

## 2026-12-14 about 8 pm: Notifications PARKED after three walks (C, C, C)

Walks 21, 22 and 23 each graded the bell C. The screen stays hidden (`alerts: false`). What worked every time: the mailing-address notice takes you to the box and goes by itself when the address is saved; Remove and Undo; phone width. What walk 23 still found:
- The paused-send notice never goes or changes after the person is resumed: it keeps saying "paused… press Resume" when there is no Resume button. It needs the same "out of sight once fixed" rule the mailing notice has (hidden while that person is no longer paused in that campaign).
- "Open Campaigns" opens the list, not the campaign the notice names (place is a fixed list; it would need the campaign's id on the notice).
- A cause that returns after the notice was marked read or removed does not ring the bell until the next morning's run.
- "Open contact" marks its notice read, "Open Settings" does not (deliberate since walk 22, but it reads as inconsistent).
- The combined waiting notice mixes the agent's job with ours in one paragraph; the tester read it twice.
- Nothing on Today mentions what the bell holds.
- Staging only, not the app: the walk's notice said the email service "refused" the email while Campaigns said it is not connected (recordFailedSend was called by hand).
Not to be walked again without the owner's say. The fixes above are bot work if he wants it finished.

## 2026-12-14 about 9 pm: where the bot stopped

- ON since tonight: Showings (B), Planned posts (B+), Integrations (B), walk 24; a8cec66. Blog on earlier (38fdefe).
- Queue 28 (refusal words on hidden screens): Newsletters and Team done (6e98874). QR codes and Audiences left alone (QR is not built until the owner says; Audiences is recommended for removal). Billing, Website, Texting, Portal not for this item (closed, live or price).
- A11 photo upload: slice 1 done (53fd92f). Slice 2 (the "interrupted" line) PARKED for the owner: it changes the finished property backend; plan is in builder-3's last message and on the Decide list. Slice 3 (cleaning leftovers) parked for the owner (a job that deletes uploads).
- Notifications PARKED after three walks (see above).
- Waiting on the owner, live files: convex/auth.ts:138 getWritableOrg plain Error; websiteSettings updateMailingAddress line 111; convex/properties.ts ~505.
- Whole suite at 20:42: 258 files, 4134 passed, 1 skipped, none failed. tsc clean at 20:41. Convex dev pushed 20:36 (60th).
- No ready bot-alone work is left that does not wait on a Decide entry.

## 2026-12-15 about 4 am: after the owner's "yes to all of them"

Read as "do what you recommended". Done and saved: Done button on the all-showings list, Today's planned-post line, Integrations renamed Connections (12db95b); sixteen placeholders off the website pages (63c3148) and two label gaps (e6bf4d2); the lost-sentence fix in auth.ts, websiteSettings.ts, properties.ts and eight house screens with serverRefusal (b5a3bdb, reviewer: SAFE TO SAVE, no findings).
- NOT covered by a general yes, asked by name: property-reel-maker.tsx and property-social-posts.tsx (same one-line helper change); the flyer brokerage line (personalize.ts); C43; darker input borders; Billing's six questions.
- Next: contact tabs walk and switch-on at B; a house under contract offers a deal (plan and 17 tests).
- MACHINE: 8 days up, about 7 GB of swap in use. The whole suite took 18 and then 31 minutes instead of under 3; the second time six test files could not even start (each then passed alone: 1, 108, 9, 136, 4, 13). The first slow run reported one failing test whose name I lost; no test failed in the second run. A whole-suite run is owed after the Mac is restarted.

## 2026-12-15 about 6:15 am: handover note, in case the session is closed or the Mac restarted

- IN THE TREE, NOT SAVED: "a house under contract offers a deal" (owner said yes), being built by builder-2 from its 19-test plan. Backend is in and pushed (convex/schema.ts transactions.propertyId; convex/lib/deals.ts; convex/transactions.ts create with optional propertyId, updateStatus let-go and take-back, houseForNewDeal; convex/__tests__/dealFromProperty.test.ts 14/14). Screens still to do: transactions/new/page.tsx, deal-form.tsx, and in property-workspace.tsx one changed line (the "Tool coming soon" badge) and one added link block. Before saving: tsc, a reviewer (it touches the finished house page), then commit by file name. A new session should check `git status` and finish or review what is there, not start over.
- Owed after a restart: one clean whole-suite run (`npx vitest run --maxWorkers=2`); the contact tabs walk (switch on at B or better).
- Waiting on the owner by name: reel maker and social post tool error line; flyer brokerage line; C43; darker input borders; Billing's six questions; push; Vercel sign-in check.
- To bring things back: site `cd /Users/colin/orca/workspaces/keystone-platform/murging && pnpm run dev:frontend`; then in a new Claude session in that folder say "run the bot".
- The owner wants his model allowance to last: see the memory note "Save the model allowance".

## 2026-12-15 about 9 pm: contact tabs, walk 25: C (first walk), still hidden

Whole suite clean at 20:28: 278 files, 4247 passed. Walk 25 (Sonnet) graded the contact tabs C. Worked: Timeline with filter and search, empty states, note, call logged and shown, Deals tab, Activity's honest empty words, phone width, everything from the old page still there, and "Start the deal" from the house (prefilled). Findings for the fix set (hidden parts, bot work): a closed deal's card says "Closed on …" and "Planned for …" at once; a half-typed call is lost on switching tab with no warning (the note box keeps its text); a logged call cannot be corrected or removed once the toast has gone; Back from a deal returns to the first tab, not Deals; the first tab is named "Household" but is the details page; "Call to them" wording; the line "Replies to emails are not shown here." For the owner (finished parts or product shape): a household holds only ONE other person, typed into Edit contact, and the tester overwrote the one there without knowing (restored); no "how long" on a call; Maria's Timeline does not show deals starting; a deal started under contract still lists listing-stage checklist items; a house under contract with no seller linked gives no hint to link one before "Start the deal".
Left in the pretend workspace by the walk: a call and a note on Maria, 2215 McGregor Blvd under contract with Maria as seller, its deal.

## 2026-12-15 about 10 pm: where the bot stopped, and why

- Saved and ON today: contact tabs (walks 25 C, 26 B; ee0300c). Saved: a house under contract starts its deal (f79dece); reel maker and social post tool error line (552f516); contact-tab fixes (1372622).
- Whole suite at 21:20 with everything saved: 4278 of 4279; the one failure is a 5-second time-out in test/unit/deal-page-editing.test.tsx (108 tests) that moves between tests under load and passes alone on a calm machine (108/108 in 12 s). Tidy-up owed: a longer per-test limit for that file.
- Walk 27 (Newsletters, first walk) did NOT happen: the dev server hung compiling /dashboard/newsletters with load 15 to 34 and about 8 GB of swap in use. Another program on the Mac (a node tool under ~/.hermes driving its own test browser) was busy at the same time; not the bot's, left alone. The bot restarted its own dev server (new task; log scratchpad/site.log) and it answers again. `newsletters` is back to false.
- NEXT, after the Mac is restarted: walk Newsletters (goal text is in this session's walk 27 brief: December market update, who gets it, count, preview, schedule next Tuesday 9 am, does it say plainly that email is not connected), then Team. A signed-in profile for Pat is at scratchpad/walk27/pat-27 if the scratchpad survives.
- Waiting on the owner: Decide entries added 2026-12-15 (households of several people; "Had been planned for"; removing or editing a call later; the smaller ones), plus flyer brokerage line, C43, darker borders, Billing's six, Resend, Stripe, Twilio and the attorney, Vercel sign-in check.

## 2026-12-15 about 11:15 pm: Newsletters walk 29: B-, stays hidden until email is connected

Whole suite at 22:49 with everything saved: 295 files, 4362 passed, none failed. Walk 29 (Sonnet) graded Newsletters B-: writing, who gets it with a true count, the "left out: asked not to get emails" line, the preview (name, mailing address, unsubscribe line, "Show it as Rosa Diaz"), draft kept, leave warning, delete, empty state and phone width all worked, and the screen said BEFORE any work that nothing can be sent and whose job that is. It could not schedule or send (buttons disabled while the email service is not connected), so the half of the screen that matters most cannot be walked yet. Fix set (hidden; builder-2): the notice "Add your email address in Personalize" shows although Personalize already holds the sign-in email until Save is pressed there (untrue); paragraphs have no space between them in the box and the preview; "Save and go on" stays on the page; a tag reads "Past Client (2)" while one of the two is left out. Owner's: pick by name; chips instead of {{codes}}; show the day-and-time picker while sending is off. Switch-on waits for Resend, then a second walk of scheduling and sending.
Pretend workspace now also holds Rosa Diaz and Ken Ito (Ken's marketing emails stopped), Maria's household (Tom, Diego, Rosa Alvarez), a mailing address.
