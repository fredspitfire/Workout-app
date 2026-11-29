---
version: 1
slug: "src-routes-page-svelte"
primary_target: "src/routes/+page.svelte"
related_targets: ["src/routes/+layout.svelte","src/routes/plan/+page.svelte","src/routes/history/+page.svelte","src/routes/setup/+page.svelte","src/routes/workout/+page.svelte","src/routes/ride/+page.svelte"]
---

# App shell + Today (Training Coach)

Scope: the whole phone app shell (top app bar, bottom navigation, sheets, snackbar) and every screen: Today, Plan (new tab), History, Setup, plus the immersive Workout and Ride timer screens. Mode: **Operate**.

Audience and job: the single owner, on a Pixel, evenings at home. Job: know tonight's session in seconds, adapt it in one tap, then log the lift or ride with large targets. Constraints: SvelteKit form actions keep working; plain http (opens in a Chrome tab), so it has to feel native through the UI itself; Material controls only.

## Direction contract

THESIS: A Pixel-native Material You app where the week is coloured by what fills each day. The day kinds (lift, ride, game, rest) each own a tonal role across every screen. It refuses the generic stacked-cards web dashboard the app had before.

OWN-WORLD: Material 3 tonal scheme, dark and light following the system. Primary blue = lifting; ride teal = cardio; tertiary orange = hockey; neutral surface containers = rest and busy evenings. Heart-rate zones use the Wahoo app's colours (grey, cyan, green, amber, red) so both apps match. Roboto Flex, M3 type scale, 28px sheets, pill indicators, filter chips, tonal and filled buttons, drawn Material icons.

STORY: He opens Coach and sees today's date, the week strip and tonight's session in its kind colour. He taps a check-in chip if he's tired, then Start. Plan holds the agenda, games, zones and block. History lists past days. Setup is the settings list.

FIRST VIEWPORT: Top app bar with "Today" and the date, with the phase on the subtitle line. Below it, a 7-day week strip (signature move), each day a column with a kind-coloured glyph and today's date in a filled circle. Then the check-in filter chips. Then the hero session card in its kind's tonal container. The day's primary action is the extended FAB in the kind colour ("Start workout" / "Start ride"), above the bottom navigation bar (Today · Plan · History · Setup). Free-text Adjust is the trailing "Something else…" chip in the check-in row, and becomes the FAB on rest, game and completed days.

FORM: Material You (Android) app shell, pinned by the user. seed: none (pinned). "Pixel / Material You — Feels like a Google app on your Pixel: bottom tab bar (Today · Plan · History · Setup), top app bar, big rounded cards, bottom sheets for forms". Signature interaction: kind-tinted week strip + ride timer that floods the screen with the current target zone's colour. Motion grammar: M3 fade-through between tabs (View Transitions), sheets rise with emphasized-decelerate, snackbar slides up.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
