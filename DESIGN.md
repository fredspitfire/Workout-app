---
name: Training Coach
description: A Pixel-native Material You training app where each day kind (lift, ride, game, rest) owns a tonal colour across every screen.
colors:
  primary: "#36618e"
  on-primary: "#ffffff"
  primary-container: "#d1e4ff"
  on-primary-container: "#001d36"
  secondary: "#535f70"
  secondary-container: "#d7e3f7"
  on-secondary-container: "#101c2b"
  tertiary: "#8b4a1c"
  on-tertiary: "#ffffff"
  tertiary-container: "#ffdbc8"
  on-tertiary-container: "#321200"
  ride: "#006a66"
  on-ride: "#ffffff"
  ride-container: "#9cf2ec"
  on-ride-container: "#00201e"
  error: "#ba1a1a"
  error-container: "#ffdad6"
  surface: "#f8f9ff"
  surface-container-lowest: "#ffffff"
  surface-container-low: "#f2f3fa"
  surface-container: "#eceef4"
  surface-container-high: "#e6e8ee"
  surface-container-highest: "#e1e2e8"
  on-surface: "#191c20"
  on-surface-variant: "#43474e"
  outline: "#73777f"
  outline-variant: "#c3c6cf"
  inverse-surface: "#2e3135"
  inverse-on-surface: "#eff0f7"
  inverse-primary: "#a0cafd"
  zone-1: "#9e9e9e"
  zone-2: "#29b6e8"
  zone-3: "#43b02a"
  zone-4: "#f2b200"
  zone-5: "#e53935"
  on-zone: "#0d0f12"
typography:
  display-m:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "45px"
    fontWeight: 400
    lineHeight: "52px"
  headline-l:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 400
    lineHeight: "40px"
  title-l:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 400
    lineHeight: "28px"
  title-m:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: "24px"
    letterSpacing: "0.15px"
  title-s:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: "20px"
    letterSpacing: "0.1px"
  body-l:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
    letterSpacing: "0.25px"
  body-m:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
    letterSpacing: "0.25px"
  body-s:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
    letterSpacing: "0.4px"
  label-m:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
    letterSpacing: "0.5px"
rounded:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "28px"
  full: "999px"
spacing:
  gutter: "16px"
  tap: "48px"
  nav-h: "80px"
components:
  button-filled:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: "40px"
    padding: "0 24px"
  button-tonal:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    rounded: "{rounded.full}"
    height: "40px"
    padding: "0 24px"
  button-outlined:
    textColor: "{colors.primary}"
    rounded: "{rounded.full}"
    height: "40px"
    padding: "0 24px"
  button-text:
    textColor: "{colors.primary}"
    rounded: "{rounded.full}"
    height: "40px"
    padding: "0 12px"
  button-large:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: "56px"
    padding: "0 28px"
  chip:
    textColor: "{colors.on-surface-variant}"
    rounded: "{rounded.sm}"
    height: "32px"
    padding: "0 16px"
  chip-selected:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    rounded: "{rounded.sm}"
    height: "32px"
  field:
    textColor: "{colors.on-surface}"
    rounded: "{rounded.xs}"
    height: "56px"
    padding: "16px"
  hero-card:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.on-primary-container}"
    rounded: "{rounded.xl}"
    padding: "20px"
  surface-card:
    backgroundColor: "{colors.surface-container-low}"
    rounded: "{rounded.lg}"
  week-strip:
    backgroundColor: "{colors.surface-container-low}"
    rounded: "{rounded.lg}"
    padding: "8px 4px 12px"
  bottom-sheet:
    backgroundColor: "{colors.surface-container-low}"
    rounded: "{rounded.xl}"
  navbar:
    backgroundColor: "{colors.surface-container}"
    textColor: "{colors.on-surface-variant}"
    height: "80px"
  fab-extended:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.lg}"
    height: "56px"
    padding: "0 20px 0 16px"
  snackbar:
    backgroundColor: "{colors.inverse-surface}"
    textColor: "{colors.inverse-on-surface}"
    rounded: "{rounded.xs}"
    height: "48px"
---

# Design System: Training Coach

## Overview

**Creative North Star: "The Week in Four Colours"**

A Pixel-native Material You app (the world was pinned by the user) where the week is coloured by what fills each day. Each day kind owns one tonal role on every screen: lift is primary blue, ride is teal, hockey game is tertiary orange, and rest or busy evenings are neutral surface containers. A kind colour means the same thing in the week strip glyph, the hero card, the FAB and the plan agenda, so the user reads the day before reading any text.

Density is phone-native and thumb-first: a 640px centred column, 16px gutters, 48px minimum targets, large type in the two in-training screens (workout logging, ride timer). Colour comes from tonal containers rather than outlines or shadows. Light and dark follow the system setting through the same role names. The app refuses the stacked-cards web dashboard it replaced: depth is tonal, shapes are M3 (pill buttons, 28px sheets, 16px cards), and every icon is a drawn Material glyph.

**Key Characteristics:**
- Kind colour (lift, ride, game, rest) is the organising idea, carried by `--k`, `--k-on`, `--k-c`, `--k-on-c`.
- Material 3 tonal roles, light and dark, Roboto Flex self-hosted.
- Signature moves: the kind-tinted 7-day week strip, and the ride timer that floods the whole screen with the current target heart-rate zone colour.
- Bottom navigation (Today, Plan, History, Setup) with pill indicator; immersive screens (workout, ride) hide it.
- Motion is M3: fade-through between destinations, sheets rising on emphasized-decelerate, snackbar sliding up.

## Colors

A cool-blue M3 tonal scheme with two extra hues given jobs: ride teal and tertiary orange, plus the Wahoo heart-rate zone palette.

### Primary
- **Lift Blue** (#36618e, dark #a0cafd): lifting sessions, filled buttons, today's date circle, focus ring, links, section titles. Container (#d1e4ff / dark #1b4975) is the lift hero card and the FAB when no kind applies.

### Secondary
- **Slate Tonal** (#535f70, container #d7e3f7): tonal buttons, selected chips, the active nav-bar pill. Quiet selection, never a kind colour.

### Tertiary
- **Hockey Amber-Brown** (#8b4a1c, container #ffdbc8, dark #ffb68a): game days only. Its appearance means "there is a game".
- **Ride Teal** (#006a66, container #9cf2ec, dark #80d5d0): cardio sessions only, including the ride timer's Start button. An extension role beyond stock M3.

### Neutral
- **Cool Paper** (#f8f9ff, dark #111318): page surface and app bar at rest.
- **Surface containers** (low #f2f3fa, standard #eceef4, high #e6e8ee, highest #e1e2e8; dark #191c20 to #33353a): week strip, cards and sheet (low), nav bar and scrolled app bar (standard), rest/busy kind containers (high).
- **On-surface** (#191c20) and **on-surface-variant** (#43474e): text and secondary text. **Outline** (#73777f) for field strokes and outlined buttons; **outline-variant** (#c3c6cf) for chip borders and dividers.
- **Error** (#ba1a1a, container #ffdad6): destructive text buttons and error states.
- **Inverse surface** (#2e3135): snackbar only.

### Heart-rate zones (Wahoo palette)
Z1 grey (#9e9e9e), Z2 cyan (#29b6e8), Z3 green (#43b02a), Z4 amber (#f2b200), Z5 red (#e53935), with near-black text (#0d0f12) on all of them. Dark mode lifts each to a brighter variant. Used for zone chips in the plan and as the full-screen flood on the ride timer; they match the Wahoo app on purpose.

### Named Rules
**The Kind Colour Rule.** A day kind uses its one role everywhere (glyph, container, FAB, chip accent) via the `kind-*` helper classes. Never assign lift, ride or game colour to anything else.
**The Zone Fidelity Rule.** Zone colours are reserved for heart-rate zones and keep the Wahoo hues so both apps agree.
**The Role Names Rule.** Components read `var(--md-*)` roles; no raw hex in screens, so dark mode follows for free.

## Typography

**Display / Body / Label Font:** Roboto Flex (self-hosted variable woff2, latin and latin-ext subsets, weights 100-1000), falling back to Roboto, system-ui, sans-serif.

**Character:** One family, the Android system voice, with hierarchy from the M3 type scale and weight 400/500 rather than extra faces. Numbers use tabular figures (`.num`) so clocks, weights and dates do not jitter.

### Hierarchy
- **Display** (400, 45px, 52px): large numeric moments.
- **Headline** (400, 32/28/24px, 40/36/32px): sheet and hero targets (e.g. 32px target readout).
- **Title** (22px/400 for app bar and sheet titles; 16px/500 and 14px/500 for list heads and section titles).
- **Body** (16/14/12px, tracking 0.25/0.25/0.4px): copy, list supporting lines. Subtitles use on-surface-variant.
- **Label** (14px/500 and 12px/500, 0.5px tracking): buttons, chips, nav labels, week-strip weekday letters.
- **Ride timer scale:** clock up to 168px (`min(34vw, 168px)`), step label 32px, target 30px, for arm's-length reading.

### Named Rules
**The Tabular Rule.** Any figure that changes or aligns (clock, weight, date, reps) uses tabular numerals.

## Layout

A single centred column capped at 640px with a 16px gutter (`--gutter`). Vertical rhythm in the Today screen is 16px between blocks. The sticky top app bar (min-height 64px) holds title, optional subtitle (date and phase) and trailing actions; the fixed bottom nav is 80px plus the safe-area inset, and content reserves that space. Targets are 48px (`--tap`) with 56px for list rows, fields and the large button; the in-training chip grows to 40px. Check-in chips scroll horizontally without a scrollbar. Immersive screens (workout, ride) drop the nav and use the whole viewport.

## Elevation & Depth

Tonal layering first: depth is stepped surface containers (surface, low, standard, high), not shadows. Shadows appear only on things that float above the page.

### Shadow Vocabulary
- **Sheet** (`box-shadow: 0 -1px 8px var(--md-shadow)`): the bottom sheet panel, over a 32% black scrim.
- **FAB** (`0 1px 3px var(--md-shadow), 0 4px 8px 3px` at 60% shadow): extended FAB.
- **Snackbar** (`0 3px 6px var(--md-shadow)`).

### Named Rules
**The Float Only Rule.** Cards, list rows and the strip are flat tonal surfaces. Only the FAB, sheet and snackbar carry a shadow.

## Shapes

Material 3 shape scale: 4px (fields, snackbar), 8px (chips, zone chips), 12px (week-strip glyphs, inline panels), 16px (cards, strip, FAB), 28px (hero card, sheets, ride plan card), full pill (buttons, nav pill, date circle, progress bars). Buttons are always pills; fields are 4px outlined rectangles with a notched floating label that thickens to 2px primary on focus. Hover and press use a currentColor state layer at 8% and 12% opacity, not colour swaps.

## Components

### Buttons
- **Shape:** pill (999px), 40px high, 14px/500 label, 24px side padding (16px left when an icon leads). Large: 56px, 16px label.
- **Filled:** primary on on-primary; in a kind context `.k` uses the kind colour.
- **Tonal:** secondary-container; **Outlined:** transparent with 1px outline; **Text:** primary text, 12px padding; **Danger:** error-coloured text.
- **States:** state layer 8% hover, 12% active; disabled becomes 12% on-surface fill with 38% text.
- The ride Start button is the large variant in ride teal, 64px high.

### Chips
- Filter chips: 32px, 8px radius, 1px outline-variant border, on-surface-variant text. Selected: secondary-container fill, no border, leading check. Backed by a visually hidden checkbox so they work without JS. Used for check-in (Tired, Short on time, Can't today, Sore legs) and a trailing "Something else..." chip.

### Cards / Containers
- **Hero card:** 28px radius, 20px padding, filled with the day kind's container colour, 56px kind icon tile at 16px radius. Rows inside are separated by a 14% on-container hairline.
- **Surface card / week strip / plan card:** low container, 16px (strip, card) or 28px radius, no border, no shadow.

### Inputs / Fields
- Outlined, 56px, 4px radius, 1px outline; label sits on the top border with the surface behind it (`--field-bg`). Focus is a 2px primary border and primary label. Supporting text sits below at 12px. Native select uses a drawn chevron.

### Navigation
- **Bottom nav:** four destinations (Today, Plan, History, Setup), 80px, surface-container fill, 64x32 pill indicator in secondary-container that scales in on activation, active label weight 700. Hidden on workout and ride.
- **Top app bar:** sticky, title-l, subtitle in body-m variant, optional back/close icon button; surface at rest, surface-container once scrolled.

### Week Strip (signature)
Seven columns on a low container: weekday letter, date number (today in a filled primary circle), and a 36px glyph tile in the kind colour. Game > lift > ride > busy > rest decides the kind; completed days show a check on a solid kind fill; rest is faded, busy has a dashed outline, past days dim to 60%. The whole strip links to Plan.

### Bottom Sheet and Snackbar
- Sheet: native `<dialog>`, 28px top radius, 32x4 drag handle, drag-down to dismiss, rises with emphasized-decelerate 400ms, leaves in 200ms accelerate. Holds forms (adjust, log ride).
- Snackbar: inverse-surface, 4px radius, auto-dismiss 4-10s, sits above the nav bar; errors use alert role.

### Extended FAB
56px, 16px radius, lives above the nav at right 16px. Takes the kind colour on lift and ride days ("Start workout" / "Start ride"); otherwise primary-container for "Adjust".

### Ride Timer Flood (signature)
The ride screen background is the current step's target zone colour with a 600ms colour transition; text is near-black on all zones, controls are 72px pills on a 14% black scrim.

## Do's and Don'ts

### Do:
- **Do** colour by kind with the `kind-*` helpers (`--k`, `--k-on`, `--k-c`, `--k-on-c`) so a lift, ride or game reads the same on every screen.
- **Do** use `var(--md-*)` roles and the `--shape-*` scale; keep light and dark symmetrical.
- **Do** keep targets at 48px or larger, and larger still (56-72px) in workout and ride.
- **Do** transition between tabs with the M3 fade-through and keep reduced-motion honoured (durations collapse to 0.01ms).
- **Do** use drawn Material icons from `Icon.svelte`.

### Don't:
- **Don't** use zone colours or kind colours for decoration.
- **Don't** add shadows to cards or rows; elevation is for the FAB, sheet and snackbar.
- **Don't** stack bordered web-style cards; use tonal containers.
- **Don't** hide the nav on tab screens, or show it on workout and ride.
- **Don't** use a different type family or swap Roboto Flex for a system display face.
