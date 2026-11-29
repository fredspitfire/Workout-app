---
version: 1
slug: "src-routes-page-svelte"
primary_target: "src/routes/+page.svelte"
related_targets: ["src/routes/+layout.svelte","src/routes/plan/+page.svelte","src/routes/history/+page.svelte","src/routes/setup/+page.svelte","src/routes/workout/+page.svelte","src/routes/ride/+page.svelte"]
---

# App shell + Today (Training Coach)

Scope: the whole phone app shell (top app bar, bottom navigation, sheets, snackbar) and every screen: Today, Plan, History, Setup, plus the immersive Workout and Ride timer screens. Mode: **Operate**.

Audience and job: the single owner, on a Pixel, evenings at home. Job: know tonight's session in seconds, adapt it in one tap, then log the lift or ride with large targets. Constraints: SvelteKit form actions keep working; plain http (opens in a Chrome tab), so it has to feel native through the UI itself.

History: v1.4.0 shipped a Material You world. On 2026-11-29 the owner replaced it with "the same style as the finance app" (Sandclock, as adapted in the Finances app's DESIGN.md), keeping the native layout.

## Direction contract

THESIS: The coach wears the Finances app's Sandclock world. It's a quiet matte-black console where the only colour that moves is a signal: tonight's session, today, and the button that starts it. It refuses the tinted Material You surfaces it replaced.

OWN-WORLD: Dark only. Abyss #0a0a0a canvas, Carbon #171717 cards with Graphite #222 hairlines, Chalk text with Ash #9b9b9b helpers, Inter 400/500 at +0.05em tracking, tabular figures. 12px cards and inputs, 16px buttons, pill chips with the chosen one filled white, uppercase Ash section labels, no gradients, no shadows. Signal Mint #3fe280 is used for the main action, the active tab (3px underline), today, and the live card's border. Owner-approved additions: lifting stays achromatic, rides take a muted cyan, hockey a muted amber (faint tints, used only to read the week), HR zones keep the Wahoo colours as data, and one red is used for errors.

STORY: He opens Coach, reads the week strip and tonight's live card, taps a check-in pill if needed, then the mint Start. Plan holds the agenda, games, zones and block. History lists past days. Setup is a settings list that saves as he goes.

FIRST VIEWPORT: Top app bar with "Today", the date and the phase on the subtitle line. A hairline carbon week strip with today in a mint circle and kind glyphs outlined in their muted tint. Check-in pills ("As planned" filled white, then "Something else…"). Tonight's session as a carbon card with a mint border. The mint "Start workout" / "Start ride" button floats above the bottom tab bar (Ash tabs, active Chalk with a mint underline).

FORM: Sandclock (the Finances app's world), pinned by the owner: "can you use the same style as the finance app?", with confirmed answers "mostly sandclock but you can use different colors that fit the style when needed", "Keep zone colours", "Keep layout, new look". seed: none (pinned). Signature: the mint live-card border on tonight's session, plus the ride timer flooding the screen with the target zone colour. Motion: a quiet fade between tabs; sheets rise; nothing bounces.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
