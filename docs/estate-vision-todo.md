# Estate Vision: what is left to do

The running list of what Estate Vision still needs, in rough priority order
within each section. Tick items off here as they ship, and add new ideas at the
bottom of the section they belong to. Last updated 2026-12-03.

## Done so far

- [x] Own accounts: Clerk sign-in and Convex backend belong to Colin, not the Keystone developer
- [x] Properties: list, six stages, checklist per stage, details, photos, description
- [x] Today screen: tasks due this week and the next step on each property
- [x] Assistant reads photos and drafts the listing description (price shown first, $5 limit per property)
- [x] Pasted listing link: the address is read from the link for free (Zillow, Realtor.com, Redfin) and a link can no longer be saved as an address. This was why Colin's first import had no price: the link itself was saved, the assistant never ran.
- [x] Photos from a pasted listing page: copy the whole page, paste it, and a tick box ("bring in the photos, it is my own listing and I have the rights") copies the photos too. Replaced the drag-to-bookmarks button, which Colin did not want (the form no longer shows it)
- [x] Choose photos while adding a property
- [x] Pasted link walks the agent through it: "Open the listing", select all and copy, then one "Paste and fill in" button (no hunting for the box). Colin pasted a link twice and got only the address, so the written instructions were not enough
- [x] Paste or upload a listing to fill in a new property: captures every stated fact, says what it could not find, cuts long screenshots into readable pieces, accepts pasted screenshots

## Getting started without typing (seamless ways in)

- [ ] **Try the photo tick box on real listing pages** (Zillow, Realtor.com, the MLS). Tested with stand-in pages only. A site can refuse to hand its photos to another site; then the form says so and the agent adds them from their computer. Note which sites work.
- [ ] Remove the unused browser-button code (`src/lib/import-button.ts` and the `?receive=1` path) once the tick box is proven on real pages
- [ ] Replace imported photos in one step when better ones arrive later ("use these instead").
- [ ] If the agent is signed out when the button opens Estate Vision, the listing is lost after sign-in. Keep it across sign-in.
- [ ] **Try a real PDF and a real long screenshot** through the import; so far only pasted text has been run against the real assistant.

- [ ] **Make a link or address enough on its own** for the facts (price, beds, baths, size, year built), with no copying. Needs a licensed property-data service (for example RentCast or ATTOM, an account and a monthly fee) or the MLS feed. This is the real answer to "I pasted the link and the fields were empty". Photos would still come from the agent.
- [ ] **Type the address, facts fill in** from county property records. The codebase has a Lee County (LEEPA) lookup stub in `src/lib/leepa.ts`; check what it really does first. Other counties later.
- [ ] **MLS number import**: facts and photos straight from the MLS. Blocked on FGCMLS API access (see "Needs Colin"). This is the proper replacement for "paste a Zillow link".
- [ ] **Bring your contacts**: presets for Follow Up Boss, kvCORE and Google Contacts exports so the columns match themselves. Builds on the Excel/CSV import that exists.
- [ ] **Bring your brand**: paste the agent's own website address; pull in logo, headshot, colours and bio.
- [ ] **Photographer's link**: paste a Dropbox or Google Drive folder link and import the photos. Needs Dropbox and Google app sign-ups.
- [ ] **Forward an email** (MLS listing email, signed listing agreement) to a private address to create or update a property.
- [ ] **Done-for-you setup** for the first customers: they send their files, we set the account up by hand. No build needed, just a process.

Decided against: importing by fetching a Zillow page. Zillow's terms forbid automated copying and it blocks tools that try. Pasting the page's text covers the same need. (Have a lawyer confirm before saying anything public about this.)

## Standing rule

Think through every place an agent could get stuck, and solve it in the product, so using Estate Vision takes as little thought as possible (Colin, 2026-12-03). Before a feature is called done: take every form the input might come in, capture everything the source offers, say plainly what was not found, and do a step for the agent instead of explaining it.

## Launch kit (the Marketing stage of a property)

- [x] Property flyer: one-page PDF from the first four photos, the details, the approved description and the agent's contact line. Free, made in the browser
- [ ] Try the flyer on a real property with real photos (so far only a sample render has been looked at)
- [ ] A place for the agent to save their phone, brokerage and licence number, so the flyer's contact line is complete (check whether Settings already has one)
- [ ] Flyer extras: agent headshot and logo, open house date line, a QR code to the listing, a choice of layouts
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

- [ ] Paste one of your own listing pages, tick the photo box, and say what happened
- [ ] FGCMLS API access: do you have it, or have you applied?
- [ ] Resend account (email) and Twilio account (texting) when we reach the features that need them
- [ ] Which video model account estate-vision uses, for the promo video
- [ ] Feedback from one real listing run through the assistant
