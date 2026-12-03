# Estate Vision: what is left to do

The running list of what Estate Vision still needs, in rough priority order
within each section. Tick items off here as they ship, and add new ideas at the
bottom of the section they belong to. Last updated 2026-12-03.

## Done so far

- [x] Own accounts: Clerk sign-in and Convex backend belong to Colin, not the Keystone developer
- [x] Properties: list, six stages, checklist per stage, details, photos, description
- [x] Today screen: tasks due this week and the next step on each property
- [x] Assistant reads photos and drafts the listing description (price shown first, $5 limit per property)
- [x] Paste or upload a listing to fill in a new property

## Getting started without typing (seamless ways in)

- [ ] **Type the address, facts fill in** from county property records. The codebase has a Lee County (LEEPA) lookup stub in `src/lib/leepa.ts`; check what it really does first. Other counties later.
- [ ] **MLS number import**: facts and photos straight from the MLS. Blocked on FGCMLS API access (see "Needs Colin"). This is the proper replacement for "paste a Zillow link".
- [ ] **Bring your contacts**: presets for Follow Up Boss, kvCORE and Google Contacts exports so the columns match themselves. Builds on the Excel/CSV import that exists.
- [ ] **Bring your brand**: paste the agent's own website address; pull in logo, headshot, colours and bio.
- [ ] **Photographer's link**: paste a Dropbox or Google Drive folder link and import the photos. Needs Dropbox and Google app sign-ups.
- [ ] **Forward an email** (MLS listing email, signed listing agreement) to a private address to create or update a property.
- [ ] **Done-for-you setup** for the first customers: they send their files, we set the account up by hand. No build needed, just a process.

Decided against: importing by fetching a Zillow page. Zillow's terms forbid automated copying and it blocks tools that try. Pasting the page's text covers the same need. (Have a lawyer confirm before saying anything public about this.)

## Launch kit (the Marketing stage of a property)

- [ ] Property flyer (printable one page) from the approved description and photos
- [ ] Social posts: captions for launch, open house and price change
- [ ] Open house sign-in QR code tied to the property, visitors land in contacts
- [ ] Just-listed announcement email. Needs a Resend account.
- [ ] Promo video (wide and tall) from the photos, ported from estate-vision. Needs the video model account and a worker to run it.

## Live and under contract

- [ ] Weekly seller update: showings, feedback and interest, drafted for approval
- [ ] Link a property to the transaction checklist when it goes under contract
- [ ] Comparable sales review for the "Win the listing" stage

## Assistant quality

- [ ] Run the assistant on a real listing with 8 to 15 photos and tune the description's tone (the first test read accurate but dry)
- [ ] Check the cost estimates against real listings (measured so far: about $0.03 per photo, $0.03 per draft)
- [ ] Record what the assistant spends on listing imports per workspace (today only per-property spend is totalled)
- [ ] Let the agent pick a writing style (plain, warm, luxury) for the description
- [ ] Group photos into a walkthrough order (estate-vision already does this)

## Product polish

- [ ] Decide whether Tasks leaves the menu (agreed menu was Today / Properties / Contacts)
- [ ] Click through the new screens signed in on a phone and fix what feels wrong
- [ ] Drag to reorder photos (today: arrow buttons)
- [ ] Show properties on the seller's contact page
- [ ] Empty-state walkthrough for a brand-new workspace

## Before real customers

- [ ] Production Convex deployment and production Clerk instance (today everything is the development setup). Find out what `keen-marlin-241` is.
- [ ] Real domain for Estate Vision; replace the `realplatform.com` placeholders
- [ ] Stripe billing on Colin's Stripe account (plans, trial, customer portal)
- [ ] Rotate the Clerk test secret key that appeared in a session log on 2026-12-03 (low risk, test key)
- [ ] Sentry error tracking
- [ ] Privacy policy and terms that mention AI processing of listing photos
- [ ] Fair housing review of assistant output by someone qualified
- [ ] Push the `murging` branch to GitHub and decide how it merges

## Needs Colin

- [ ] FGCMLS API access: do you have it, or have you applied?
- [ ] Resend account (email) and Twilio account (texting) when we reach the features that need them
- [ ] Which video model account estate-vision uses, for the promo video
- [ ] Feedback from one real listing run through the assistant
