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
| 19 | Open house QR code and sign-in sheet made from the property | Launch kit | medium | yes | slice 1 building (builder-3): paper sign-in sheet, typing in, who came; two reviews, safe to wire in; wiring now. Slice 2 (QR sign) needs the owner: real domain, bot-check keys, the sign-in page made public |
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
| 35 | "New price" on a Live property: price history and a relaunch with the existing posts | Build list #4 | large | yes | ready |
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

## Pretend people the bot created
- buildbot.pat.0050165+clerk_test@example.com ("Pat Palmetto Homes"; two test houses)
- buildbot.pat.2227411+clerk_test@example.com ("Pat Rivers Realty"; one test house)
- buildbot.pat.3793815+clerk_test@example.com ("Pat Rivers Realty")
- buildbot.pat.9670364+clerk_test@example.com ("Pat Sandoval Homes"; one test house)
- buildbot.pat.4263471+clerk_test@example.com ("Pat Heron Realty")
- buildbot.pat.7181028+clerk_test@example.com ("Pat Rivera Homes"; one test house)
- buildbot.pat.0997011+clerk_test@example.com (sign-up left half done when the site went down)
