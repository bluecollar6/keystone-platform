---
name: RealPlatform — Meridian
description: A minimalist, professional workspace with white surfaces, forest actions, and sage selection.
colors:
  primary: "#173e38"
  primary-foreground: "#ffffff"
  background: "#ffffff"
  foreground: "#243b35"
  accent: "#edf2ec"
  muted: "#f3f6f2"
  muted-foreground: "#5b6b61"
  surface-low: "#f8faf8"
  border: "#dfe5df"
  input: "#bcc9c0"
  ring: "#2d6658"
  destructive: "#b23b3b"
  error-container: "#fceeee"
  success: "#267149"
  success-container: "#eaf4ec"
  warning: "#8a610e"
  warning-container: "#faf2df"
  info: "#315e85"
  info-container: "#edf3f8"
typography:
  display:
    fontFamily: "Inter, sans-serif"
    fontSize: "clamp(2.25rem, 4vw, 3.5rem)"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Inter, sans-serif"
    fontSize: "clamp(1.75rem, 3vw, 2.5rem)"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Inter, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "2rem"
    letterSpacing: "-0.025em"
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
  metadata:
    fontFamily: "Inter, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  badge: "16px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.lg}"
    typography: "{typography.label}"
    height: "40px"
    padding: "0 16px"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "40px"
    padding: "0 16px"
  button-secondary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.primary}"
    rounded: "{rounded.lg}"
    height: "40px"
    padding: "0 16px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "40px"
    padding: "0 16px"
  button-destructive:
    backgroundColor: "color-mix(in oklab, #b23b3b 10%, transparent)"
    textColor: "{colors.destructive}"
    rounded: "{rounded.lg}"
    height: "40px"
    padding: "0 16px"
  button-link:
    textColor: "{colors.primary}"
    height: "40px"
    padding: "0 16px"
  input:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "40px"
    padding: "8px 12px"
  navigation:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
  chip:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.primary}"
    rounded: "{rounded.badge}"
    height: "20px"
    padding: "2px 8px"
  card:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.xl}"
    padding: "16px"
---

# Design System: RealPlatform — Meridian

## Overview

**Creative North Star: "Meridian"**

Meridian gives relationship work a clear, professional frame: white working surfaces, forest actions, sage selection, and fine dividers. Its minimalism comes from readable hierarchy and restrained ornament, while keeping useful actions discoverable.

Inter supplies a consistent practical voice across the workspace, authentication, administration, and public pages. Dense information remains comfortable to scan through measured spacing, modest corners, and quiet metadata. Agent-configurable portal colors remain part of the client-facing product.

**Key Characteristics:**
- White surfaces with forest emphasis and sage selection.
- Practical sans typography and legible information density.
- Fine rules, modest corners, and restrained overlay elevation.
- Explicit states, visible focus, and responsive controls.

## Colors

The palette combines a deep forest primary with pale sage and clear white neutrals; the frontmatter records the normative values extracted from `src/app/globals.css`.

### Primary

- **Forest** (`primary`): principal actions, brand, active navigation, and important links.
- **Sage** (`accent`): selection, secondary actions, and quiet interactive emphasis. It supports Forest rather than introducing another competing accent.
- **Focus Forest** (`ring`): keyboard focus outlines and control focus rings.

### Neutral

- **White** (`background`, `primary-foreground`): working surfaces and reversed primary-action text.
- **Leaf Ink** (`foreground`): readable main text.
- **Quiet Leaf** (`muted-foreground`): secondary explanations and metadata.
- **Pale Sage** (`muted`, `surface-low`): grouped controls, table headers, and supporting panels.
- **Fine Rule** (`border`): dividers and surface boundaries.
- **Field Edge** (`input`): stronger boundaries around editable controls.

Meaningful success, warning, error, and information colors keep their semantic jobs. Use their corresponding pale containers where the implementation provides them. Chart series may use the separate chart palette; agent-branded portals may use their configured colors.

**The Meaningful Color Rule.** Keep semantic status colors meaningful and pair them with readable text or another explicit state indicator.

## Typography

**Display Font:** Inter, with sans-serif fallback.
**Body Font:** Inter, with sans-serif fallback.

The shared family feels practical and consistent. Size and weight establish hierarchy; decorative type pairings are unnecessary for the implemented world. Headings use balanced wrapping and tight tracking.

### Hierarchy

- **Display:** responsive public-facing emphasis, using the display role in frontmatter.
- **Headline:** the smaller responsive display utility.
- **Title:** common workspace page titles; household titles can increase to (1.875rem) on wider screens.
- **Body:** typical workspace content. The document body retains a (1.5) base line height; prose and contact fields may use more generous leading.
- **Label:** medium-weight navigation, controls, and ordinary labels.
- **Metadata:** compact dates, counts, and secondary context. Table headers also use the small scale with medium weight.

Card and dialog titles use medium weight at (1rem); the separate display-medium utility uses (1.375rem), weight (600), and line height (1.4). These are observed alternatives, not a requirement to put display typography into every surface.

## Layout

Use flexible, bounded containers with explicit room for content to shrink and wrap. Dashboard shells cap at (1600px), with (16px) page padding increasing to (32px) at the small breakpoint. Public shells and the shared page utility use a (1280px) maximum. The dashboard uses one (72px) navigation header; page-specific search and creation actions belong in the workspace below it.

The reused spacing rhythm is based on (4px), with (8–16px) control groups and (20–32px) content spacing. Large screens expose horizontal navigation at (1024px); narrower screens use the compact menu. Public navigation wraps. Dense tables scroll within their own container instead of expanding the page.

Responsive content should preserve useful context while fitting the screen. The contacts implementation demonstrates list-to-detail navigation on phones and side-by-side context on larger screens; this is a component pattern, not a required layout for every page.

## Elevation & Depth

Fine rules and pale tonal surfaces do most of the grouping. Cards use a subtle one-pixel ink ring rather than a default floating shadow. Menus and selects use the medium forest-tinted shadow; dialogs use a quiet ring and a translucent backdrop with a small blur where supported. Soft through extra-large shadow tokens exist in the stylesheet for restrained depth where a surface calls for it.

**The Quiet Depth Rule.** Use boundaries and tone for ordinary grouping; reserve visible elevation for surfaces whose layering needs to be understood.

Short color and state transitions support interaction. Popup and dialog transitions use (100ms). Honor the global reduced-motion override, which reduces animation and transition durations and disables smooth scrolling.

## Shapes

Corners are modest and functional. Standard controls use the large radius; compact buttons and native fields use the medium radius. Cards and dialogs use the extra-large radius. Badges use the rounded badge token, while avatars can be circular. Fine one-pixel borders distinguish fields, rows, and regions without adding ornament.

## Components

### Buttons

Confident, compact, and explicit. Primary uses Forest with white text; secondary uses Sage with Forest text; outline uses a white surface and Fine Rule border; ghost uses a quiet hover surface. Destructive uses tinted error color, while link uses Forest and an underline on hover.

The default is (40px) high with (16px) horizontal padding and medium (14px) text. Small is (36px), large is (44px), and compact icon variants exist. Coarse-pointer buttons and button roles receive a minimum (44px) height. Primary hover reduces opacity to (90%); focus adds a ring; ordinary press feedback moves the button down (1px). Disabled controls reduce opacity and stop interaction.

### Chips

Compact labels use (20px) height, small medium-weight text, and soft rounded ends. Secondary chips use Sage and Forest; error chips retain error semantics. Chips communicate categories or status; the color alone must not carry the meaning.

### Cards / Containers

White, gently rounded surfaces with a subtle ink ring. Default cards use (16px) vertical padding, (16px) content insets, and (16px) gaps. Small cards use (12px). Footers may use a fine top rule and a muted fill. Bordered workspace regions and flat divided sections coexist with these cards.

### Inputs / Fields

White editable surfaces, a Field Edge border, and a large radius. Shared inputs are (40px) high with (12px) horizontal and (8px) vertical padding. Text is (16px) on narrow screens and (14px) from (768px). Select triggers share the default height; their small variant is (36px).

Focus changes the border to Focus Forest and adds a translucent ring. Invalid fields use the error border and ring; disabled fields lower opacity and signal unavailable interaction. Native fields outside the component library inherit a medium radius and a minimum (40px) height.

Native selects keep their platform keyboard/menu behavior with a custom chevron inset (12px) from the inline end and reserved text space. Give filter columns enough width to keep their default values readable.

### Navigation

Horizontal workspace links use medium small text, quiet leaf at rest, and Forest on hover. The active destination combines Forest text with a bottom rule. Secondary destinations open grouped menus with sage hover/focus surfaces; Escape returns focus to the menu summary. The compact mobile navigation keeps destinations available through a visible menu control.

Line tabs use an active ink underline; the alternate grouped tab style uses a muted track and white active surface. Both preserve visible keyboard focus.

### Tables and Dialogs

Tables use small text, fine row dividers, quiet tinted headers, and subtle row hover/selection. Cell insets are (16px) horizontally and (12px) vertically. Dialogs use a white rounded surface, readable title and description, and a muted footer separated by a fine rule. Narrow dialog footers stack actions; wider ones align them at the end.

## Do's and Don'ts

### Do:

- **Do** use Forest for primary actions and Sage for quiet selection.
- **Do** preserve explicit semantic states and agent-configured portal colors.
- **Do** keep keyboard focus visible and honor reduced motion.
- **Do** let dense information wrap or scroll inside its intended region.
- **Do** use shared controls and the established spacing and radius scales.

### Don't:

- **Don't** reintroduce the replaced cream-and-gold identity into shared application styling.
- **Don't** use decorative display treatments to overwhelm ordinary workspace information.
- **Don't** communicate selection, errors, or status through color alone.
- **Don't** assume a broad dark theme; the implemented shared system declares a light color scheme.
- **Don't** treat a single page's composition as a mandatory layout for every surface.
