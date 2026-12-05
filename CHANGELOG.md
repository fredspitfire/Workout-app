# Changelog

All notable changes to Training Coach. Versions match `ha-addon/config.yaml` and
`GET /health`. Semantic versioning: patch = fixes, minor = features.

## 1.20.0 — 2026-12-04

- **Upgraded to SvelteKit 3** (the app framework), which clears its security
  advisories. Nothing should look or work differently. Behind the scenes:
  - Expected errors (404s, "not found" pages) now log as one-line warnings;
    real failures still log in full with a reference code.
  - The Wahoo "Connect" button may only redirect to Wahoo's own site.
  - The offline cache (service worker) uses SvelteKit 3's new asset list.

## 1.19.1 — 2026-12-04

- Security update: `ws` (pulled in by the database library) bumped past a
  denial-of-service advisory. Nothing changes in the app.

## 1.19.0 — 2026-12-04

- **Android app** (`android-shell/`): the coach in a real app. Inside it the
  screen always stays on during a workout, and the phone buzzes when a rest is
  over, even when it's locked or you're in another app ("Rest over · Next:
  Barbell Squat, set 2 of 3"). Coach updates still come through the add-on.
- **Get the app from Setup**: once the APK is on the HA share, Setup shows a
  "Download the app" button (served at `/android.apk`).
- **Rest timer counts to the clock**, so it's right after the phone was locked.
  In a browser, the page buzzes when the rest ends if it's on screen.

## 1.18.0 — 2026-12-04

- **Sets as lines**, like JEFIT: every set is a row (set, lb, reps). Logged
  sets get a check, the next one follows the steppers as you adjust them, and
  the rest show what's planned. Tap a logged set to fix its weight or reps, or
  delete it.
- **Pull-ups (and other bodyweight lifts) are reps only**: no weight to enter.
  The target is one rep more than you got on every set last time (3·3·3 →
  aim for 4), and a later pull-up day in the same week builds on the earlier one.
- **Screen stays on more reliably**: the plain-http fallback now uses a video
  Chrome counts as "on screen". When the proper screen lock is active, the
  workout header says "screen stays on".

## 1.17.0 — 2026-12-03

From a research review of the coach's numbers:

- **Deload keeps the weight, cuts the volume.** Deload weeks now load at
  4 reps in reserve (about 75% of your estimate instead of 65%), with 2 sets
  for main lifts and accessories. The research favours less volume, not a
  near-rest week.
- **Gentler cut after long breaks**: 88% of your estimate after 6–12 months
  off (was 85%), 85% after a year or more (was 80%).
- **One bad set can't tank next week**: a set below the range lowers your
  estimate by at most 5% per workout. Two bad workouts in a row still back
  the weight off.
- **Longer accessory rest**: about 90 s (was 45–60 s).
- **Zone test every 6 weeks** instead of 8.

## 1.16.0 — 2026-12-01

- **Auto picks the week, not just the split.** Each week the planner fits as
  many lift days as it can around games, busy evenings and recovery rules, up
  to your "most lift days", and lifts at most 2 days in a week with 3+ games.
  The split follows: full body (alternating A and B) for 1–3 days, upper/lower
  at 4, push/pull/legs beyond. A smaller week isn't counted as missed work.
- **Full body is now two different days**: A (squat, bench, pull-ups…) and B
  (deadlift, overhead press, rows…), so each muscle gets hit twice a week.

## 1.15.0 — 2026-12-01

- **Weights follow the phase and your real strength.** Each lift now has a
  strength estimate (estimated 1-rep max) instead of an all-time best. A
  phase's weight is the share of it you can lift for its reps while keeping
  some in reserve: On-Ramp 3 reps in reserve, Accumulation 2,
  Intensification 1, Deload a light 65%. Fewer reps and less in reserve means
  heavier. The estimate rises when you lift more than it predicts and drops
  when a set falls below the range; stopping at the top of the range never
  lowers it.
- **Time off lowers the weights.** The estimate shrinks with the time since
  you last did a lift: nothing under 3 weeks, then 97% up to 6 weeks, 94% to
  12, 90% to 6 months, 85% to a year, 80% beyond. The first workout back
  replaces it with what you actually lift.
- **Fresh block after a break.** More than 4 weeks without lifting starts a
  new block at On-Ramp.

## 1.14.1 — 2026-12-01

- **Exercise picks go by fit, not habit.** The planner's options for each slot
  now mix up to four of your own lifts with the best other options you can do,
  and the AI picks what fits the slot, goal and phase best. How often you've
  done a lift only breaks ties. Exercises you chose with Swap still come first.

## 1.14.0 — 2026-12-01

Fixes from the first real workout.

- **Same weight every set.** Main lifts no longer ramp up set by set: every
  working set is at one weight (up to 3 sets; the warm-ups do the building
  up). The weight goes up next time only when every set reached the top of
  the rep range. Miss a rep and it holds; a set below the range twice in a
  row backs it off ~10%. A tired check-in never moves it up.
- **What you can do at home.** Your own lifts imported from JEFIT (barbell
  calf raise, hanging knee raise, split squats, cable leg curl, rows, presses…)
  are now tagged so the planner can pick them, ranked by how much you've done
  them. New **Can't do at home** list in Setup: those exercises are never
  planned and get swapped out of the current week.
- **Quick swap** on the workout screen, before an exercise's first set: same
  sets and reps, the coach sets the weight, your own lifts first. Optionally
  marks the old one as can't-do. The exercise you pick is planned first in
  that slot from then on.
- **Exercise pictures**: start and end position, alternating, from the public-
  domain free-exercise-db. Tap for a big view.
- **Rest timer for warm-ups**: ticking a warm-up starts a 1-minute rest
  (90 s after the last one).
- **Screen stays on** during a workout (after the first tap). Uses the Wake
  Lock API over HTTPS, a silent looping video on plain http.
- **Supersets are built on the Plan tab** (new Workouts section), not during
  the workout. The workout screen still runs them in rounds.

## 1.13.0 — 2026-11-30

- **Unplanned rides count.** A Wahoo ride on a day with no ride planned now
  counts toward progression when it stands in for one: it takes the place of
  a Zone 2 ride planned for another day that week (judged against that ride,
  then moved to the day you rode), or fills a ride slot that didn't fit around
  games and busy days. Rides beyond the week's count stay extras. Hard rides
  are never swapped for an unplanned one.

## 1.12.2 — 2026-11-30

- **One ride, not two.** The TICKR keeps its own copy of a ride and uploads it
  as a separate Wahoo workout, so rides were imported twice. Wahoo rides that
  overlap in time are now merged: the planned-ride match is kept, the length
  comes from the longer recording, and heart rate from the more complete one
  (the strap's copy survives a Bluetooth dropout). If the first copy to arrive
  was short, progression is redone on the merged ride. Existing duplicates are
  merged at startup (12 pairs, back to 2023).
- CI: a check-in test depended on the real date; it now uses a fixed one.

## 1.12.1 — 2026-11-30

- **Plates on the cable.** The cable is plate-loaded, so cable exercises now
  show which plates go on the loading pin too (every plate on the one pin, so
  two 10s make 20). Setup → Plates also appears when you own only the cable.

## 1.12.0 — 2026-11-30

- **Plate calculator.** On barbell lifts the workout screen shows which plates
  go on each side for the weight entered, from the plates you own. If the weight
  can't be made, it says the closest loads either side. Set your bar weight and
  how many pairs of each plate you have in Setup → Plates (the default is a
  common home set: 45×2, 35×1, 25×2, 10×2, 5×2, 2.5×2 pairs).
- **Supersets and circuits.** "Superset with…" on any exercise groups it with
  the ones you pick. You then do one set of each in turn and rest after the
  round (the longest rest in the group). Two exercises make a superset, three or
  more a circuit. The grouping is remembered, so next week's plan keeps those
  lifts together until you remove it. Weights, reps and sets don't change.
- **Recovery map.** Progress shows how recovered each muscle group is (0–100%)
  and when it'll be ready. It's an estimate from the last few days of sets,
  hockey games and rides: hard work fades over about 3 days for big muscles and
  2 for small ones, a little slower after a sore or tired check-in. Display only.

## 1.11.0 — 2026-11-30

- **Progress tab.** A new tab between Plan and History brings the stats
  together. Body moved here from History.
  - **Personal records while you lift.** Beat your heaviest weight or your best
    estimated 1RM (Epley, sets of 12 reps or fewer) and the set gets a PR badge,
    with what it beat ("est. 1RM 317 lb, was 287"). Bodyweight lifts count rep
    records. Your whole JEFIT history counts as the bar to beat.
  - **Every lift has a page.** Best estimated 1RM, a chart of estimated 1RM,
    top set or volume (1 year or all), records with dates, and every session
    with its PRs marked. Spelling variants from JEFIT ("Pull Ups" and
    "Pull-Up") are one lift.
  - **Sets per muscle this week.** Done against what the plan prescribes, with
    the 12-sets line from the research in PLAN.md. JEFIT exercises with no
    muscle stored get one from their name.
  - **Training calendar and streak.** A month grid with lift, ride and hockey
    days, and weeks in a row with at least one lift or ride.
  - **Month and year reviews.** Lift days, sets, volume, rides, games and
    records, each compared with the period before, plus most-trained lifts, sets
    per muscle, body-weight change and, for a year, month-by-month bars.
- Display only: the engine never reads any of it.

## 1.10.0 — 2026-11-29

- **Body stats.** A new Body page (History → Body) tracks body weight, body fat
  and tape measurements (waist, chest, shoulders, arms, forearms, thighs,
  calves, neck, hips). It has a big current-weight figure, a weight trend chart
  (3 months, 1 year, all), the change since you started, and every entry with
  delete. Log from the blue Log button; blanks are skipped and your last values
  show as hints. Your JEFIT body-stat history comes in once. Display only; the
  engine doesn't use it.

## 1.9.0 — 2026-11-29

- **Heart rate on lifting days.** A Wahoo "Strength" workout (the TICKR strap
  worn while lifting) is now kept as that day's lifting heart rate: History
  shows duration, average and max under the day's lifts. Display only; the
  engine never uses it, and it doesn't count as a ride.
- **History reaches all the way back.** "Show older days" now loads 40 more days
  from the server each time, instead of stopping at the latest 40.

## 1.8.1 — 2026-11-29

- **Wahoo strength sessions are no longer filed as rides.** Workouts named
  "Strength" (a lifting session recorded with the heart-rate strap) are skipped
  on import, and the ones already imported are removed at startup.

## 1.8.0 — 2026-11-29

- **Import all past Wahoo rides** (Setup → Wahoo rides). A one-time background
  import walks your whole Wahoo history, paced to stay under Wahoo's limits
  (about 90 rides an hour), and survives restarts. A rate limit pauses it for
  an hour and it then resumes. Old rides show in History and feed the max-HR check;
  they never change progression. The regular 30-minute sync still looks back
  two weeks.

## 1.7.0 — 2026-11-29

- **New look: "Midnight endurance instrument"** (the Apple Watch Ultra style).
  Pure black, big confident white headlines and numbers, rounded 28px cards
  with no borders, pill buttons and inputs. Colour is rationed: blue is the
  main action, green is rides and endurance, orange is hockey, and lifting is
  white. Heart-rate zones keep the Wahoo colours. Same layout as before.

## 1.6.0 — 2026-11-29

- **Same look as the Finances app (Sandclock).** Dark only: matte black,
  hairline grey cards, Inter type, white-filled pills for choices. Mint is a
  signal only: the main action, the active tab, today, and the border around
  tonight's session. Lifting is grey, rides a muted cyan and hockey a muted
  amber, just enough to read the week. Heart-rate zones keep the Wahoo colours.
  The layout (bottom tabs, sheets, floating Start) is unchanged.
- Today's lift list shows each ramp as "first → top × reps · sets".
- The workout steppers show the real weight and reps immediately (no "0" flash).

## 1.5.0 — 2026-11-29

- **Warm-up sets** for barbell lifts. The first barbell lift of the session gets
  the empty bar, then about 40%, 60% and 80% of your first work set; later
  barbell lifts get one primer set. They show on the workout screen to tick off
  as you go, and are never logged or counted toward progression.

## 1.4.0 — 2026-11-29

- **New look: a native-feeling Material You app.** Bottom tabs (Today · Plan ·
  History · Setup), a top app bar, bottom sheets for forms and snackbars for
  confirmations. It follows the phone's light or dark theme, with a fade between tabs.
- Each kind of day has its own colour everywhere: lifting is blue, rides teal,
  hockey orange. Today opens with a 7-day week strip, the check-in chips and
  tonight's session. The day's main action ("Start workout" / "Start ride") is
  the floating button.
- **Plan tab** (new): the week's agenda, games (add one from a sheet),
  heart-rate zones and the block's phase stepper.
- Heart-rate zones use the Wahoo app's colours. The ride timer fills the screen
  with the current target zone's colour and shows the next step's zone.
- History groups by day, and imported JEFIT cardio shows as rides (minutes)
  instead of 0×N sets.
- Setup saves each change on its own, like Android settings.
- Workout: bigger steppers, a haptic tick on each logged set, and "Finish
  early" asks first.

## 1.3.2 — 2026-11-28

- Wahoo redirect now defaults to `https://localhost/wahoo/callback` (Wahoo only
  accepts https), so the `wahoo_redirect_uri` option can stay blank. After
  approving on Wahoo, paste the address the browser lands on into setup; the
  setup page now says so.

## 1.3.1 — 2026-11-28

- Fix: add-on updates kept running old code (Docker reused its cached clone).
  The build now keys on the add-on version, so each update rebuilds from `main`.
- New add-on option `wahoo_redirect_uri` for when Wahoo requires an https
  redirect (then paste the code into setup).

## 1.3.0 — 2026-11-28

- **Calendar sync (Home Assistant).** Games are read from your calendar (titles
  starting with "Hockey" by default). Events on chosen "busy" calendars that
  overlap your training time block that evening. It syncs every 30 min and when
  Today opens, and reflows the week whenever something changes.
- **Session reminders** on your phone through the HA app: weekdays 20:00, weekends
  12:30. Buttons for Tired / Short on time / Can’t today; ignore it to go as
  planned. The notification updates to say what changed. No HA automation needed.
- **Ride timer** (`/ride`): big countdown through warm-up, intervals and cool-down,
  with beeps, vibration and a spoken cue at each change, then an effort tap at the
  end. Starting it freezes the ride so a mid-ride check-in can’t change it.
- **Wahoo sync.** Connect a personal Wahoo app once; each ride recorded in the
  Wahoo app is imported with its heart-rate stream (FIT file), matched to the
  planned ride and lined up with the ride timer. It's analysed for time in zone,
  drift and interval hits, and progresses automatically.
- **Adjust understands how you feel:** "kid was up all night" applies Tired to
  today's session (Claude maps the text; the engine sets the numbers).
- Setup: calendar, busy calendars, training windows, reminder phone and times,
  Wahoo connection. New add-on options: `wahoo_client_id`, `wahoo_client_secret`.

## 1.2.0 — 2026-11-28

- **Cardio is part of the plan.** Bike rides (default 2/week) go on their own days
  and progress with the mesocycle: Zone 2 rides grow +5 min when earned, intervals
  climb a 3×3 → 5×4 ladder, shift intervals in Intensification, and the deload
  shortens rides but keeps intensity.
- **Heart-rate zones** (Friel, % of LTHR) estimated from age until a 30-minute zone
  test, which you can swap in on any ride day.
- **New week planner.** Every session is placed by the rules: no lifting the day
  before a game, no back-to-back lifts, lower body far from games, intervals never
  next to a game, nothing on busy evenings. Lift days stay stable week to week.
- **Reflow instead of reset.** Adding or removing a game re-places the rest of the
  week around it. Completed sessions never move, and the block no longer restarts.
- **Check-in** on Today: As planned / Tired / Short on time / Can’t today / Sore legs,
  each with a deterministic adjustment.
- **Weeks advance on their own** once they're over (missed lifts extend the phase).
- Log a ride by hand (minutes, average/max HR, 2nd-half HR for drift, effort).
  Rides show in History.
- Setup: age, resting HR, rides per week, tested LTHR, Wahoo app package.

## 1.1.0 — 2026-11-28

- AI features now run on **Claude Sonnet 5.5** through one shared helper (low
  effort, room for thinking tokens, refusal fallback to Sonnet 5, and failures fall
  back to the deterministic picks as before). Token usage is logged per call.
- New `GET /health` endpoint: status, app version, database check.
- Startup schema migrations: the database upgrades itself on boot, with a backup
  taken first whenever there is something to change.
- Version is now tracked in `src/lib/version.ts`, kept in sync with the add-on
  config by a test.

## 1.0.0 — 2026-07

- First deployed release: mesocycle engine, scheduling around hockey, logging,
  history, exercise catalog, AI exercise selection and tweaks, nightly backups.
