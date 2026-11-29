---
name: Training Coach
description: A native-feeling phone training app in the Sandclock world, a matte-black console where mint is a signal and the week is read by quiet tints.
colors:
  abyss: "#0a0a0a"
  carbon: "#171717"
  graphite: "#222222"
  ash: "#9b9b9b"
  chalk: "#ffffff"
  signal-mint: "#3fe280"
  signal-mint-hover: "#5fe996"
  grey-light: "#e4e4e4"
  grey-mid: "#6e6e6e"
  grey-dim: "#474747"
  grey-deep: "#333333"
  surface-container: "#121212"
  surface-container-high: "#1d1d1d"
  surface-container-highest: "#262626"
  alert: "#ff6b5e"
  alert-container: "#2a1312"
  ride: "#6cc6da"
  ride-container: "#0e1e22"
  on-ride-container: "#c8eaf2"
  hockey: "#e2a15f"
  hockey-container: "#21170d"
  on-hockey-container: "#f3d6b6"
  zone-1: "#a8a8a8"
  zone-2: "#4fd0ff"
  zone-3: "#5fd03f"
  zone-4: "#ffc82e"
  zone-5: "#ff5a4e"
  on-zone: "#0d0f12"
typography:
  display:
    fontFamily: "Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "44px"
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: "0.02em"
  headline:
    fontFamily: "Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.05em"
  title:
    fontFamily: "Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.05em"
  body:
    fontFamily: "Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.43
    letterSpacing: "0.05em"
  label:
    fontFamily: "Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "0.08em"
rounded:
  md: "12px"
  xl: "16px"
  btn: "16px"
  full: "9999px"
spacing:
  gutter: "16px"
  tap: "48px"
  nav-h: "72px"
components:
  button-filled:
    backgroundColor: "{colors.signal-mint}"
    textColor: "{colors.abyss}"
    rounded: "{rounded.btn}"
    height: "40px"
    padding: "0 18px"
  button-outlined:
    textColor: "{colors.chalk}"
    rounded: "{rounded.btn}"
    height: "40px"
    padding: "0 18px"
  button-text:
    textColor: "{colors.chalk}"
    rounded: "{rounded.btn}"
    height: "40px"
    padding: "0 10px"
  button-large:
    backgroundColor: "{colors.signal-mint}"
    textColor: "{colors.abyss}"
    rounded: "{rounded.btn}"
    height: "52px"
    padding: "0 24px"
  chip:
    textColor: "{colors.ash}"
    rounded: "{rounded.full}"
    height: "34px"
    padding: "0 14px"
  chip-selected:
    backgroundColor: "{colors.chalk}"
    textColor: "{colors.abyss}"
    rounded: "{rounded.full}"
    height: "34px"
  field:
    backgroundColor: "{colors.abyss}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
    height: "52px"
    padding: "15px 14px"
  surface-card:
    backgroundColor: "{colors.carbon}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
  live-card:
    backgroundColor: "{colors.carbon}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
  week-strip:
    backgroundColor: "{colors.carbon}"
    rounded: "{rounded.md}"
    padding: "8px 4px 12px"
  bottom-sheet:
    backgroundColor: "{colors.carbon}"
    rounded: "{rounded.xl}"
  navbar:
    backgroundColor: "{colors.abyss}"
    textColor: "{colors.ash}"
    height: "72px"
  fab-extended:
    backgroundColor: "{colors.signal-mint}"
    textColor: "{colors.abyss}"
    rounded: "{rounded.btn}"
    height: "56px"
    padding: "0 20px 0 16px"
  snackbar:
    backgroundColor: "{colors.carbon}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
    height: "48px"
---

# Design System: Training Coach

## Overview

**Creative North Star: "The Quiet Console"**

Training Coach wears Sandclock, the world of the owner's Finances app (pinned by the owner, not seeded). It is a matte-black console where the only colour that moves is a signal: tonight's session, today, and the button that starts it. Everything else is Abyss, Carbon, Graphite, Ash and Chalk. The Material You world it replaced (tonal blue containers, Roboto Flex, light theme) is gone; the native layout survived.

The layout stays native-feeling on a Pixel: bottom tabs, a sticky top app bar, bottom sheets, a snackbar and a floating main action, with workout and ride as immersive screens. Density is thumb-first. Body copy is 15px (Finances uses 14px) because the app is read at arm's length and with sweaty hands. The week is still readable at a glance, but through faint tints and outlines on the kind glyphs, never through filled colour fields.

**Key Characteristics:**
- Dark only. Abyss canvas, Carbon cards, Graphite hairlines; no shadows, no gradients.
- Mint is a signal and never text; lifting is achromatic; rides take a muted cyan and hockey a muted amber as faint tints.
- Inter 400/500 only, with positive 0.05em tracking and tabular figures.
- The `--md-*` role names are kept from the old shell so screens read one vocabulary; only their values are Sandclock.
- Signatures: the kind-glyph week strip with today's mint circle, the mint-bordered live card, and the ride timer that floods the screen with the target heart-rate zone colour.

## Colors

A near-achromatic palette with one signal and two muted kind tints; the Wahoo zone colours are the only saturated hues and they are data.

### Primary
- **Signal Mint** (#3fe280, hover #5fe996): a signal, never text and never a kind. Exactly four uses: the main action fill (filled button, extended FAB on lift and ride days), the 3px active-tab underline, today's date circle in the week strip, and the border of the live card (tonight's session). Text on mint is Abyss.

### Neutral
- **Abyss** (#0a0a0a): page canvas, app bar, nav bar, field fill, text on mint and on chalk-filled chips.
- **Carbon** (#171717): cards, week strip, bottom sheet, snackbar, list-item hover (#1d1d1d).
- **Graphite** (#222222): the hairline on every container, divider and button outline.
- **Ash** (#9b9b9b): secondary text, section labels, inactive tabs, placeholders.
- **Chalk** (#ffffff): primary text, the selected chip fill, the focus label.
- **Grey ramp** (#e4e4e4 lift glyphs, #6e6e6e link underlines and disabled text, #474747 outlines and busy-day dashes, #333333): achromatic helpers between Ash and Graphite.
- **Surface steps** (#121212, #1d1d1d, #262626): the role aliases `surface-container`, `-high`, `-highest` for pressed and hover states.

### Kind tints (muted, used as faint fills and outlines only)
- **Ride Cyan** (#6cc6da, container #0e1e22, on-container #c8eaf2): rides. A quiet cousin of Wahoo's Zone 2.
- **Hockey Amber** (#e2a15f, container #21170d, on-container #f3d6b6): game days.
- **Lift** is achromatic (#e4e4e4 on Carbon). **Rest and busy** are Ash on Carbon.

### Alert
- **Alert Red** (#ff6b5e, container #2a1312): the one red, for errors, destructive text buttons and the error snackbar border.

### Heart-rate zones (Wahoo palette, data only)
Z1 #a8a8a8, Z2 #4fd0ff, Z3 #5fd03f, Z4 #ffc82e, Z5 #ff5a4e, with near-black (#0d0f12) text on all of them. They colour zone chips in the plan and the full-screen ride flood, and match the Wahoo app on purpose.

### Named Rules
**The Signal Only Rule.** Mint is a signal: main action fill, active-tab underline, today's circle, live-card border. Never text, never icon colour, never a kind.
**The Kind Tint Rule.** A day kind uses its tint through `kind-*` helpers (`--k`, `--k-on`, `--k-c`, `--k-on-c`) as a faint container and outline only. Lifting stays achromatic.
**The Zone Fidelity Rule.** Zone colours belong to heart-rate zones and keep the Wahoo hues so both apps agree. They are never decoration.
**The One Red Rule.** Red appears only for errors and destructive actions.
**The Role Names Rule.** Components read `var(--md-*)` and `var(--s-*)`; screens carry no raw hex.

## Typography

**Display / Body / Label Font:** Inter (self-hosted variable woff2, latin and latin-ext subsets), falling back to Segoe UI, system-ui, sans-serif.

**Character:** One family, an instrument-panel voice. Positive 0.05em tracking on all text gives labels a technical quality; weight 400 carries everything and 500 is reserved for headings, figures and the main action. Nothing heavier than 500.

### Hierarchy
- **Display** (500, 44px, 1.1, 0.02em): large numeric moments.
- **Headline** (500, 32/28/24px, 1.2): readouts and sheet targets.
- **Title** (500, 20px, 1.4 for app bar and sheet titles; 16px and 14px for list heads).
- **Body** (400, 15px page default, 1.43; 16/14/12px variants): copy and list lines. Secondary lines are Ash at 13px.
- **Label** (500, 12px, 0.08em, uppercase): section titles and field labels, always Ash; the way Finances names its figures.
- **Ride timer scale:** clock up to 168px (`min(34vw, 168px)`), step label 32px, target `min(7vw, 30px)`, for arm's-length reading.

### Named Rules
**The Tabular Rule.** Any figure that changes or aligns (clock, weight, reps, date) uses tabular numerals (`.num`).
**The Two Weights Rule.** Inter 400 and 500 only.

## Layout

A single centred column capped at 640px with a 16px gutter. The sticky top app bar (min-height 64px) holds a 20px title, an Ash subtitle (date and phase) and trailing actions, on Abyss with a Graphite hairline once scrolled. The fixed bottom tab bar is 72px plus the safe-area inset on Abyss with a Graphite top border; content reserves that space. Targets are 48px, rows 56px, fields 52px, large buttons 52px; workout and ride go larger (64-104px controls). Check-in pills scroll horizontally without a scrollbar. Workout and ride are immersive: no tab bar, whole viewport.

## Elevation & Depth

Flat. There are no shadows and no gradients anywhere; depth is a Carbon card on an Abyss canvas bounded by a 1px Graphite hairline, and sheets sit over a 60% black scrim. The only emphasis device is the mint border on the live card. (The ride timer's on-flood zone chip carries a 2px ring in the on-zone colour; that is an outline, not a shadow.)

### Named Rules
**The Hairline Rule.** Separation comes from 1px Graphite borders and Carbon-on-Abyss, never from shadow.

## Shapes

12px is the minimum container radius: cards, fields, the week strip, glyph tiles, snackbar. 16px for buttons, the FAB, the sheet's top corners and the ride timer's main control. Pills (9999px) for chips, segmented choices, the date circle, icon buttons and progress bars. Fields are plain 12px outlined boxes with the label above, not notched.

## Components

### Buttons
- **Shape:** 16px radius, 40px high, 14px, 18px side padding; large is 52px at 15px.
- **Filled (the one main action per screen):** Signal Mint fill, Abyss text, weight 500; hover #5fe996.
- **Outlined / tonal:** transparent, 1px Graphite border, Chalk text; hover border turns Ash.
- **Text:** Chalk with an underline in #6e6e6e that goes white on hover. **Danger:** Alert Red.
- **Disabled:** #6e6e6e text, Graphite border, transparent.

### Chips
Pills, 34px, 1px Graphite border, Ash text. The chosen one is filled white with Abyss text and a leading check. Backed by a visually hidden checkbox so they work without JS. Used for check-in (Tired, Short on time, Can't today, Sore legs) and "Something else...".

### Cards / Containers
- **Surface card:** Carbon, 12px, 1px Graphite, no shadow.
- **Live card (signature):** tonight's session card with a Signal Mint border; the glyph tile carries the kind's muted tint outline. Rows inside are separated by a 14% on-container hairline.

### Inputs / Fields
Label above in uppercase Ash 12px, input below: 52px, 12px radius, Abyss fill, 1px Graphite border, 15px text. Focus turns the border Ash and the label Chalk; caret is mint. Supporting text sits below in Ash 12px. Native select uses a drawn Ash chevron.

### Lists and section labels
Rows are 56px, 16px gaps, head 15px with an Ash 13px supporting line and tabular trailing figure; pressed rows hover to #1d1d1d. Section titles are 12px/500 uppercase Ash with 0.08em tracking.

### Navigation
- **Bottom tabs:** four destinations (Today, Plan, History, Setup) on Abyss with a Graphite top border. Inactive Ash, active Chalk at weight 500 with a 3px Signal Mint underline that scales in. Hidden on workout and ride.
- **Top app bar:** sticky, Abyss, 20px title, Ash subtitle, optional back or close icon button.

### Week Strip (signature)
Seven columns on a Carbon, Graphite-bordered 12px container: weekday letter, date number (today in a filled mint circle with Abyss text) and a 36px glyph tile. Game, lift, ride show a kind-tint container with a 35% tint outline; completed days fill solid in the kind colour with a check; rest fades to 45%, busy has a dashed outline, past days dim to 60%. The whole strip links to Plan.

### Bottom Sheet and Snackbar
- Sheet: native `<dialog>`, Carbon, 1px Graphite, 16px top radius, 32x4 drag handle, drag down to dismiss, rises 400ms on emphasized-decelerate, leaves in 200ms. Holds forms (adjust, log ride).
- Snackbar: Carbon, Graphite border, 12px radius, above the tab bar, auto-dismiss 4-10s with a text OK button; errors use the alert role, an Alert Red border and text.

### Extended FAB
56px, 16px radius, right 16px above the tab bar. On lift and ride days ("Start workout", "Start ride") it is the Signal Mint main action; otherwise an Abyss fill with a #474747 outline for "Adjust". Hover and press use a currentColor layer at 8% and 12%.

### Ride Timer Flood (signature)
The ride screen background is the current step's zone colour with a 600ms colour transition; text is near-black on every zone, controls are 72px circles on a 14% black scrim, and the main control is a 104px near-black square (16px radius).

## Motion
A quiet fade between tabs (90ms out, 180ms in), sheets rise on emphasized-decelerate, the snackbar slides up 16px, the active-tab underline scales in over 250ms, state changes take 150ms. Nothing bounces. Reduced motion collapses durations to 0.01ms.

## Do's and Don'ts

### Do:
- **Do** reserve Signal Mint for the main action fill, the active-tab 3px underline, today's circle and the live-card border.
- **Do** colour days by kind with the `kind-*` helpers, as faint tints and outlines; keep lifting achromatic.
- **Do** read `var(--md-*)` and `var(--s-*)` roles and the `--shape-*` scale.
- **Do** keep body at 15px, inputs at 52px and targets at 48px or larger, larger still (64-104px) in workout and ride.
- **Do** use tabular numerals for every changing figure.
- **Do** keep zone colours at the Wahoo values.

### Don't:
- **Don't** set text or icons in mint, or use mint as a kind colour.
- **Don't** add shadows or gradients; separate with Graphite hairlines.
- **Don't** use a second red, a light theme, or any weight above 500.
- **Don't** use container radii under 12px or pill-shaped buttons; chips and icon buttons are the only pills.
- **Don't** use zone or kind colours for decoration.
- **Don't** show the tab bar on workout and ride, or hide it on the tab screens.
