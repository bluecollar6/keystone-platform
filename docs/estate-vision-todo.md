# Estate Vision: what is left to do

The running list of what Estate Vision still needs, in rough priority order
within each section. Tick items off here as they ship, and add new ideas at the
bottom of the section they belong to. Last updated 2026-12-06 (Design section and the flyer editor built).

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

- [x] Texting consent records and the texting signup step (no text is sent without both; see "From the research" for what texting still needs)
- [x] Ease-of-use pass: clearer onboarding, contact import, contact form, tasks and settings, and "Getting set up" steps on Today for a new workspace
- [x] One branch: on 2026-12-04 the texting work, the six old-plan screen fixes, the ease-of-use pass and all research were committed and merged into `murging`. Type check and all tests pass. Not pushed to GitHub

## Getting started without typing (seamless ways in)

- [ ] **Try the photo tick box on real listing pages** (Zillow, Realtor.com, the MLS). Tested with stand-in pages only. A site can refuse to hand its photos to another site; then the form says so and the agent adds them from their computer. Note which sites work.
- [x] Colin tried the photo tick box on a real listing (2026-12-06): it brought in random pictures. Cause: a copied page only holds the pictures showing on screen, which on Zillow is a few of the home plus the nearby-homes strips. Fix built the same day: the agent saves the listing page (Cmd+S) and chooses the saved file. That file holds Zillow's own photo list, read the way the old video maker read it, so every photo of the home comes in and nothing else, and the address, price, beds, baths, size, year built and description fill in for free. Our servers still never open Zillow. Checked against the real page for 3609 Valle Santa Cir (47 of 47 photos)
- [x] Paste the link, tick "this is my own listing", press one button (built 2026-12-07, Colin's idea; he took it off the do-not-build list for an agent's own listing). The address, price, beds, baths, size, year built, description and every photo of the home come in, free. Run for real against Colin's backend on 3609 Valle Santa Cir: 47 of 47 photos. Not yet clicked through in the browser
- [ ] The link import only works while Colin's Mac is on. Zillow refuses the request from the cloud server, so it goes through the video maker on the Mac (a small new page-reading step was added there, not committed). When the Mac is off the form says so and shows the copy-the-page steps. Before customers this needs the MLS feed or another answer Since 2026-12-07 the message is truthful when that happens ("Reading listing links is not available right now").
- [ ] Ask the lawyer: may an agent's own listing be read from Zillow by link on their say-so? Zillow's terms forbid automated page requests
- [ ] Try the link import on a Redfin and a Realtor.com link. Only Zillow lays its photos and facts out as a list; the other two are untested and may give only some photos and no details
- [x] Keep a record on the property that the agent confirmed the listing and its photos are theirs (today the tick is checked but not stored) (Built 2026-12-07: kept with the date, who and where from; shown under Property info.)
- [ ] Try the saved page in the browser, signed in: save a real listing page, choose the file, tick the box, and see the photos arrive. Not yet clicked through. Safari's own save format (.webarchive) and saved pages from Realtor.com and Redfin are untested
- [x] Show small pictures of the photos about to be brought in, so a wrong one can be unticked before it is saved (Built 2026-12-07: each has a tick; unticked ones are left out.)
- [x] Replace imported photos in one step when better ones arrive later ("use these instead"). (Built 2026-12-07: "Replace all photos" beside "Add photos". Refused while the property has a promo video or a plan for one.)
- [x] If the agent is signed out when the button opens Estate Vision, the listing is lost after sign-in. Keep it across sign-in. (No longer applies, checked 2026-12-07: the browser button this was about has been removed.)
- [ ] **Try a real PDF and a real long screenshot** through the import; so far only pasted text has been run against the real assistant.

- [ ] **Make a link or address enough on its own** for the facts (price, beds, baths, size, year built), with no copying. Needs a licensed property-data service (for example RentCast or ATTOM, an account and a monthly fee) or the MLS feed. This is the real answer to "I pasted the link and the fields were empty". Photos would still come from the agent.
- [ ] **Type the address, facts fill in** from county property records. The codebase has a Lee County (LEEPA) lookup stub in `src/lib/leepa.ts`; check what it really does first. Other counties later.
- [ ] **MLS number import**: facts and photos straight from the MLS. Blocked on FGCMLS API access (see "Needs Colin"). This is the proper replacement for "paste a Zillow link".
- [x] **Bring your contacts**: the import now places the numbered columns that Follow Up Boss, kvCORE and Google Contacts export ("Email 1", "E-mail 1 - Value", "Address 2 - City", "Stage", "Hashtags") with no preset to pick. Written from the column names those tools are known to use
- [ ] Try the import with a real export file from each of the three; the column names were not checked against a real file
- [ ] **Bring your brand**: paste the agent's own website address; pull in logo, headshot, colours and bio. Logo, colours, phone, email and brokerage were built on 2026-12-07 ("Read my website", free, fills only what is missing). Headshot and bio are still to do and would cost a few cents.
- [ ] **Photographer's link**: paste a Dropbox or Google Drive folder link and import the photos. Needs Dropbox and Google app sign-ups.
- [ ] **Forward an email** (MLS listing email, signed listing agreement) to a private address to create or update a property.
- [ ] **Done-for-you setup** for the first customers: they send their files, we set the account up by hand. No build needed, just a process.

Changed on 2026-12-07: importing by fetching a Zillow page was decided against (Zillow's terms forbid automated copying and it blocks tools that try). Colin reversed that for an agent's own listing, confirmed with a tick box. (Have a lawyer confirm before saying anything public about this.)

## Standing rule

Think through every place an agent could get stuck, and solve it in the product, so using Estate Vision takes as little thought as possible (Colin, 2026-12-03). Before a feature is called done: take every form the input might come in, capture everything the source offers, say plainly what was not found, and do a step for the agent instead of explaining it.

## Personalize (set it once, every new listing follows it)

Colin, 2026-12-03: agents will want flyers made their way, and their style repeated on every new listing without setting it again. One "Personalize" area holds these choices; everything Estate Vision makes reads from it. Where possible, learn the choice from what the agent already did instead of asking.

Who they are
- [x] Contact details: name, phone, email, brokerage, licence number, website. Used on flyers and posts (a Personalize page in the menu)
- [x] Headshot and brokerage logo (in the Design section of Personalize; saved the moment they are chosen)
- [ ] Team details, when the listing is shared by more than one agent The team name and people are kept in Personalize since 2026-12-07 (Contact line, "Your team"). Printing them on flyers is still to do: it changes the finished flyer, so it waits for your say.
- [x] Small print line on flyers, typed by the agent
- [ ] Required small print added automatically by state and brokerage rules

How their materials look
- [x] Flyer colour (eight to pick from, or their own) and a switch to hide the price
- [x] Fonts: five styles to pick from (Clean, Classic, Elegant, Modern, Bold), and a second colour
- [x] Pulling colours from their website or logo (colours can already be learned from their old posts) (Built 2026-12-07: "Use my logo's colours" and "Read my website" in Personalize, Design. Not yet tried on a real agent website.)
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
- [x] Usual photo order (front of home first, then kitchen, and so on): set once in Personalize, used by the free "Put in walkthrough order" button (not applied automatically; see the Decide list)
- [ ] Which launch kit pieces they want made for every listing, and in what order
- [ ] How often sellers get an update, and on which day
- [ ] Spending: a monthly assistant budget, and whether small costs still need a click each time
- [x] Defaults for a new property: property type, city and state they mostly work in (Built 2026-12-07: Personalize, Contact line, "Usual city, state and property type".)

How they hear from Estate Vision
- [ ] What to be reminded about, and by email or text
- [ ] Email signature for anything sent in their name

Build order: contact details and logo first (the flyer already needs them), then flyer layout and colours, then writing style, then the rest as each feature arrives.

## Launch kit (the Marketing stage of a property)

- [x] Property flyer: one-page PDF from the first four photos, the details, the approved description and the agent's contact line. Free, made in the browser
- [ ] Try the flyer on a real property with real photos (so far only a sample render has been looked at)
- [x] Flyer follows the Design section: the agent's fonts, both colours, logo and round headshot
- [x] Flyer editor on the property (Marketing stage): the real page shown beside the controls, four layouts (Classic, Photo gallery, Big photo, More words), pick and order the photos, edit the headline, description and bullet points for this flyer only, switch the price, bullet points, headshot and logo on or off, an open house banner, and a QR code from a pasted web address. Changes save themselves on the property and never change the approved listing words
- [x] Flyer editor made simpler (Colin, 2026-12-06: "too much editability"): four ready-made designs shown as small pictures (Big photo, Photo story, Photo gallery, More words); one colour, text size and photo size (small, medium, large); a label on the photo (Just listed, Open house, New price, Just sold); choose the main photo; price on or off. The words sit behind one small "Edit the words" button. Headshot, logo and bullet points follow Personalize
- [x] Copy a realtor's own flyer, level 1 (built 2026-12-06): in the flyer editor, "Have a flyer you already like? Copy its layout". The agent uploads a JPG, PNG or PDF; the assistant notes where the photos, coloured blocks, address, price, details, words, logo, headshot and contact details sit, plus the colours and lettering style (about $0.08, shown on the button, five tries an hour); the page shows the current listing drawn that way; "Use this for my flyers" keeps it as a fifth design called My flyer and makes it the usual one. The old flyer's photos and wording are never kept
- [ ] Copy a flyer has only been tried with a stand-in for the assistant. The real reading of a real flyer has not been run, because it costs money: Colin to try it with one of his own flyers and say how close it comes
- [ ] Details from a flyer (built 2026-12-07, not yet run for real): copying a flyer now also reads the agent's name, phone, email, brokerage, licence number and website, and cuts out the headshot and logo, and asks in a pop-up whether to fill Personalize with them. It only offers what Personalize is missing and never replaces what the agent already filled in (Colin, 2026-12-07). Only tested with a stand-in for the assistant. Try it on a real flyer (about $0.08) and check the headshot and logo are cut in the right place
- [ ] Title, office phone and office address (added to Personalize 2026-12-07): printed in the flyer's contact block and filled from a copied flyer. Not yet looked at on a printed flyer: with all three the block is five lines, so check it fits each design and a copied layout
- [ ] Title, office phone and office address are not yet used on picture posts or social posts
- [ ] Details from a flyer: the headshot and logo are cut from the uploaded picture, so they are less sharp than the original files; for a PDF, cut them from a larger drawing of the page
- [x] Details from a flyer: offer the same "fill my details" from the Contact part of Personalize, for an agent who wants the details but not the layout (Already built: Contact has "Have a flyer with these on it? Fill them in from the flyer". Checked 2026-12-07.)
- [ ] Copy a flyer: no way yet to nudge a box that landed slightly off, and the small print can sit over a dark block at the bottom of a copied layout
- [ ] Copy a realtor's own flyer, level 2 (later, after level 1): keep their actual page as the background with the old photos and lettering blanked out, and place the new ones in the same spots. Good on plain backgrounds and from an original PDF; poor where words sit over a photo or pattern unless an image-editing service is connected. Needs a "nudge this box" step
- [ ] More ready-made flyer designs once real flyers have been looked at with Colin (side photo strip, two-photo split, text over the photo)
- [x] "Use this layout for every new flyer": the layout and on/off choices become the agent's usual flyer
- [x] Wording check on every flyer before download: brokerage name present (download is blocked without it, Florida rule 61J2-10.025), words about who the home suits or who lives nearby (fair housing), and numbers that disagree with the property's record. The agent reads what it found and ticks a box to go ahead; that decision is recorded on the property
- [ ] Have someone qualified read the wording check's phrase list (`convex/lib/adCheck.ts`). It is a list of known phrases, not a legal review, and it only reads English
- [ ] A deeper wording check by the assistant (a few cents) for wording the phrase list cannot catch
- [ ] Put the same wording check on picture posts, social posts and the listing description
- [ ] Flyer with few photos or short words leaves half the page empty in Classic, Photo gallery and More words: make the large photo taller to fill the space
- [ ] Flyer photos are cut from the middle, which can crop a roof: let the agent slide the photo up or down
- [ ] Tick "Property flyer" on the Marketing checklist by itself once the flyer is downloaded
- [ ] Make the "Scan for the listing" words under the flyer's QR code larger
- [ ] Try the flyer editor with a real listing: real photos, a real description, printed on paper
- [x] The flyer preview may stay blank on some phones (they do not show a PDF inside a page); show a picture of the page there instead (Already built: the preview is drawn as a picture. Not yet tried on a real phone. Checked 2026-12-07.)
- [ ] Team name on flyers: Florida says a team name may not be larger than the brokerage name or contain words like "realty". Not needed until team details exist in Personalize
- [x] Retire the old hidden "Property flyers" screen (`/dashboard/flyers`), now that the flyer lives on the property (Colin agreed in principle on 2026-12-06 by choosing the property editor; confirm before deleting) (Removed 2026-12-08, db56ec6.)
- [ ] Later, as a lower-tier subscription option only (Colin, 2026-12-06): a free designer where anything can be dragged and restyled. Not part of the current work
- [x] Social posts: Facebook, Instagram and a short post, for just listed, open house, price change, under contract and sold. Written from the approved description; the agent copies and posts them
- [x] Run the social posts once against the real assistant and read the result (2026-12-06, on a test house: writing cost $0.03, one change cost $0.01, and the posts kept to the facts given)
- [x] Let the agent edit and save a post, and keep one set per occasion instead of only the latest
- [x] Facebook and Instagram kept apart on their own tabs, each in its own format: Facebook in short paragraphs with no hashtags, Instagram with a first line that stands alone, hashtags on the last line and no web links. Each shows its character count against the platform's limit
- [x] Choices before the posts are written: tone (plain, warm, upbeat, polished), length, price shown or not, emoji on or off (off to start). Remembered for the next house
- [x] Type a change to one post ("lead with the pool", "make it shorter") and the assistant changes that post only, for about $0.02, price on the button. Undo brings the old words back
- [x] Each post's tab says what to post with it and links to Picture posts; reels already made for the house can be downloaded there
- [x] "Make a picture post" and "Make a reel" buttons in Social posts. The reel maker shows the film's shots by their photos: tick the ones to use and the video maker cuts that reel from them, free. Each shot has a "Film again" button with its price, which asks once more before spending
- [x] Video maker: a reel can be cut from a chosen list of shots, and the choice stays with the house (the one addition Colin approved on 2026-12-06; nothing else in the video maker changed)
- [ ] Make one reel from chosen shots on a real house (only tested against a stand-in for the video maker; it needs a house whose promo video was made from its property page, about $3 to plan and $13 to make)
- [x] "Why are you posting?" in Social posts: Engage, Prompt or Inform. Each is written differently (a question at the end, one ask at the end, or the facts first), and the choice is kept with the posts
- [x] Suggested shots in the reel maker: the video maker's own ranking (front, kitchen, living room, primary suite, pool and water first; one shot a room), ticked to start with, each with its room and the reason. The number suggested follows the reason for posting (Engage 7, Prompt 5, Inform 9)
- [x] A check before you post, on every post and on a reel's shots. Advice only, nothing is blocked
- [x] Music for each reel can be picked from the video maker's four tracks (reels already had music and sound effects)
- [x] Social posts made simpler: the reason, the price, emoji, common changes and the reel are drop-downs; the options are tucked away with their settings shown on one line; the check shows only what needs fixing, with a "Fix these for me" button (about $0.02)
- [ ] A spoken voice on a reel is not built. It needs a paid voice service in the video maker, so it needs Colin's yes
- [ ] Suggested shots and the music picker were tried on a real house only at the video maker (2537 SE 10th Ct); on the property page they are covered by tests, because no property has a promo video yet
- [x] Reel length: a "How long?" drop-down in the reel maker (about 15, 20 or 30 seconds). Rooms hold longer; nothing is slowed down. One 18-second test reel was cut from 3609 Valle Santa Cir into a scratch folder
- [x] Every reel the video maker cuts now runs 15 to 30 seconds at a calmer pace (the tour about 25, inside and outside about 20, the whole-house stand-in 30): rooms hold 2 to 3 seconds, the camera glides, the music is unchanged. Reels made before 2026-12-06 stay as they are until they are made again
- [x] Reel graphics, all free: room names, a banner for the occasion, a price tag, an opening line, a progress bar, and a closing card with the agent's photo, logo and one ask. Filled in from the kind of post and the reason for it; changed under "On-screen graphics" in the reel maker. Tested on one scratch reel of 3609 Valle Santa Cir with a stand-in photo and logo
- [ ] Watch one finished reel with the new graphics on a phone, and make one from a property page with a real headshot and logo
- [ ] Reels are cut from the middle of the wide film, so they lose the sides and some sharpness. Options, not built: follow the subject when cropping (free), or film the reel's shots again tall as a paid extra
- [ ] The reel maker cannot change the order of a reel's shots (they play in the film's order)
- [ ] Put the picture beside the words on each tab (today the picture is its own section just below), and add a 9:16 story shape
- [ ] Try the social posts on a real listing, with a real open house and a price change
- [ ] Direct posting to Facebook and Instagram. Needs approval from Meta first; today the agent copies and downloads
- [ ] Open house sign-in QR code tied to the property, visitors land in contacts (Paper sign-in sheet with visitors into contacts done 4d37369; the online sign-in page and a printable sign are built and hidden. Left: the owner's yes to a public page, Turnstile and a real web address.)
  - Done 2026-12-08: the paper half. On a Live property, "Open house" downloads a sign-in sheet with the date and takes the typed-in sign-ins into contacts, with a list of who came. The QR sign waits for the real web address, a bot-check account and the sign-in page being made public.
- [ ] Just-listed announcement email. Needs a Resend account.
- [x] Promo video on each property, made by the estate-vision video maker (the app on Colin's Mac, reached at its public address). Two paid steps, each with its price on the button: plan (about $3), then make (about $13 on the houses already planned). Progress is kept on the property, so the page can be closed. The finished film and its phone reels are copied onto the property
- [ ] Run one real video from a property page end to end (only tested against a stand-in for the video maker, and against the real status of three houses already in it). Costs about $3 to plan and about $13 to make
- [ ] The video maker only works while Colin's Mac is on. Before customers, it has to run on a server
- [ ] Phone reels and sound: Colin chose silent export first (cut to a beat, no sound, the agent adds the song inside Instagram or TikTok). The reels the video maker cuts today may carry its own music; check, and say on the screen that the export is silent
- [x] Change the film from the property page ("Change the film" in the Promo video section): reorder scenes, leave photos out, link or unlink, rewrite a scene's camera move, choose World Labs or Kling and its settings, make one scene again (price on the button), watch takes and use another one (free), rules for this house, plan again, talk to the editor, get the full-quality film, and the video maker's listing kit
- [ ] Try the film editor on a real video (only tested against a stand-in for the video maker; no real house was changed)
- [ ] The editor's messages cost a few cents each on the video maker's account and are not yet counted or capped per property
- [ ] Show each take as a small picture in the list (today a take opens in a new tab when Watch is pressed)
- [ ] Link a house that already has a film in the video maker to its property, instead of paying for it again
- [ ] Add the video's cost to the property's running spend total

## Property page and video: plan from Colin's notes of 2026-12-04

Done that day
- [x] The six stage buttons stay as they were (a dropdown was tried and Colin preferred the buttons)
- [x] A Property info button holds the details and Archive; the facts show as one line under the address
- [x] A stage with several tools shows them as a row of buttons, one tool on screen at a time (Colin, 2026-12-06): Photos and Description in Prep; Promo video, Social posts and Flyer in Marketing. The checklist's "Go to" links press the right button
- [x] Properties has two lists, Active and Closed, so finished sales are out of the way (Colin, 2026-12-06)
- [x] Delete a property for good, from the list (bin) or from Property info. It asks first and says what goes with it: photos, description, posts, flyer, video. Refused while a video is being made. Archive is still there for hiding without deleting
- [x] Social posts no longer show on the Live, Under contract and Closed stages (Colin, 2026-12-06). The posts for those stages (open house, price change, under contract, sold) are opened from the Content page
- [ ] Deleting a property does not remove the house from the video maker app itself, only the copies kept here
- [x] Content page in the menu, after Contacts: every property with where its promo video, social posts and flyer stand, each one click from the tool
- [ ] Content page: show the finished video, pictures and flyer themselves (watch, download) and not only where they stand
- [x] Personalize is split into a row of buttons the same way: Contact line, Design, Writing style. One Save keeps all three (Colin, 2026-12-06)
- [x] Each stage shows only its own tools: photos and description in Prep; flyer, launch posts and video in Marketing; open house and price posts in Live; under-contract posts in Under contract; sold posts in Closed
- [x] The video, flyer and post steps no longer say "Tool coming soon"
- [x] The editor chat says it is AI, tells the agent to name scenes by number, and the page uses the same scene numbers as the AI
- [x] Line up several scenes and make them again one after another for one shown total

A film good enough that the client does not edit it
- [ ] Run one real film and write down every scene Colin would have changed, and why. That list decides the rest
- [ ] Feed the photo readings the assistant already made (room, fixed features) to the planner, so it never guesses a room
- [ ] A usual scene order set once in Personalize (front, living, kitchen, bedrooms, baths, pool, aerial) and applied to every plan
- [ ] House rules that apply to every house, not just one (the video maker already has this; it is not offered on the page yet)
- [ ] Count how often agents change a plan or re-make a scene, per reason, and fix the commonest cause first

Faster, and ready for many agents at once
- [ ] Plan automatically as soon as the photos are in and read, so the agent only presses Make (needs the $3 approved once in Personalize)
- [ ] One button that plans and makes, with a spending cap, for agents who do not want to check the plan
- [ ] Re-make several scenes in one job and cut the film once at the end (today the film is cut again after each scene)
- [ ] Move the video maker off Colin's Mac onto servers with a waiting line, so 100 agents can film at once. Needs a hosting account and higher limits at fal.ai and World Labs
- [ ] Keep each film's files in cloud storage, not on one machine's disk
- [ ] Tell the agent by email or text when the film is ready

Reels and feed posts
- [ ] Reel choices on the page: length (15, 30, 45 seconds), which rooms, text style, with or without the price
- [ ] Text looks to pick from (three to five), each with the address, the figures and a closing line
- [ ] Feed-size versions: square and 4:5, as well as the tall reel
- [ ] A cover picture for each reel
- [ ] Silent export stated on the screen, with the beat marked, so the agent adds a trending song in the app
- [ ] The caption and hashtags shown next to each reel, ready to copy

One look for everything (a Design section in Personalize)
- [x] A Design section: logo, headshot, main and second colour, five font styles and three picture layouts, picked once, with a sample picture that changes as the agent chooses
- [x] Learn the look from past posts: the agent chooses three to ten of their old posts, the assistant suggests colours, fonts and layout, and the agent decides whether to use it (about $0.15, price on the button, five tries an hour). The colours are measured from the pictures, not guessed. The pictures are not kept
- [ ] Run "Match the look of your old posts" once with real posts and judge the suggestion (only tested with the assistant mocked; it costs about $0.15)
- [x] Still picture posts for Facebook and Instagram in that look: just listed, open house, new price, under contract and sold, square and tall (4:5), any of the property's photos. Free, drawn in the browser, downloaded as a picture. The old asking price is never shown once the price has changed or the home has sold
- [x] The same look on flyers and on the open house QR sheet
- [ ] The same look on reels text (drawn by the video maker, which is a separate app and has to be given the look) and on emails (no listing email exists yet; needs a Resend account)
- [ ] Try a picture post and a flyer with a real logo, a real headshot and real listing photos
- [ ] Let the agent slide the photo on a picture post to choose which part shows (today it is cut from the middle, which can trim a roof on the square shape)
- [ ] More fonts, or the agent's own font file, if the five styles are not enough
- [ ] Check on every picture post before download: brokerage name present (today the screen only says when it is missing)

Finishing the stages (the tools still marked "coming soon")
- [ ] Comparable sales for Win the listing. Needs the property-data service
- [ ] Open house sign-in QR code (Same item as the one under Launch kit.)
- [ ] Just-listed email. Needs a Resend account
- [x] Weekly seller update (Same item as the ticked one a few lines below: b560c9a.)
- [ ] Transaction checklist linked when a property goes under contract

## Live and under contract

- [x] Weekly seller update: showings, feedback and interest, drafted for approval (Built 2026-12-08, b560c9a: a Showings tool on a Live property. The agent logs each showing; the seller update lists them as written, to copy or download. Nothing is sent and nothing is written by AI.)
- [ ] Link a property to the transaction checklist when it goes under contract
- [ ] Comparable sales review for the "Win the listing" stage

## Assistant quality

- [ ] Run the assistant on a real listing with 8 to 15 photos and tune the description's tone (the first test read accurate but dry)
- [ ] Check the cost estimates against real listings (measured so far: about $0.03 per photo, $0.03 per draft)
- [x] Record what the assistant spends on listing imports per workspace (today only per-property spend is totalled)
- [x] Group photos into a walkthrough order (estate-vision already does this)

## Product polish

- [ ] Decide whether Tasks leaves the menu (agreed menu was Today / Properties / Contacts)
- [ ] Click through the new screens signed in on a phone and fix what feels wrong
- [x] Drag to reorder photos (the arrow buttons stay for phones and keyboards)
- [x] Show properties on the seller's contact page
- [x] Empty-state walkthrough for a brand-new workspace: four "Getting set up" steps on Today (first property, contacts, a tag, a follow-up) that disappear once done

## Before real customers

- [ ] Production Convex deployment and production Clerk instance (today everything is the development setup). Find out what `keen-marlin-241` is.
- [ ] Real domain for Estate Vision; replace the `realplatform.com` placeholders
- [ ] Stripe billing on Colin's Stripe account (plans, trial, customer portal)
- [ ] Rotate the Clerk test secret key that appeared in a session log on 2026-12-03 (low risk, test key)
- [ ] Sentry error tracking
- [ ] Privacy policy and terms that mention AI processing of listing photos
- [ ] Fair housing review of assistant output by someone qualified
- [ ] Push the `murging` branch to GitHub and decide how it merges

## From the old Keystone plan

On 2026-12-03 the old Keystone plan was checked against the code and sorted
against the do-not-build list (`docs/product/build-and-dont-build.md`).

Built on 2026-12-03 in the `langostino` worktree and merged into `murging` on
2026-12-04. Screens only, no backend change. Tested with automated tests, not
yet clicked through in a browser.

- [x] Contact list: filter by tag, filter to unsubscribed people, coloured tags, a red Unsubscribed label, and a notice when more than 500 people match
- [x] Deal page: click a checklist item to rename it, arrows to reorder, change the closing date, and an offer to move the open deadlines by the same number of days (the agent confirms; nothing is calculated from a contract)
- [x] Email template editor: live preview with a sample contact filled in
- [x] Tasks: filter by due date (overdue, today, next 7 days, no date)
- [x] Campaigns: the All / Active / Inactive buttons work; the screen no longer promises automatic enrolment or text steps that do not exist
- [x] Billing page: a "Receipts for your records" card that opens the invoices (shows once Stripe is connected)
- [ ] Click through these six on a signed-in test account (they sit behind the hidden screens, so switch those on first)

Still to build. Each needs a backend change, so it has to be done from a
session opened in the `murging` worktree:

- [x] **Incoming texts can be filed under another agent's contact** (a STOP too). Being fixed with the texting consent work already under way in `murging`. (Fixed, checked in the code 2026-12-07: an incoming text is matched only inside the workspace that owns the number texted.)
- [x] **Failed emails are probably recorded as sent.** Check against a real Resend account, then record failures and retry. (Fixed 2026-12-07 against a stand-in for the email service: recorded as failed, the agent is told, not counted, retried safely. Still to check with a real Resend account.)
- [x] Contact list stops at 500 people. Load in pages so nobody is hidden. (Done: the list loads in pages.)
- [x] "Last contact" date never updates when an email, text or call is logged. (Built 2026-12-07: updates on a logged call or a sent or received email or text; not on a note or a failed send.)
- [x] Unsubscribe link and mailing-address footer on every marketing email. Needed before any campaign or newsletter is sent. (Built 2026-12-08, e50c1ee. Before any email can go out the owner must set the link secret, connect the email service and type a mailing address in Settings: see docs/product/your-to-do-list.md.)
- [x] Campaigns: turning one off must stop its sends; add a contact to a campaign and pause or stop it from the contact page; edit a campaign after it is made. Do the unsubscribe link first. (Built 2026-12-09/10; walked twice; switched on for everyone 2026-12-14, e7d28d5. People are added and paused from the campaign's own page; showing a contact's campaigns on the contact page is on the owner's list.)
- [ ] Newsletters: fill in name fields, record opens and clicks, a proper editor instead of an HTML box. (Name fields filled in fa9c02c; the editor came with the screens 53faf64; still hidden. Left: opens and clicks, which need the email service.)
- [x] Deal documents: upload a file instead of pasting a link; download all as one file. (d2f5d47 upload, c0d3c19 Download all; hidden until Deals is switched on.)
- [ ] Deal deadline reminders (day before, day of, overdue), a deadlines card on Today, and a month calendar. (Month view 5e29a78; deal dates on Today 7fee14c; a day-before notice built e408c95 but not scheduled. Left: scheduling it and a second notice, both the owner's.)
- [ ] Open house sign-in: welcome email, match returning visitors by phone as well as email, work without a QR code.
- [ ] Plan limits: warn at 80% of the monthly emails or texts, stop at 100%, lock editing after failed payments, and hold higher-plan features back from Solo. Decide the limits first (see "Needs Colin").
- [ ] Billing: seat count at checkout, trial that starts with Team features, a reminder 3 days before the trial ends, a receipts list with a yearly total inside the app.
- [ ] Onboarding steps that are placeholders today: choose a plan, email domain, bring contacts. (Bring contacts done 82bf300. The plan and email domain steps exist only in the older sign-up steps that developers see.)
- [ ] Platform admin tools for Colin: extend a trial, give a credit, change a plan, switch an account off, view an account as its agent (with a log).
- [ ] Agent website: blog editor, page titles and descriptions for search engines, logo upload, contact form that alerts the agent. (Blog editor 4f83e35 and the contact form notice 116f08e done, hidden. Left: page titles and descriptions for search engines.)
- [ ] Check new contacts' email and phone automatically (needs the two checking-service keys).

Parked on purpose (already on the do-not-build or later lists):

- Map on property search: needs a paid map licence for real estate.
- Other brokers' MLS listings, client search accounts, saved searches, listing alert emails, Friday open house and new construction emails: need broker and MLS approval.
- Posting to Facebook, Instagram and LinkedIn from the product: agents copy and post for now; only if demand shows up.
- Texting of any kind until consent records and carrier signup are finished.
- Lead scoring ("hot leads"): depends on client search accounts; "likely to sell" scores are on the do-not-build list.
- Mileage, bookkeeping and commission accounting.

## From the research

Added 2026-12-04 from `docs/mls-rules/`, `docs/legal/contract-documents/` and
`reports/`. None of this is built.

Texting, before the first text is sent:
- [ ] Send the stored carrier application to Twilio and handle the approval (needs the Twilio account)
- [ ] A way for an existing client who never used a form to agree, for example a link they open (see "Needs Colin")
- [ ] Consent box on the client register page, which has no backend yet
- [x] Sending hours (8 a.m. to 8 p.m. in the recipient's time) and a cap of three texts a day per person (b96b93a, hidden; three per number in any 24 hours)

Before the first paying customer (the legal checklist in `reports/Estate Vision product legal tools.md`):
- [ ] Check on every exported flyer and post: brokerage name present, fair housing wording, facts match the property record
- [ ] Wire fraud: strip bank details from anything sent and show a fixed warning
- [ ] Agent websites: no third-party trackers before consent, and say plainly that viewing activity is shown to the agent
- [ ] Terms accepted at sign-up with a stored record; cancel online in as few steps as signing up
- [ ] Accessibility test of the site templates and an accessibility statement
- [ ] A written plan for a data breach (Florida gives 30 days to tell customers)

Contract documents (read `docs/legal/contract-documents/report.md` first):
- [ ] A record for each deal document: status, versions, the signed copy, a history that cannot be edited, and keeping it five years. Build this before anything else on contracts
- [ ] Checking helpers on uploaded documents: missing signatures and blanks, a deadline timeline the agent confirms, a disclosure checklist

MLS listings (only when other brokers' listings are shown; read `docs/mls-rules/report.md` first):
- [ ] Record which MLS each listing came from, and the listing office and agent
- [ ] One shared copy of each MLS's listings instead of one copy per agent, before real data arrives
- [ ] Refresh at least every 12 hours and show the "last updated" time
- [ ] The credit, disclaimer and logo each MLS requires on search results, listing pages and emails
- [ ] A record of each broker's approval per MLS (requested, signed, approved, suspended) and the registered domains
- [ ] Never show withdrawn, expired or cancelled listings, or the private fields in the feed
- [ ] Southwest Florida first: `docs/mls-rules/gaps.md` section 1 lists what is still unknown about the Fort Myers and Naples feeds

## Needs Colin

Moved on 2026-12-07 to `docs/product/your-to-do-list.md`, the one page the build bot keeps for Colin: things to try, decide, and sign up for.
