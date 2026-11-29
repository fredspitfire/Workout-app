# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One user: the owner, an adult recreational hockey player who lifts at home and rides an
indoor bike. He trains weekday evenings after work and family time, and sometimes on
weekend afternoons, with energy and time that change day to day. He opens the app from a
home-screen icon on an Android phone (Pixel).

## Product Purpose

A personal, self-hosted training coach that replaces a paid adaptive-lifting
subscription. It plans each week of lifting and cardio around real life: a fixed weekly
game, games and busy evenings read from his calendar, and how he feels on the day. It
then tells him exactly what to do in each session. Success: he opens it, knows tonight's
session in seconds, does it, logs it with minimal taps, and the plan keeps adapting
without him managing it.

## Positioning

Unlike generic workout apps, the week is built around his hockey schedule and calendar.
Missed workouts extend a phase instead of skipping ahead. A deterministic engine owns
every number (weights, reps, ride minutes and heart-rate targets), and AI only handles
the fuzzy parts (exercise choice, plain-language adjustments like "kid was up all
night").

## Operating Context

- **Daily check:** a phone reminder at 20:00 on weekdays and 12:30 on weekends offers
  Tired / Short on time / Can't today. Opening the app shows today's session and the
  week.
- **Lifting:** home gym, with the phone on a bench or stand nearby. He glances at it and
  taps between sets to log weight and reps.
- **Riding:** stationary bike, with the phone mounted in front of him and read at arm's
  length during the ride timer (warm-up, intervals, cool-down). A Wahoo TICKR strap
  records heart rate through the Wahoo app, and rides are imported afterwards.
- **Setup:** rare edits to his profile, calendars, reminder times, equipment and the
  Wahoo connection.
- Served over plain http on the home network (no https yet), so it opens from a
  home-screen shortcut in a Chrome tab rather than as an installed standalone app.

## Capabilities and Constraints

- SvelteKit + SQLite, packaged as a Home Assistant add-on. Server-rendered pages with
  form actions; it must work without client JavaScript where practical.
- Screens: Today (today's session, check-in, week, zones, games, Adjust box), Workout
  (lift logging), Ride timer, History, Setup.
- Vocabulary: phases are On-Ramp → Accumulation → Intensification → Deload; "block" =
  one mesocycle; heart-rate zones Z1–Z5; "check-in" = Tired / Short on time / Can't
  today / Sore.
- Single user, no accounts. Repo is public: no personal details in code or copy.
- Undecided: https (deferred), and a native wrapper (Capacitor) is optional and later.

## Brand Commitments

The name is "Training Coach" (short name "Coach"). The existing app icon is in
`static/icon-*.png` and `static/icon.svg`. The owner asked for the app to feel native on
his Pixel (bottom tabs, sheets, a floating main action), in a **dark** style. On
2026-11-29 he chose the **Apple Watch Ultra "Midnight endurance instrument"** style from
the Refero library (after trying Material You, then his Finances app's Sandclock style,
and not loving it). Heart-rate zones keep the Wahoo app's colours.

## Evidence on Hand

Real data lives in his database: logged lifts imported from JEFIT history, the current
block, and calendar-synced games. There are no testimonials or marketing claims, and none
are needed (private tool).

## Product Principles

1. Tonight's answer first: what to do, how long, and how hard, before anything else.
2. Minimal taps while training: logging must never interrupt a set or a ride.
3. The coach adapts, the user doesn't administer: schedule changes and tired days are
   one tap or one sentence.
4. Numbers come from the engine and are shown plainly; explanations stay short.

## Accessibility & Inclusion

The ride view is read at arm's length mid-effort, and lift logging happens with sweaty
hands between sets, so it needs large type and large tap targets.
