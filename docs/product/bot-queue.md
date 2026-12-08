# Build bot list

Last updated: 2026-12-07. Made from `build-and-dont-build.md`, `estate-vision-todo.md`
and what the bot found in the code. Colin's rules for this run: work the to-do list in
order; never change how a finished feature works (flyers, promo video, social posts);
keep the Heritage look; anything that needs him goes on `your-to-do-list.md`.

## Where the bot stopped (2026-12-07, night)

Colin stopped the run for the night. Everything is committed; nothing is half-written. To pick up:

1. **Contacts in pages (#25 slice 1, d2f601d): saved but NOT reviewed.** A review was under way when work stopped; get a fresh review first, fix what it finds, then walk it. The walk needs a 600-row synthetic CSV imported through the real import screen (the plan describes the file; it is not made yet). Slice 2 (pickers, Today, import summary) is planned and not started; slice 3 must be done before texting is switched on (a STOP reply must always find its contact).
   The review finished after work stopped. Verdict: NOT safe as is. Fix these first (send them to the builder, then a fresh reviewer checks the fixes):
   - MUST: a search longer than 200 characters makes the server refuse and the whole dashboard shows "Something went wrong!" (convex/contacts.ts ~244; src/hooks/use-contact-pages.ts ~33). Cap the search in the hook or return an empty finished page.
   - MUST: the name-order fill-in (contacts:backfillNameKeys) was run on the dev backend (9 contacts) but is written down nowhere. Add it to docs/deployment-guide.md beside normalizeLegacyEmails, so any other backend gets it; until it runs, older contacts sort at the top.
   - MUST: after a search with no matches, "Clear search and filters" shows "No contacts yet." and "0 contacts" for 300 ms (contact-workspace.tsx ~53; the hook sends the search 300 ms late). Send an empty search at once, or work out the empty messages from what was sent.
   - SHOULD: changing the sort, its direction or "Unsubscribed only" blanks the list and drops the open contact while it reloads; keep the previous rows and the open contact until the new first page arrives.
   - SHOULD: people with the same "Date added" or "Last contact" used to stay in name order; now they follow creation order. Add nameKey as the last field of those three indexes.
   - SHOULD: the hook's count of pages loaded goes stale after a quick double change of sort, so an exact count becomes "More than 2,000" or "found so far". Reset it whenever the paged query restarts.
   - Small: Next is enabled during the first load (it was disabled before); counts above 999 need a comma.
   - Not checked by the review: the other test files that call contacts.list (auth, phase7, security, productionBlockers), and the screen on a live backend and at phone width.
2. **Walks owed:** "Put in walkthrough order" and the usual photo order (7544c96; a walk was under way), and the team and usual-values blocks again after the empty-box fix (48d74a5; first walk graded D for grey example text read as values).
3. Then carry on with the table below. Run at most one builder, one reviewer and one tester together: the computer crashed once tonight from too many helpers.
4. The owner's site on port 3000 went down in the crash. Only one copy of the site can run from this folder; the bot's copy on port 3100 was stopped when the run ended.

Walked and passed today: "Read my website" (A), Add property (B on the fourth walk), Replace all photos (B), assistant cost card (B).

## Up next

Order: first anything that shows the agent something untrue, then the to-do list top to
bottom, then the build list.

| # | What | Section | Size | Needs backend change | State |
|---|------|---------|------|----------------------|-------|
| 8 | Headshot and bio from the same website (assistant, a few cents, stand-in for the test) | Getting started | medium | yes | ready (stand-in) |
| 41 | Adding a property: attach photos as they upload, so closing the tab does not leave a house with none; note an interrupted upload next time | Getting started | medium | yes | ready (changes the shared upload hook: plan carefully) |
| 43 | Record "stop emailing me" on a contact, with who and when (building) | Contacts | small-medium | yes | building |
| 44 | A spam complaint from the email service stops marketing email to that contact | Email, before any send | small | yes | ready (stand-in for the webhook test) |
| 45 | Newsletters: check every recipient belongs to the workspace (found in review; screen is hidden) | Security | small | yes | ready |
| 46 | Contacts: keep the page, search and sort when coming back from a person (one screen shared by the list and the person page) | Contacts | medium | no | ready |
| 47 | Contacts past 10,000 (slice 3): import duplicate checks and inbound text matching by index, tag rename in batches | Contacts | medium-large | yes | ready; must be done before texting is switched on |
| 13 | The agent's own checklist steps for each stage, reused on every property | Personalize | large | yes | ready |
| 15 | "Check more deeply" beside the flyer's wording check (a button that only adds; a few cents, stand-in for the test) | Launch kit | medium | yes | ready (stand-in) |
| 16 | The fair housing and facts check on social posts and on the listing description, advice only | Launch kit | medium | no | ready |
| 17 | "Property flyer" ticks itself on the Marketing checklist once the flyer is downloaded | Launch kit | small | tiny | ready |
| 18 | A 9:16 story shape for picture posts, beside the two shapes already there | Launch kit | small | no | ready |
| 19 | Open house QR code and sign-in sheet made from the property | Launch kit | medium | yes | ready |
| 20 | The caption and hashtags next to each reel, with a Copy button | Launch kit | small | no | ready |
| 21 | Content page: watch and download the film and reels, and download the flyer | Property page | medium | tiny | ready |
| 22 | Log showings and feedback on a Live property; a drafted seller update to approve and copy | Property page / Live | large | yes | ready |
| 23 | Moving a property to Under contract offers to open and link a transaction checklist | Property page / Live | medium | yes | ready (the deals screen is hidden) |
| 26 | Onboarding "bring contacts" step opens the working import | Old Keystone plan | small | no | ready |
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
| 37 | Seller net sheet with costs the agent types | Build list #8 | medium | yes | ready |
| 38 | Offer comparison sheet | Build list #16 | medium | yes | ready |
| 39 | Homestead filing reminder step on Closed | Build list #19 | small | tiny | ready |

## Done
| What | Saved as | Date | New-person grade |
|------|----------|------|------------------|
| Settings cost card: one figure for everything the assistant has cost, with a breakdown that adds up | see git log 2026-12-08 | 2026-12-08 | walk owed |
| Contacts load in pages so nobody past 500 is hidden (slice 1 of 3) | d2f601d | 2026-12-07 | reviewed twice, fixed (3e619af); walk under way |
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
