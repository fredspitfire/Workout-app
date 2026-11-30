---
name: Training Coach
description: A native-feeling phone training app in the Midnight endurance instrument world, an absolute-black dark canvas where blue is the one action, green is endurance, and separation comes from contrast alone.
colors:
  absolute-black: "#000000"
  carbon: "#111111"
  graphite: "#1d1d1f"
  control-charcoal: "#333336"
  control-charcoal-hover: "#3d3d40"
  surface-container: "#0a0a0a"
  hairline: "#232325"
  divider-gray: "#6e6e73"
  steel: "#86868b"
  glyph-silver: "#cccccc"
  polar-white: "#f5f5f7"
  purchase-blue: "#0071e3"
  purchase-blue-hover: "#0077ed"
  on-action: "#ffffff"
  link-blue: "#2997ff"
  battery-green: "#00d959"
  ride-container: "#04200f"
  on-ride-container: "#b6f5cf"
  launch-orange: "#ff791b"
  ember-black: "#311400"
  on-ember: "#ffd5b8"
  alert: "#ff453a"
  alert-container: "#2c0c0a"
  on-alert-container: "#ffc4bf"
  zone-1: "#a8a8a8"
  zone-2: "#4fd0ff"
  zone-3: "#5fd03f"
  zone-4: "#ffc82e"
  zone-5: "#ff5a4e"
  on-zone: "#0d0f12"
typography:
  display:
    fontFamily: "Inter, -apple-system, SF Pro Text, system-ui, sans-serif"
    fontSize: "48px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Inter, -apple-system, SF Pro Text, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.14
    letterSpacing: "-0.005em"
  title:
    fontFamily: "Inter, -apple-system, SF Pro Text, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, -apple-system, SF Pro Text, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.47
    letterSpacing: "-0.01em"
  label:
    fontFamily: "Inter, -apple-system, SF Pro Text, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "-0.01em"
rounded:
  badge: "6px"
  sm: "12px"
  md: "16px"
  card: "28px"
  chip: "36px"
  pill: "980px"
  full: "9999px"
spacing:
  gutter: "16px"
  card-pad: "20px"
  tap: "48px"
  nav-h: "72px"
components:
  button-primary:
    backgroundColor: "{colors.purchase-blue}"
    textColor: "{colors.on-action}"
    typography: "{typography.title}"
    rounded: "{rounded.pill}"
    height: "44px"
    padding: "0 20px"
  button-primary-hover:
    backgroundColor: "{colors.purchase-blue-hover}"
  button-primary-large:
    backgroundColor: "{colors.purchase-blue}"
    textColor: "{colors.on-action}"
    rounded: "{rounded.pill}"
    height: "64px"
  button-secondary:
    backgroundColor: "{colors.control-charcoal}"
    textColor: "{colors.polar-white}"
    rounded: "{rounded.pill}"
    height: "44px"
    padding: "0 20px"
  button-secondary-hover:
    backgroundColor: "{colors.control-charcoal-hover}"
  button-text:
    backgroundColor: "transparent"
    textColor: "{colors.link-blue}"
    rounded: "{rounded.pill}"
    padding: "0 8px"
  chip:
    backgroundColor: "{colors.graphite}"
    textColor: "{colors.glyph-silver}"
    rounded: "{rounded.chip}"
    height: "36px"
    padding: "0 16px"
  chip-selected:
    backgroundColor: "{colors.polar-white}"
    textColor: "{colors.absolute-black}"
    rounded: "{rounded.chip}"
  card:
    backgroundColor: "{colors.carbon}"
    textColor: "{colors.polar-white}"
    rounded: "{rounded.card}"
    padding: "20px"
  card-ride:
    backgroundColor: "{colors.ride-container}"
    textColor: "{colors.on-ride-container}"
    rounded: "{rounded.card}"
  card-game:
    backgroundColor: "{colors.ember-black}"
    textColor: "{colors.on-ember}"
    rounded: "{rounded.card}"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.polar-white}"
    rounded: "{rounded.pill}"
    height: "48px"
    padding: "12px 18px"
  sheet:
    backgroundColor: "{colors.graphite}"
    textColor: "{colors.polar-white}"
    rounded: "{rounded.card}"
  nav-bar:
    backgroundColor: "{colors.absolute-black}"
    textColor: "{colors.steel}"
    height: "72px"
---

# Design System: Training Coach

## Overview

**Creative North Star: "The Midnight Endurance Instrument"**

A phone training app dressed like the face of a sports watch. The canvas is absolute black, content sits on near-black Carbon cards with big round corners, and every number is large, white, and set in confident 600-weight type. Nothing glows, floats, or casts a shadow. Panels are told apart by how much lighter than black they are, and that is the only depth the system has.

Colour is rationed by meaning. One blue fill per screen says "do this now". Green says endurance: rides, completed sets, metrics. Orange on ember says hockey. Lifting itself is plain white. Heart-rate zones keep the Wahoo app's palette because they are data the owner already reads elsewhere, and the ride timer floods the whole screen in the target zone's colour so it can be read at arm's length mid-effort.

The tone is quiet, instrument-grade, and gym-sized: tap targets are generous because hands are sweaty and the phone sits on a bench or a bike mount.

**Key Characteristics:**
- Dark only, absolute black canvas, no light theme.
- Separation by contrast: black, Carbon, Graphite, Control Charcoal. No shadows, no gradients.
- One blue action per screen; green, orange and zone colours each carry one meaning.
- Sentence-case headings, 600-weight figures, near-tight tracking.
- Pills for controls, 28px corners for containers, 36px selector chips.

## Colors

A black-and-grey instrument palette with three rationed signal hues and a data-only zone scale.

### Primary
- **Purchase Blue** (#0071e3): the main action only: Start, Log set, Save, and the Today floating action. Hover steps to #0077ed. Text on it is white. Never used for decoration or for secondary buttons.
- **Link Blue** (#2997ff): links, text buttons, focus rings, input focus borders, and the text caret. This is the dark-surface link blue; it is not a fill.

### Secondary
- **Battery Green** (#00d959): endurance and performance. Ride identity, completed-set badges, completed progress segments, the ride total figure. Rides sit on the dark-green container (#04200f) with pale green text (#b6f5cf).

### Tertiary
- **Launch Orange** (#ff791b): hockey games only, as a badge and glyph colour on Ember Black (#311400) with peach text (#ffd5b8).

### Neutral
- **Absolute Black** (#000000): page canvas, app bar, tab bar base, ride-timer inner bars, text on light-filled chips.
- **Carbon** (#111111): cards, the week strip, the hero for lifting. A near-black step (#0a0a0a) exists as a container surface.
- **Graphite** (#1d1d1f): sheets, menus, snackbars, idle selector chips, list-row hover.
- **Control Charcoal** (#333336): button and control fills, chips on sheets, round steppers (hover #3d3d40).
- **Hairline** (#232325): 1px separators on Carbon and under the scrolled app bar.
- **Divider Gray** (#6e6e73): input borders, the dashed outline for busy days.
- **Steel** (#86868b): helper text, inactive tab labels, placeholders, field labels.
- **Glyph Silver** (#cccccc): secondary ink, idle chip text, icon buttons.
- **Polar White** (#f5f5f7): primary text and the selected state (selected chip, today's date, active progress segment).
- **Alert** (#ff453a): errors and missed sets, on #2c0c0a containers with #ffc4bf text.

### Heart-rate zones (data)
Zone 1 #a8a8a8, Zone 2 #4fd0ff, Zone 3 #5fd03f, Zone 4 #ffc82e, Zone 5 #ff5a4e, with near-black text (#0d0f12). These are the Wahoo app's colours and appear only where a zone is being communicated: zone chips and the ride timer flood.

### Named Rules
**The One Blue Rule.** Purchase Blue fills exactly one thing: the screen's main action. If two blue fills are on screen, one of them is wrong.
**The Meaning-Per-Hue Rule.** Green is endurance, orange is hockey, zone colours are zones, red is error. A hue never changes job, and lifting stays white.
**The Contrast Not Shadow Rule.** Depth is stepped surface lightness (black, Carbon, Graphite, Charcoal). Never a shadow, glow, or gradient.

## Typography

**Display Font:** Inter (self-hosted, with -apple-system, SF Pro Text, system-ui fallback)
**Body Font:** Inter, same stack
**Label/Mono Font:** none; numbers use tabular figures

**Character:** Inter stands in for SF Pro, which the web cannot use. Headlines and figures are 600 with slightly negative tracking; body copy is regular weight. Large numbers are the hero.

### Hierarchy
- **Display** (600, 48px, 1.0): big numbers such as ride totals and key figures.
- **Headline** (600, 32 / 28 / 24px, about 1.14): screen titles, load weights on the hero card (28px).
- **Title** (600, 21 / 17 / 15px): card titles, list headings, main button labels.
- **Section title** (600, 22px, 1.2, sentence case, white): headings that open a group.
- **Body** (400, 17 / 15 / 13px, 1.47 / 1.4 / 1.38): reading text; 13px for helper copy in Steel.
- **Label** (600, 15px and 12px): tab labels, small set-index badges.
- **Ride clock** (600, min(34vw, 168px), line-height 1, wdth 110): the one oversized element, for arm's-length reading.
- **Stepper figure** (600, 40px): weight and rep entry.

### Named Rules
**The Sentence-Case Rule.** Headings and labels are sentence case, white or Steel, never letter-spaced caps.
**The Tabular Figure Rule.** Every changing number uses tabular figures so values do not jitter.

## Layout

A single centred column capped at 640px with a 16px gutter and 16px gaps between cards; cards use 20px internal padding. A sticky app bar (64px minimum, black, with a hairline appearing on scroll) sits above content, and a fixed 72px bottom tab bar with five destinations (Today, Plan, Progress, History, Setup) sits below. The lifting and riding screens are immersive: the tab bar disappears and the main action is a 64px pill. Today carries an extended floating action pill at bottom right above the tab bar. Tap targets are 44 to 48px at minimum and 64px for in-set actions. Chips scroll horizontally in a row without a visible scrollbar when they overflow. The tab bar and app bar both respect the 640px column on wide screens, and safe-area insets are honoured.

## Elevation & Depth

Flat. There are no shadows, no gradients, and no glows. Depth is expressed by stepping surface lightness: black canvas, Carbon cards, Graphite sheets and snackbars, Control Charcoal controls. The tab bar is a translucent black (92%) with a 20px backdrop blur and a hairline top edge, the one use of blur, because it scrolls over content. Sheets lift only by sliding in over a 60% black scrim. The active zone chip on the ride timer carries a 2px solid ring, not a shadow.

### Named Rules
**The Flat Always Rule.** No surface gets a shadow in any state; hover and press change fill or opacity only.

## Shapes

Rounded and pill-forward. Containers (cards, week strip, snackbars, sheet tops, the hero) use 28px. Selector chips are 36px. All buttons and text inputs are pills (980px). Badges are 6px; list-row hovers and textareas use 12 to 16px. Round controls (icon buttons, set badges, date numbers, steppers) are circles. Cards have no border; the occasional bordered row is a 1px hairline outline used for a completed or historical row, never for emphasis.

## Components

### Buttons
- **Shape:** pill (980px), 44px minimum height, 20px side padding, 16px label.
- **Primary:** Purchase Blue fill, white 600 label. The gym-sized variant is 52px (large) or 64px (in-set Log set, Start ride, 17 to 18px label), larger than a compact store button because it is pressed mid-workout.
- **Secondary / tonal:** Control Charcoal fill, Polar White label, hover #3d3d40.
- **Text:** transparent, Link Blue, underline on hover.
- **Danger:** Alert red label on the neutral fill.
- **States:** press drops opacity to 0.8; disabled is 40%.
- **Kind button:** a kind-coloured fill is available on the Today hero; the blue Today floating action covers lift and ride.

### Chips
- **Style:** Graphite fill, Glyph Silver 15px text, 36px high (40px tall variant), 36px radius; on a sheet the idle fill steps up to Control Charcoal.
- **State:** selected chips turn Polar White with black 600 text and a check; they never turn blue.

### Cards / Containers
- **Corner Style:** 28px.
- **Background:** Carbon; ride cards use the dark-green container and games use Ember Black.
- **Border / shadow:** none.
- **Internal Padding:** 20px (16px on compact lists).

### Inputs / Fields
- **Style:** label above in 13px Steel, then a 48px pill with a 1px Divider Gray border on a transparent fill, 17px text; textareas use a 16px radius; selects show a Steel chevron.
- **Focus:** the border turns Link Blue and the label brightens to Glyph Silver.
- **Error / Disabled:** errors use Alert red text; placeholders are Steel.

### Navigation
- **Style:** fixed 72px bottom bar, five equal destinations, 12px labels, a 64 by 32px icon area.
- **States:** inactive Steel; active Polar White with a 600 label. No tinted indicator pill is drawn.
- **App bar:** black, 64px minimum, title and optional subtitle, hairline on scroll.

### Week strip
A Carbon card of seven day columns. Each column has a weekday label, a date circle (today inverts to white with black text), and a 36px kind glyph: lift glyphs sit on Control Charcoal, ride on dark green, hockey on ember, busy days dashed, rest days dimmed to 45%. A completed day fills with the kind colour; past days drop to 60%.

### Sheets and snackbar
Sheets are Graphite, 28px top corners, a 32 by 4 grab handle, 640px maximum width, sliding in over a 60% scrim, draggable to dismiss. The snackbar is a Graphite bar (28px corners) above the tab bar; errors turn its text Alert red.

### Records and progress
A personal record is a small Polar White badge with black 600 text ("PR", "Est. 1RM", "Heaviest"), on the set chip while lifting and on record rows. Lifting stays white, so records do too: never green or blue. Progress charts are a white line with a dotted last point on Carbon; bars are white for lifting and Battery Green for rides, on Graphite tracks. The training calendar marks days with 6px dots: white lift, green ride, orange hockey. The recovery map is a 3-column grid of Graphite tiles; a muscle under 80% shows its figure in white, recovered ones in Steel, each with a thin white bar. Plates under the weight stepper are small Control Charcoal blocks sized by weight.

### Ride timer (signature component)
While a ride runs, the whole screen floods with the current step's zone colour with near-black ink: step label (32px), the huge clock, target range, next step, a thin progress bar, and 72px controls around a 104px main control. The flood eases between colours over 0.6s and desaturates when paused.

## Do's and Don'ts

### Do:
- **Do** keep Purchase Blue to the single main action on a screen.
- **Do** use Battery Green for rides and completed work, orange on ember for hockey, and plain white for lifting.
- **Do** separate surfaces by stepping black, Carbon, Graphite, Control Charcoal.
- **Do** use 28px cards, 36px chips, and pill buttons and inputs, with 44px minimum and 64px in-set targets.
- **Do** use Link Blue (#2997ff) for links and focus on black, and keep Alert red (#ff453a) for errors.
- **Do** use tabular figures for every changing number.
- **Do** keep the zone palette to zone data and the ride flood.

### Don't:
- **Don't** add shadows, glows, or gradients to any surface.
- **Don't** use blue as decoration, as a selected-chip colour, or on a second button in the same view.
- **Don't** introduce a light theme.
- **Don't** reuse green, orange, or zone colours for anything that is not their meaning.
- **Don't** set headings in letter-spaced caps; use sentence case.
- **Don't** make tap targets smaller than 44px, or in-set actions smaller than 64px.
