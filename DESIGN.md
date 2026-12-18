---
name: Estate Vision — Heritage
description: Ivory paper, forest ink and gold detail, taken from the Estate Vision logo. Quiet, generous, expensive.
colors:
  primary: "#123f35"
  primary-foreground: "#f6f0e2"
  background: "#faf7f0"
  card: "#fffdf8"
  foreground: "#1b2a25"
  accent: "#f2ecdf"
  secondary: "#f0e9d9"
  muted: "#f3eee2"
  muted-foreground: "#5a655c"
  border: "#e6dfcf"
  input: "#948d7b"
  ring: "#a67c2e"
  forest: "#123f35"
  forest-deep: "#0b2a23"
  forest-soft: "#1d5447"
  gold: "#a67c2e"
  gold-bright: "#d4b473"
  gold-deep: "#80601a"
  gold-wash: "#f6edd9"
  ivory: "#faf7f0"
  cream: "#f3ead8"
  paper: "#fffdf8"
  linen: "#f3eee2"
  sand: "#e6dfcf"
  destructive: "#a8362f"
  error-container: "#fbeeea"
  success: "#2a6b47"
  success-container: "#e8f1e6"
  warning: "#85600f"
  warning-container: "#f8efd8"
  info: "#34587a"
  info-container: "#eaf0f4"
typography:
  display:
    fontFamily: "Marcellus, Georgia, serif"
    fontSize: "clamp(2.5rem, 5vw, 4.25rem)"
    fontWeight: 400
    lineHeight: 1.06
  headline:
    fontFamily: "Marcellus, Georgia, serif"
    fontSize: "clamp(1.875rem, 3.4vw, 2.75rem)"
    fontWeight: 400
    lineHeight: 1.15
  title:
    fontFamily: "Marcellus, Georgia, serif"
    fontSize: "1.875rem"
    fontWeight: 400
    lineHeight: "2.25rem"
  body:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  label:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
  eyebrow:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    letterSpacing: "0.22em"
    textTransform: "uppercase"
rounded:
  sm: "3px"
  md: "5px"
  lg: "6px"
  xl: "10px"
  badge: "14px"
---

# Design System: Estate Vision — Heritage

## Overview

**North star: a private-bank letterhead, not a software dashboard.** Ivory paper, deep forest ink, and a little gold, all three taken straight from the Estate Vision logo. The page is calm and has room to breathe. Nothing shouts. The one loud thing on any screen is the next action.

All values live in `src/app/globals.css`. Use the tokens; do not type hex values into screens.

## The logo

Artwork lives in `public/brand/` and is drawn from the owner's own files:

- `estate-vision-logo.svg`: forest and gold, for ivory and white surfaces.
- `estate-vision-logo-on-dark.svg`: cream and gold, for forest surfaces.
- `estate-vision-mark.svg` and `estate-vision-mark-on-dark.svg`: the gold A-over-V monogram alone.

Always place it through `<Brand />` (`src/components/shared/brand.tsx`), with `tone="dark"` on forest. Never recolour, stretch, outline or add a shadow to it. Give it clear space of at least the height of the letter E on every side. The app icon is `src/app/icon.png`.

## Colours

- **Forest** (`primary`, `forest`): the top bar, primary buttons, heroes and closing bands (`.surface-forest`). `forest-soft` is its hover; `forest-deep` its shade.
- **Gold** (`gold`, `gold-bright`, `gold-deep`, `gold-wash`): detail only. The active tab line, the focus ring, eyebrows, a hairline, an icon medallion, the one number worth noticing. Use `gold-deep` for gold text on light surfaces (it passes contrast); `gold-bright` on forest. Gold is never a button fill on light surfaces and never a large area.
- **Ivory and paper** (`background`, `card`/`paper`): the page is ivory; cards, fields and menus are the slightly lighter paper, so they lift without a heavy shadow.
- **Linen and sand** (`muted`, `secondary`, `accent`, `border`): grouped controls, table headers, hover and hairlines. Warm, never grey.
- **Ink** (`foreground`, `muted-foreground`): text. Never pure black.
- **Status colours** keep their meaning (success, warning, error, info) with their pale containers. Never use raw Tailwind palette colours (`bg-green-100`, `text-red-700`, `bg-gray-100`, `bg-white`); use the tokens (`bg-success-container text-success`, `bg-error-container text-error`, `bg-muted`, `bg-card`).

Agent-chosen colours on an agent's public site and on flyers stay the agent's own.

## Type

- **Marcellus** (display): every `h1`, and any `h2`/`h3` sized `text-lg` or larger, gets it automatically from `globals.css`. Regular weight only; never bold it, never set it in all caps for long lines. `font-display` applies it elsewhere (card and dialog titles already use it). Display sizes: `text-display-xl`, `text-display-lg`, `text-display-md`.
- **Inter** (text): everything else. Body 14px, labels medium weight.
- **Eyebrow** (`.eyebrow`): tiny gold capitals with wide tracking, above a title or section. One per section at most.
- Numbers that matter (prices, counts on stat tiles) are set in the display face, large, with `tabular-nums`.

## Space and shape

Generous. Page sections sit 40–64px apart on desktop; cards carry 20–24px of padding; public pages use 96–128px bands. Corners are tight (6px controls, 10px cards). When in doubt, add space and remove a border.

Depth comes from paper on ivory plus `shadow-soft`. `shadow-md` and up are for menus, dialogs and one featured card. No coloured glows, no gradients except `.surface-forest` and the gold hairline.

## Ornament

The idea is engraving: fine gold line on forest, as on a letterhead or a title deed. Used sparingly:

- `.gold-rule`: a 48px gold line under an eyebrow or above a title.
- `.gold-hairline`: a full-width fading gold line that closes a forest surface (the top bar uses it).
- `.engraved`: crossing gold hairlines on a forest surface, echoing the logo's chevrons. Forest surfaces only (sign-in panel, public heroes, closing bands, the footer). Never behind body text on ivory.
- `.watermark` with `EngravedMonogram`: one large, very faint hairline monogram on forest. At most one per screen, always `aria-hidden`.

Motion is three small gestures, each played once and all switched off under reduced motion: `.rule-draw` (a gold rule draws in from the left under a page title), `.hairline-shimmer` (one pass of light along a hairline) and `.settle` (content rises a few pixels into place). Nothing bounces and nothing moves on scroll. The one thing that repeats is the waiting state's gold rule (`.rule-breathe`), which breathes slowly while a page is being fetched; `.wait-in` holds the waiting state back for a moment so a quick load never flashes it.

Waiting and failure use `WaitingState` and `ProblemCard` (`src/components/shared/waiting-state.tsx`): the hairline monogram, the words in the display face and the breathing rule, centred; a failure is a centred paper card with a short gold rule.

No emoji, no decorative icons in colour, no illustrations of houses. Icons are Lucide at `strokeWidth={1.5}` (1.25 when large), in ink or `gold-deep`.

## Page frames

- **Dashboard pages** use `DashboardPage` (`src/components/dashboard/page-shell.tsx`): everything starts at the same left edge (never centred), with the area's gold eyebrow, a display-size title, the drawn gold rule, one line of description, and the page's one primary action at the top right. Lists sit on a paper sheet (`LIST_SHEET`) with hairline rows. Form pages keep their back link above the title and share the same left edge and title size.
- **The top bar** has four words (Today, People, Properties, Marketing); the pages of the current area sit in a second row beneath, each starting under its own word. Pointing at another word peeks at its pages without leaving the page.
- **Sign-in and sign-up** use `AuthFrame`: a forest engraved panel beside the form on wide screens, the form alone on a phone.
- **Public pages** open on a forest hero and alternate ivory and linen bands, each band composed differently from the one before. Pictures of the product use pretend data and are `aria-hidden`.

## Components

- **Buttons**: primary is forest with cream text; outline is paper with a sand edge that warms to gold on hover; secondary is linen. Sentence case, never all caps. One primary button per view.
- **Cards**: paper, 10px corners, hairline ring, `shadow-soft`. Titles in the display face.
- **Fields**: paper with a sand edge; focus turns the edge gold with a soft gold ring.
- **Tables**: linen header with small tracked capitals; hairline rows; warm hover.
- **Tabs and navigation**: text, with a gold line under the active one. On the forest top bar, links are cream at 70% and full cream when active.
- **Empty states**: a gold-wash medallion with a thin-stroke icon, a display-face title, one sentence, one action.
- **Status chips**: token containers only, 20px high, with text, never colour alone.

## Do

- Keep every screen working exactly as it did: same words on buttons and labels, same order of steps, same links.
- Use tokens and shared components.
- Keep keyboard focus visible and honour reduced motion.
- Check each screen at phone width.

## Don't

- Don't add a second accent colour, a dark theme, or grey.
- Don't bold the display face or put gold text on gold.
- Don't invent customers, testimonials, numbers or claims for the public pages.
- Don't use colour alone to show selection, errors or status.
