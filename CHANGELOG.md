# Changelog

All notable changes to Training Coach. Versions match `ha-addon/config.yaml` and
`GET /health`. Semantic versioning: patch = fixes, minor = features.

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
