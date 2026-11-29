---
version: 1
slug: "src-routes-page-svelte"
primary_target: "src/routes/+page.svelte"
related_targets: ["src/routes/+layout.svelte","src/routes/plan/+page.svelte","src/routes/history/+page.svelte","src/routes/setup/+page.svelte","src/routes/workout/+page.svelte","src/routes/ride/+page.svelte"]
---

# App shell + Today (Training Coach)

Scope: the whole phone app shell (top app bar, bottom navigation, sheets, snackbar) and every screen: Today, Plan, History, Setup, plus the immersive Workout and Ride timer screens. Mode: **Operate**.

Audience and job: the single owner, on a Pixel, evenings at home. Job: know tonight's session in seconds, adapt it in one tap, then log the lift or ride with large targets. Constraints: SvelteKit form actions keep working; plain http (opens in a Chrome tab), so it has to feel native through the UI itself.

History: v1.4.0 was Material You and v1.6.0 was Sandclock (the Finances app's style); the owner didn't love the latter. On 2026-11-29 he picked "Apple Watch Ultra 4 — Midnight endurance instrument" from styles.refero.design, after asking for dark styles. The layout stays.

## Direction contract

THESIS: A midnight endurance instrument. Black exhibition bays where big, confident white numbers (tonight's weights, the ride countdown) do the talking, and colour is rationed so it means something. It refuses Sandclock's whisper-quiet small tracked type.

OWN-WORLD: Absolute Black #000 canvas, Carbon #111111 cards with 28px corners, no borders and no shadows (contrast separates). Polar White #f5f5f7 text, Steel #86868b helpers. Inter (the reference's SF Pro fallback) at 600 for headlines and figures, with near-tight tracking. Pill buttons and inputs, 36px charcoal selector chips with the chosen one white. Colour is rationed: Purchase Blue #0071e3 for the main action only, Battery Green #00d959 for rides and endurance metrics, Launch Orange #ff791b on Ember #311400 for hockey. Lifting is white. HR zones keep the Wahoo colours.

STORY: He opens Coach and reads the week strip and tonight's card: big white weights or a green ride. He taps a check-in chip if needed, then the blue Start pill. Plan holds the agenda, games, zones and block. History lists past days. Setup is a settings list that saves as he goes.

FIRST VIEWPORT: Large "Today" title with the date and phase below it. A Carbon week strip with today in a white circle and kind tiles (lift charcoal/white, ride green on dark green, hockey orange on ember). Check-in chips ("As planned" white, then "Something else…"). Tonight's session on a 28px Carbon card with 600-weight figures. The blue "Start workout" / "Start ride" pill floats above an Apple-style tab bar (active white, inactive Steel).

FORM: Apple Watch Ultra 4, "Midnight endurance instrument" (styles.refero.design), pinned by the owner: "ok lets go with apple watch ultra", after "i like dark theme styles". The layout half is pinned by his earlier answer "Keep layout, new look (Recommended)" (same screens, navigation, bottom tabs, sheets, floating Start), and the zones by "Keep zone colours (Recommended)". seed: none (pinned). Signature: big white figures on black; the ride timer floods the screen with the target zone colour. Motion: a quiet fade between tabs; sheets rise.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
