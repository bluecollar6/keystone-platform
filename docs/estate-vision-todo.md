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

## Personalize (set it once, every new listing follows it)

Colin, 2026-12-03: agents will want flyers made their way, and their style repeated on every new listing without setting it again. One "Personalize" area holds these choices; everything Estate Vision makes reads from it. Where possible, learn the choice from what the agent already did instead of asking.

Who they are
- [x] Contact details: name, phone, email, brokerage, licence number, website. Used on flyers and posts (a Personalize page in the menu)
- [ ] Headshot and brokerage logo
- [ ] Team details, when the listing is shared by more than one agent
- [x] Small print line on flyers, typed by the agent
- [ ] Required small print added automatically by state and brokerage rules

How their materials look
- [x] Flyer colour (eight to pick from, or their own) and a switch to hide the price
- [ ] Fonts, and pulling colours from their website or logo
- [ ] Flyer layout: a few layouts to pick from, how many photos, what goes on it (price or "call for price", QR code, headshot, open house line)
- [ ] The same look carried to social posts, emails, the open house sign-in sheet and the seller report
- [ ] "Use the style from my last listing" as the default, so a change made once sticks

How they write
- [x] Writing style for descriptions and posts: plain, warm or luxury, and how long
- [x] Words they never use, and a standard closing line ("Call Sam today")
- [ ] Words they always use
- [ ] Learn from their edits: when the agent rewrites a draft, keep the changes as their style for next time
- [ ] Their own past listing descriptions as examples for the assistant to match
- [x] Their hashtags
- [ ] The areas they serve, and neighbourhood wording they like
- [ ] Language: English, Spanish, or both

How they work
- [ ] Their own checklist for each stage (add, remove or reorder steps), reused on every property
- [ ] Usual photo order (front of home first, then kitchen, and so on) applied automatically once photos are read
- [ ] Which launch kit pieces they want made for every listing, and in what order
- [ ] How often sellers get an update, and on which day
- [ ] Spending: a monthly assistant budget, and whether small costs still need a click each time
- [ ] Defaults for a new property: property type, city and state they mostly work in

How they hear from Estate Vision
- [ ] What to be reminded about, and by email or text
- [ ] Email signature for anything sent in their name

Build order: contact details and logo first (the flyer already needs them), then flyer layout and colours, then writing style, then the rest as each feature arrives.

## Launch kit (the Marketing stage of a property)

- [x] Property flyer: one-page PDF from the first four photos, the details, the approved description and the agent's contact line. Free, made in the browser
- [ ] Try the flyer on a real property with real photos (so far only a sample render has been looked at)
- [ ] Flyer extras: agent headshot and logo, open house date line, a QR code to the listing, a choice of layouts
- [x] Social posts: Facebook, Instagram and a short post, for just listed, open house, price change, under contract and sold. Written from the approved description; the agent copies and posts them
- [ ] Run the social posts once against the real assistant and read the result (only tested with the assistant mocked; the test property was gone)
- [ ] Let the agent edit and save a post, and keep one set per occasion instead of only the latest
- [ ] Open house sign-in QR code tied to the property, visitors land in contacts
- [ ] Just-listed announcement email. Needs a Resend account.
- [x] Promo video on each property, made by the estate-vision video maker (the app on Colin's Mac, reached at its public address). Two paid steps, each with its price on the button: plan (about $3), then make (about $13 on the houses already planned). Progress is kept on the property, so the page can be closed. The finished film and its phone reels are copied onto the property
- [ ] Run one real video from a property page end to end (only tested against a stand-in for the video maker, and against the real status of three houses already in it). Costs about $3 to plan and about $13 to make
- [ ] The video maker only works while Colin's Mac is on. Before customers, it has to run on a server
- [ ] Phone reels and sound: Colin chose silent export first (cut to a beat, no sound, the agent adds the song inside Instagram or TikTok). The reels the video maker cuts today may carry its own music; check, and say on the screen that the export is silent
- [ ] Let the agent change the film from the property page (re-do a scene, change the order). Today that is done in the video maker itself
- [ ] Link a house that already has a film in the video maker to its property, instead of paying for it again
- [ ] Add the video's cost to the property's running spend total

## Live and under contract

- [ ] Weekly seller update: showings, feedback and interest, drafted for approval
- [ ] Link a property to the transaction checklist when it goes under contract
- [ ] Comparable sales review for the "Win the listing" stage

## Assistant quality

- [ ] Run the assistant on a real listing with 8 to 15 photos and tune the description's tone (the first test read accurate but dry)
- [ ] Check the cost estimates against real listings (measured so far: about $0.03 per photo, $0.03 per draft)
- [ ] Record what the assistant spends on listing imports per workspace (today only per-property spend is totalled)
- [ ] Group photos into a walkthrough order (estate-vision already does this)

## Product polish

- [ ] Decide whether Tasks leaves the menu (agreed menu was Today / Properties / Contacts)
- [ ] Click through the new screens signed in on a phone and fix what feels wrong
- [ ] Drag to reorder photos (today: arrow buttons)
- [x] Show properties on the seller's contact page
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
- [ ] Feedback from one real listing run through the assistant
