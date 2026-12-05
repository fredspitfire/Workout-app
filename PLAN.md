# Training Coach — Master Plan

> The plan of record for this project. It lives in the repo so it travels with the code.
> Day-to-day operational notes (how to run, deploy gotchas, security) are in
> [HANDOFF.md](HANDOFF.md). Last full revision: 2026-11-27.

---

## 1. Why this exists

A personal, single-user training coach that **replaces JEFIT Adaptive** (drop the
subscription, own the logic) and adds what JEFIT can't do:

1. **Real-schedule awareness**: plan around a fixed weekly game, games and busy evenings
   from the Google Calendar (via HA), and how the owner feels on the day.
2. **Missed-workout phase extension**: a missed week stretches the phase instead of
   skipping ahead.
3. **Cardio managed by the same coach** (new, Phase 9): one plan for the whole week.

**Decision (2026-11-27): the JEFIT connector doesn't change this.** The connector is a
read/write pipe into a JEFIT account. It still needs the subscription, the progression
logic stays JEFIT's black box, and it adds neither differentiator. Claude "handling the
smarts" at runtime isn't a substitute for the engine either (see §2). The connector is
useful at most as a one-time data pull to validate the engine against real JEFIT
Adaptive output.

---

## 2. Non-negotiable principles

1. **The deterministic engine owns every number**: weights, reps, sets, rest,
   progression, deloads, and (Phase 9) cardio duration, intensity and intervals.
   They're pure functions with tests, and the same input always gives the same output.
2. **Claude only does fuzzy work**: which exercise or modality fills a slot,
   rotation and substitution, natural-language tweaks, explanations. It never computes
   a load, and every AI output is validated. If the AI is down, a deterministic
   fallback picks.
   *Why:* LLM output drifts between calls, can't be unit-tested, fumbles plate rounding,
   and needs a network round-trip mid-set.
3. **Single user, self-hosted.** It runs on the HA mini PC, the data stays local, and
   there's no third-party auth.
4. **Fail soft.** A failed AI call, action or backup shows a message; it never
   silently corrupts or half-saves.

### Engine rules (from Fred, keep them)

- Prescribe weight plus a target rep range. **Fred caps reps at the top of the range**,
  so the signal is "did you reach the top, and did reps hold?", not reps over target.
- **Ramp to a top set** on compounds (climb weight across sets while on target, hold
  on a miss). Accessories use straight sets.
- **Warm-up sets** (added 2026-11-29) before barbell compounds: the first one of the session
  gets the empty bar ×10, then ~40/60/80% of the first work set; later barbell lifts get one
  ~60% primer. They're engine-computed, plate-rounded, shown in the workout screen, and
  never logged or counted for progression (`engine/warmup.ts`).
- Double progression with an intra-session ease-down on a sub-range set.
- **Deload is the 4th phase of every mesocycle**, not a bolt-on. 3:1 by default, 4:1
  configurable.
- **Missed workouts extend the phase**; the phase sequence stays intact.
- Rest is engine-managed: longer for heavy, low-rep, compound and Intensification
  work, shorter for accessories and Deload.
- Scheduling is **recovery- and content-aware**: never lift the day before hockey or a
  game, no back-to-back lift days, legs farthest from hockey, upper body closer.
- Exercises rotate by phase and by cycle (the AI's job); anchor lifts stay.
- Barbell load step +5 lb.

### Target behavior: JEFIT Adaptive

- Fixed 4-week mesocycle: **On-Ramp → Accumulation → Intensification → Deload**.
  Reps descend across the block as weight steps up.
- **Weekly evaluation** (not per-session) with an earned-progression gate that has
  three outcomes: **advance** (strong momentum), **bridge week** (consolidate and hold)
  or **pull back / early deload** (high fatigue).
- Auto-regulation is by **RPE/RIR** trend. Because Fred caps reps, an effort signal is
  essential: it's the only way to tell an easy top-of-range set from a grinding one.
- Confirmed in Fred's data: squat 145×6 → 150×6 → 155×5 over three weeks.
- Caveat: Fred only turned on Adaptive around June 2026. Earlier JEFIT history is
  manual training, so treat it as a test bed and preference signal, not ground truth.

---

## 3. Architecture

| Piece | Choice |
|---|---|
| App | SvelteKit (Svelte 5 runes) + `@sveltejs/adapter-node`, TypeScript, Node 24 |
| DB | SQLite (`@libsql/client`) + Drizzle ORM, one file (`/share/coach/coach.db` on HA) |
| AI | `@anthropic-ai/sdk`. Now `claude-sonnet-4-6`; moving to **`claude-sonnet-5-5`** in 9a (set in `selectExercises.ts` + `tweakPlan.ts`) |
| Frontend | Installable PWA, dark, mobile-first, server-rendered |
| Deploy | HA add-on (`ha-addon/` + `repository.yaml`, slug `2e0deefa_coach`), port 3000 on the LAN, **no ingress** (it breaks the PWA scope) |
| Tests/CI | Vitest engine tests (29), `svelte-check`, GitHub Actions `ci.yml` |

```
src/lib/engine/        pure engine: types, goals, progression, ramp, rest, mesocycle
src/lib/import/        JEFIT CSV parser
src/lib/server/db/     schema, lazy DB connection, seed, imports, dedup, backup CLI
src/lib/server/plan/   generatePlan (+ advanceWeek), splitTemplates, schedule, applyTweak
src/lib/server/ai/     selectExercises, tweakPlan
src/routes/            / (Today), /setup, /workout, /history, +error
```

**Data model (current):** `profile`, `equipment`, `exercises`, `recurring_commitments`,
`dated_events`, `blocks`, `block_phases`, `planned_sessions`, `planned_exercises`,
`logged_sets` (with `effort_tag` easy/hard), `exercise_state` (working max and other
per-exercise state).

**Data flow:** /setup → `generatePlan` (block + phases + current week) → `generateWeek`
(schedule → split templates → AI exercise pick → engine prescriptions) → /workout logs
sets → finish (one transaction) → `advanceWeek` (advance the phase or extend it).

---

## 4. Status: done (Phases 1–8, deployed)

| Phase | Delivered |
|---|---|
| 1 | Validated engine + SvelteKit PWA skeleton |
| 2 | Data model + setup wizard |
| 3 | JEFIT import pipeline (13k+ sets) |
| 4 | Real plan generation, plan-structure choice (full body / upper-lower / PPL / auto) |
| 5 | In-session logging, engine rest timers, recovery/content-aware scheduling, one-exercise swipe UI, history page + in-exercise history |
| 6 | ~1000-exercise catalog (free-exercise-db, deduped, equipment-matched), AI exercise selection, natural-language tweaks |
| 7 | Week-to-week progression, **missed-workout phase extension**, **dated hockey games** |
| 8 | Nightly SQLite backups, graceful error handling, security audit + input validation, HA add-on deploy (**live**), CI + engine tests |
| Extras | Body stats (1.10). **Progress tab** (1.11): live PR badge while lifting, per-lift records and charts, sets per muscle vs plan, training calendar + weekly streak, month/year reviews. 1.12: plate calculator, supersets/circuits (remembered week to week), recovery map |

---

## 5. Roadmap

**Build order:**
1. 9a housekeeping (model upgrade, versioning).
2. 9.1 calendar sync + 9.2 check-in. These change every week's plan, so they go first.
3. 9.3–9.6 cardio, with manual logging.
4. 9.7 Wahoo sync.
5. 10 engine fidelity.

Phases 11 and 12 are optional, and the backlog is anytime.

### Phase 9a: Housekeeping (small, do first)

- [ ] **Revoke the old `ANTHROPIC_API_KEY`** in the Anthropic console, then confirm the
      new key works with one Adjust in the browser.
- [ ] Versioning convention: add a `/health` endpoint that returns the version, plus a
      `CHANGELOG.md`, and bump `ha-addon/config.yaml` (now `1.0.0`) on every push
      (patch for fixes, minor for features).
- [ ] **Move to `claude-sonnet-5-5`** (owner's choice; $2/$10 per MTok vs $3/$15 for
      4.6).
      - Put the model ID in one shared constant (it's duplicated in two files today).
      - Sonnet 5.5 runs adaptive thinking by default, and those tokens count toward
        `max_tokens`. Set `output_config: { effort: 'low' }` for these simple calls and
        raise `max_tokens` (1500/800 today would risk cut-offs).
      - Treat `stop_reason` `max_tokens`/`refusal` as failure, falling back to the
        existing deterministic pick.
      - Enable server-side refusal fallbacks (`fallbacks: 'default'`, beta
        `server-side-fallback-2026-07-01`).
      - No `temperature`/`tool_choice` is used today, so nothing else breaks.
      - Log `usage` per call for a week to confirm cost.
- [ ] Replace the boilerplate `README.md` with a short project intro that points here.

### Phase 9: Real-week awareness + cardio

**Goal:** the coach plans the real week (games from the calendar, busy evenings, how
the owner feels today), programs cardio alongside lifting in the same mesocycle, and
pulls ride data automatically. Every number is owned by the engine. The design comes
from verified research (§9). Where the evidence supports an approach but not an exact
number, the number is a **tunable default** in config.

**Owner inputs (2026-11-27):**
- Hockey is **one fixed weekly game (Sunday evening)**, plus other games (currently
  Thursdays), each entered in his Google Calendar.
- He trains **weekday evenings** and sometimes **weekend afternoons**.
- Cardio is a stationary bike with a Wahoo TICKR strap, on its own days. The goal is a
  mix: hockey conditioning, body composition and health.
- Lift days stay at **2/week**.
- Work and family load vary, so the plan has to flex on tired days.
- Age and resting HR live in the profile (/setup), not in this public file.

#### 9.1 Calendar sync (games + busy evenings)

- **How:** the add-on sets `homeassistant_api: true`. The app calls
  `GET http://supervisor/core/api/calendars/<entity>?start=…&end=…` with
  `Authorization: Bearer $SUPERVISOR_TOKEN`, so there's no token to manage. Local dev
  falls back to `HA_URL` + `HA_TOKEN` env vars.
- **Setup options:**
  - the **games calendar** entity, plus a match rule: title starts with "Hockey",
    case-insensitive, configurable;
  - the **busy calendars** (work, family, couple);
  - a minimum busy length of 30 min, and all-day events ignored. This skips the 5-min
    reminders and birthdays.
- **Fixed + calendar:** the weekly Sunday game stays a recurring commitment. A calendar
  game on the same date doesn't double-count (dedupe by date). Spectator events (e.g.
  NHL games on the family calendar) count as *busy*, never as games.
- **Busy evening:** an event overlapping the training window counts as busy. Windows
  are weekday **20:00–22:00** and weekend 13:00–18:00 (tunable). No session is planned on a
  busy evening; the scheduler moves it to another allowed day.
- **When it syncs:** on generate and advance, nightly, when Today opens, and from a
  **Sync** button.
- **Reflow:** a game or busy event added after the week was generated reflows the
  *remaining* days and says so on Today, e.g. "Game added Tue → lower moved to Wed".
- **Failure:** keep the last synced events and show "calendar synced N h ago" in amber.
  Manual game entry keeps working.
- **Data:** `dated_events` gains `source` (manual/calendar) and `external_uid` (the
  calendar uid, for dedupe). A new `busy_blocks` cache holds synced busy events.

#### 9.2 Pre-session notification + one-tap check-in (tired from work or kids)

**The notification** goes to the owner's phone through the HA Companion app. The
notify target is set in /setup.

- **When:** on a planned session day, at a set time per day type: **20:00 on weekdays**
  (he trains right after) and 12:30 on weekends (tunable in /setup). No notification on
  rest days or busy evenings, which already have no session.
- **What it says** (one line):
  - "Tonight: Lower lift, ~50 min", or
  - "Tonight: Zone 2 bike, 35 min, HR 130–143".
- **Three buttons** (the Android maximum):
  - **Tired**
  - **Short on time**: uses the default time cap, 30 min, tunable.
  - **Can't today**: sick, or something came up.
- **Doing nothing means go as planned.**
- **Tapping the notification** opens the app's Today screen.
- **Plumbing:**
  - The add-on sends the notification through the Supervisor API:
    `POST /core/api/services/notify/<target>` with `actions`, a `clickAction` set to
    the app URL, and a `tag` so later updates replace it.
  - The add-on listens on HA's websocket (`ws://supervisor/core/websocket`) for
    `mobile_app_notification_action` events, so there's **no HA automation to
    maintain**.
  - After a tap it **replaces the notification** with what changed, e.g. "Tired: no
    weight increase today, last accessory sets dropped, ~40 min".

**The same choices sit on Today** as an in-app check-in, plus one extra: **Sore legs**.

**Deterministic mapping** (tunable):

- **As planned** (default) → no change.
- **Tired:**
  - Lifting holds last week's top weight (no progression attempt) and drops the last
    set of each accessory.
  - Cardio turns intervals into Z2 and cuts Z2 by 25%.
  - It still counts as a completed session, so the phase isn't extended.
- **Short on time** → the engine builds the time-capped version, dropping accessories
  first and keeping anchors. For a ride, it shortens Z2 or the interval rounds.
- **Can't today** → the engine reflows the session to the next legal slot this week,
  and the notification says where it went. With no slot left it counts as missed, and
  the existing phase-extension logic applies. If he taps it for sickness on 2+ days, the
  next session defaults to Tired unless he changes it.
- **Sore legs** (in-app) → a lower lift or intervals swap toward upper or Z2 where the
  rules allow.

**Adjust box:**
- Free text like "kid was up all night, work is crazy this week" goes to Claude.
- Claude maps it to the same structured choices: check-in level, days to avoid, time
  cap.
- The choice is validated, then the engine applies it. Claude never edits numbers.

**Trend:** check-ins are logged. Two or more Tired / Can't-today days in a week feed the
Phase 10 gate (bridge week or early deload).

**Data:**
- a `checkins` table: date, level, time cap, sore legs, note, source
  (`notification`/`tap`/`ai`);
- `profile` gains the notify target, the notification times (weekday/weekend), and the
  default time cap.

#### 9.3 Default week + scheduling rules

| Day | Session | Why there |
|---|---|---|
| Mon | Off (optional 20–30 min Z1 flush) | Day after Sunday's evening game |
| Tue | **Lower lift** (evening) | ~48 h before Thursday's game, 2 days after Sunday's |
| Wed | **Bike Zone 2** | Easy aerobic work the day before a game is neutral |
| Thu | Hockey (calendar) | Hard day |
| Fri | **Upper lift** (evening) | Upper body can sit next to a game |
| Sat | **Bike Zone 2, long** (afternoon) | Easy; ~28 h before Sunday's game |
| Sun | Hockey (fixed, evening) | Hard day |

That's 2 games + 2 lifts + 2 Zone 2 rides, about 70–135 min/week on the bike, and no
cardio on lift days.

**No interval session in a standard week, on purpose.** Every candidate day breaks a
rule: Wed and Sat are the day before a game, and Mon is within 24 h of the lower lift.
That's acceptable. Two games a week already supply the high-intensity work, and the
Zone 2 base is what supports recovery between shifts (Peterson 2015). **Intervals
appear automatically in any week with a legal slot**, e.g. no Thursday game makes
Wednesday an interval day. That's at most 1/week, and intervals are the first thing
dropped.

**Rules** (constraints in `schedule.ts`, so calendar changes reflow the week):

1. Games are fixed hard days. Sessions only go in training windows, never on busy
   evenings.
2. No lifting the day before a game, and no back-to-back lift days.
3. **Lower lift**: ≥48 h before the next game where possible (coaching practice,
   tunable), legs farthest from games, upper nearer.
4. Cardio never shares a day with lifting (Robineau 2016: 24 h between sessions was
   best for aerobic gains; Schumann 2022: no interference at ≥3 h).
5. **Intervals / LTHR test**: never the day before a game, never within 24 h before a
   lower lift, at most 1/week.
6. **Zone 2 / flush**: any non-lift day, including the day before a game.
7. **Hard-day cap 3/week** (games + intervals, tunable). Extra games cut cardio first,
   then lifting. No two hard-cardio days in a row.

#### 9.4 Heart-rate zones

The app uses one model throughout: **Friel's cycling zones, as % of LTHR**.

- Z1 <81%
- **Z2 81–89%**
- Z3 90–93%
- Z4 94–99%
- Z5a 100–102%
- Z5b 103–106%
- Z5c >106%

How the zones get set:

- **Before a field test:**
  - HRmax estimate = Tanaka (208 − 0.7 × age) − 4 bpm. Cycling HRmax runs about
    2–6 bpm below running HRmax.
  - Provisional LTHR = 0.90 × HRmax estimate (tunable).
  - The UI flags these zones as *estimated*. Formula error is about ±10–12 bpm, so the
    talk test is the Zone 2 cross-check.
  - Worked example for a 36-year-old: HRmax ≈ 179, LTHR ≈ 161, Z2 ≈ 130–143 bpm.
- **Field test:** a 30-min solo all-out, evenly paced effort; LTHR = average HR of the
  last 20 min. It's scheduled at the first legal interval slot after about 3 weeks of
  riding (or triggered manually), then about every 8 weeks.
- **HRmax observed:** if a sustained reading (≥5 s, plausibility-checked) exceeds the
  stored HRmax, offer to update it. Never rewrite zones silently.

#### 9.5 Sessions & progression

All steps are tunable defaults. The engine changes **one variable at a time, at most
one step per week**, only when earned.

- **Zone 2 (Wed, Sat):**
  - Starts at 30 min Wed / 40 min Sat.
  - **+5 min per loading week**, capped at 60 min Wed / 75 min Sat.
  - Earned when completed in zone at RPE ≤4 with HR drift <5% (a practitioner
    heuristic, tunable), on 2 consecutive sessions. Otherwise it holds.
- **4×4 intervals (when a slot exists):**
  - Work at ≥100% LTHR (Z5a+, RPE 8–9), judged over the last 2 min of each rep.
    Recovery is easy spinning in Z1.
  - Ladder: **3×3 → 3×4 → 4×4 → 5×4**, then recovery 3 → 2 min.
  - Helgerud 2007 found 4×4 the strongest format for VO2max.
- **Shift intervals (Intensification variant, synthesis):**
  - 8–12 × 40 s hard / 60–80 s easy, approximating rec-hockey shifts.
  - Ladder: add reps, then cut rest.

| Phase | Wed Z2 | Sat Z2 | Interval slot (if any) |
|---|---|---|---|
| On-Ramp | baseline | baseline | 3×3 |
| Accumulation | +5 min | +5 min | volume step |
| Intensification | held | held | intensity step or shift intervals |
| Deload | ~50–60% of duration | ~50–60% of duration | 2×4 at full intensity |

Deload cuts volume but keeps intensity: fitness holds when volume drops 33–66% *only if
intensity is kept* (Bosquet 2007, Hickson/Neufer). In a normal week the games carry the
intensity. After a deload, resume at the level reached.

#### 9.6 Tracking & signals

These feed progression now and the Phase 10 fatigue gate.

- **Per ride:** duration, average/max HR, time in each zone, RPE.
- **Zone 2:** HR drift, comparing the 2nd half with the 1st half.
- **Intervals:** 1-min HR recovery after the last rep (a weak marker, so trend only).
- **Check ride (fitness marker):** in every On-Ramp week, the first 6 min of Wednesday's
  Zone 2 at a fixed gear and cadence (~90 rpm), recording the end HR. Falling HR means
  improving fitness. Adapted from Lamberts 2011.
- **Optional resting HR:** a fatigue flag at ≥5 bpm over the 7-day baseline.
- **Check-ins (9.2)** are logged alongside.

#### 9.7 Ride data capture

- **Manual log (first):** duration, average/max HR read off the Wahoo app, RPE, and the
  2nd-half average HR for drift.
- **Wahoo sync (primary, automatic). No HTTPS and no native app needed:**
  - **How:** the ride is recorded in the **Wahoo app**, which already shows live HR. The
    server calls Wahoo's Cloud API itself (outbound only), so nothing has to reach the
    home server from outside.
  - **One-time setup (the owner does the sign-ups):**
    - Register a personal **sandbox** app at developers.wahooligan.com, with scopes
      `user_read workouts_read offline_data`.
    - Authorize once in the browser. Redirect-URI rules aren't documented, so try an
      http LAN callback first and fall back to copying the code from the address bar.
  - **Polling:** `GET /v1/workouts` every 30 min in training windows, plus the Sync
    button. The sandbox limits (100/h, 250/day) are plenty. Webhooks are skipped
    (they need a public URL).
  - **Per new workout:**
    - fetch `workout_summary`;
    - download the FIT file (downloads don't count against rate limits);
    - parse the per-second HR (verify on the first ride that the FIT file carries HR
      records);
    - match it to the planned session by time;
    - compute duration, average/max, time in zone, drift and HRR;
    - save it with `source = wahoo`.
  - **Tokens:** access tokens last 2 h, and refreshing rotates both tokens. Persist the
    new refresh token atomically *before* using it. Store tokens in the add-on's private
    `/data`, not `/share` (Samba-exposed) or the DB.
  - **Limits:** Wahoo only shares rides recorded in Wahoo apps, not third-party apps.
- **Rejected:**
  - **Strava:** its Nov 2024 terms bar using API data in AI models, and this app sends
    training data to Claude.
  - **Health Connect:** native-only.
- **What a ride looks like for the owner:**
  1. The notification arrives (9.2). Ignore it to go as planned.
  2. Put on the TICKR strap and open Today, which shows the ride card: duration,
     HR band, and the intervals if any.
  3. Tap **"Start ride in Wahoo"**. That opens the Wahoo app through an Android
     `intent:` link (its package name gets confirmed on the Pixel), and he taps Start
     there.
     - The app **can open Wahoo but can't start its recording**: Wahoo offers no way
       for another app to do that.
  4. **Zone 2:** keep HR in the band shown. The Wahoo app shows live HR. Set its HR
     zones once to the app's numbers, so the zone colors match; the app shows what to
     enter and flags when the zones change.
  5. **Intervals / LTHR test:** go back to the app's **ride timer**:
     - big countdown phases (warm-up → work → recover → … → cool-down), with the target
       for each;
     - beeps, vibration and a spoken cue ("Work: 4 minutes") at every change, so he
       doesn't watch the screen;
     - the screen stays awake (Screen Wake Lock needs HTTPS, so on http use a
       looping-video keep-awake fallback, or a longer screen timeout);
     - Wahoo keeps recording in the background;
     - the timer logs each phase's start time, so the engine can line the HR stream up
       with the reps later.
  6. Stop and save in Wahoo, then **tap the RPE (1–10)** on the app's end screen. That's
     the one number Wahoo doesn't know.
  7. Within about 30 min (or on **Sync**) the ride appears in history with zones and
     drift, and progression updates.
- **One-time setup (the owner):**
  - age in /setup (resting HR optional);
  - the Wahoo developer sign-up and one authorization (above);
  - entering the HR zones in the Wahoo app.
- **Live HR inside this app → backlog.** It needs HTTPS (Web Bluetooth) or a native
  app, and the Wahoo app already shows live HR. During a ride this app shows the plan
  and the interval timer, which needs no HR.

#### 9.8 Engine & data model

- **`src/lib/engine/cardio.ts`** (pure, tested):
  - `estimateHrMax`, `zonesFromLthr`
  - `prescribeCardio(kind, phase, state, cfg)`
  - `progressCardio(state, logged, cfg)`
  - `applyCheckin(session, checkin, cfg)` (shared with lifting)
  - `hrDrift(stream)`, `hrr1(stream)`, `timeInZones(stream, zones)`
- **Tables:**
  - `planned_cardio`: date, kind (`z2`/`intervals`/`shift`/`flush`/`lthr_test`/`check`),
    target minutes, target zone, interval spec.
  - `logged_cardio`: duration, average/max HR, drift, HRR1, time in zone, RPE, notes,
    `source` (`manual`/`wahoo`), `external_id`.
  - `cardio_hr_samples`: session, t, bpm.
  - `cardio_state`: ladder position per kind.
  - `checkins` (see 9.2).
  - `profile` gains `age`, `resting_hr`, `hrmax_observed`, `lthr`, `lthr_tested_at`,
    training windows, and calendar settings.
- **Config:** every threshold above lives in one `CARDIO_DEFAULTS`, overridable.
- **AI role:** explain the session, and map free-text tweaks and check-ins to
  structured choices. It never sets minutes, zones, reps or weights.

**Done when:**
- calendar games and busy evenings drive the generated week and reflow it;
- the check-in changes today's session deterministically;
- cardio obeys every rule, with zones from the estimate and later the LTHR test;
- progression and deload are deterministic across a full block (tests cover every
  ladder step and rule);
- a ride recorded in the Wahoo app shows up in history with zones and drift, untouched
  by hand.

### Phase 10: Engine fidelity (close the gap with JEFIT Adaptive)

- [ ] **Effort signal upgrade**: log RIR (or RPE) on the top set instead of the
      `easy`/`hard` tag. This is the input JEFIT uses when reps are capped.
- [ ] **Earned-progression gate** in `advanceWeek`: weigh load progression, volume
      completion and effort trend, then choose **advance / bridge week / early
      deload**. Today it's only "target met → advance, else extend".
- [ ] **Validation harness**: compare engine output against Fred's post-June-2026
      JEFIT Adaptive weeks (optionally pulled through the JEFIT connector as a one-time
      export), and record the mismatches.
- [ ] Feed the gate the **cardio signals** from Phase 9: HR drift trend, HRR1 trend,
      check-ride HR and the resting-HR flag. Fatigue lowers cardio first, then lifting.
- [ ] **Weekly volume check**: count sets per muscle per week. With 2 lift days each
      muscle is trained about once a week. Frequency doesn't matter once volume is
      matched, so the sessions have to carry enough sets. Flag anything below the
      target, set at about 12–20 sets/muscle/week for trained men (Baz-Valle 2022;
      tunable).
- [ ] Hockey in-season fatigue: a game-heavy week lowers lifting volume automatically.
- [ ] Backfill muscle and equipment for JEFIT-imported exercises (currently `unknown`),
      so accessories link to history and rotate correctly.

### Phase 11 (optional): HTTPS + remote phone access

This is **no longer a prerequisite**: Wahoo sync (9.7) gets ride data without HTTPS.
It's only needed to use the app away from home, or for live HR inside this app
(backlog). Tailscale isn't installed today.

- [ ] HTTPS at a stable root URL. **Tailscale** is recommended: it's private, it issues
      a real `*.ts.net` certificate, and it works at home and away. Cloudflare Tunnel +
      Access is the alternative (a public URL + login). Ingress stays off.
- [ ] Update the add-on's `origin` option to the new HTTPS URL, or form POSTs will 403.
- [ ] Install the PWA from the HTTPS URL on the Pixel so it works away from home.
- [ ] Optional offline logging (service-worker queue). It's nice to have; he has signal
      at home.

### Phase 12 (conditional): Native Android shell

This is **not needed for the plan as designed**. Ride data comes from Wahoo (9.7),
and the Wahoo app shows live HR during the ride.

A native app would only earn its keep for **live HR inside this app without HTTPS**:
- a Capacitor APK pointing at the LAN server, with a native BLE plugin;
- no Kotlin rewrite;
- costs: an Android build toolchain, sideloading, and updates.

**Decision (2026-11-27):** stay on the PWA. Revisit only if a live zone/timer screen
inside this app becomes a must-have.

### Backlog / ideas

- Weekly summary as an HA notification (the Progress tab's month/year review has the numbers).
- An HA sensor exposing "today's session" for dashboards and automations.
- Off-box backup copy (HA backup add-on or a synced folder). Today backups share a
  disk with the DB.
- Plan more than one week ahead (today only the current week's planned sessions exist).
- **Push the planned ride into Wahoo**, so the Wahoo app guides the intervals itself.
  The Cloud API has plan scopes, but the Plans entitlement needs Wahoo's approval
  (partnerships), and it's unclear whether the phone app plays a structured plan with
  only an HR strap. Ask Wahoo before building it.
- Cheaper model (Haiku 5.5) for exercise selection if cost ever matters (usage is tiny).
- **Live HR inside this app**: a live zone display during rides, via Web Bluetooth
  (needs Phase 11 HTTPS + Screen Wake Lock) or Phase 12. Research notes are in §9.

---

## 6. Deploy & release workflow

1. Develop locally: `npm run dev -- --host`. Run `npm test` and `npm run check`.
2. Bump the version (config.yaml + `/health` + CHANGELOG once 9a lands), commit, push to
   `main`. CI runs.
3. On HA, rebuild the add-on, since its Dockerfile clones and builds `main` from the
   public repo, then restart it. Check that `http://homeassistant.local:3000` loads and
   one Adjust works.
4. Before risky schema changes, run `npm run db:backup` (or check that last night's
   snapshot is in `/share/coach/backups`). Schema changes go through `npm run db:push`.

---

## 7. Risks & watch-outs

- **DB connection must stay lazy** (`db/index.ts` Proxy). A top-level `createClient`
  breaks `vite build` in the add-on.
- **`origin` must match the URL opened**, or form POSTs return 403.
- **Ingress breaks the PWA scope.** Use direct port access or a reverse proxy.
- **API key hygiene**: never in a project file (files get surfaced to the assistant).
  It lives in the add-on config or an OS env var.
- **Judge model cost in dollars, not tokens.** The revert from `claude-sonnet-5`
  counted ~30% more tokens. At $2/$10 vs $3/$15 that was actually about 13% *cheaper*.
  Sonnet 5.5 has the same tokenizer and price as Sonnet 5.
- **Engine drift from JEFIT**: until the Phase 10 harness exists, progression tuning is
  checked against Fred's feel, not data.

---

## 8. Decision log

| Date | Decision |
|---|---|
| 2026 (start) | Build our own coach. Deterministic engine for numbers, Claude for fuzzy work only. |
| 2026 | Deploy as an HA add-on on the mini PC; no ingress (PWA scope). |
| 2026 | Model reverted from `claude-sonnet-5` to `claude-sonnet-4-6` (token cost). |
| 2026-11-27 | JEFIT connector doesn't replace the app. Use it at most as a validation data source. |
| 2026-11-27 | Add cardio to scope (Phase 9), engine-owned like lifting. |
| 2026-11-27 | Stay on the PWA. Native (Capacitor) only if live sensor cardio is needed. |
| 2026-11-27 | The plan lives in the repo (`PLAN.md`), not in `~/.claude/plans/` (scratch). |
| 2026-11-27 | Cardio design from verified research (§9): bike Z2 Mon + quality session Sat, cardio never on lift days, intervals dropped first when games stack up, Friel LTHR zones, every threshold tunable. |
| 2026-11-27 | Keep 2 lift days/week; the evidence doesn't favor a 3rd once volume is matched. |
| 2026-11-27 | Hockey: a fixed weekly Sunday game, plus every other game read from the Google Calendar through HA. Busy evenings from the calendars block sessions. |
| 2026-11-27 | Default week: Tue lower, Fri upper, Wed + Sat Zone 2. Intervals only when a legal slot exists, since the games supply the intensity. |
| 2026-11-27 | Life-load tuning: a Good/Tired/Wrecked check-in plus a free-text Adjust, mapped to deterministic changes. |
| 2026-11-27 | Ride data from the **Wahoo Cloud API** (rides recorded in the Wahoo app). No HTTPS and no native app needed. Live HR in-app goes to the backlog. Strava rejected (its terms bar AI use). |
| 2026-11-27 | AI model → `claude-sonnet-5-5`. |
| 2026-11-30 | Supersets are the owner's choice, made on the workout screen, remembered by exercise (meta `superset_groups`) and re-applied when a week is generated. They only change the order and rest, never loads. Recovery map is a display-only linear-decay estimate (72 h big muscles, 48 h small, ~10 hard sets = fully fatigued; games and rides add load). |
| 2026-11-30 | Unplanned Wahoo rides count toward progression when they stand in for a ride of the current plan week: same-day planned ride first, else the nearest open Zone 2 ride that week (judged against its frozen prescription, moved to the ridden day, check ride off), else a new weekday-length Zone 2 session if the week has fewer rides than `ridesPerWeek`. Hard rides are never swapped; past weeks are closed. A recording that overlaps a logged ride is never matched (the merge handles it). |
| 2026-11-30 | One ride can arrive as two Wahoo workouts (the TICKR's offline copy and the app's). Wahoo rides overlapping for at least half the shorter one are merged: the plan match is kept, length comes from the longer recording, HR from the stream with more readings. Each ride stores the cardio state from before its progression (`state_before`), so a merge can redo progression when nothing has progressed since. Dropped ids go in meta `wahoo_merged`. |
| 2026-12-01 | Flat sets replace the per-set ramp for main lifts (owner, after the first workout). All working sets at one weight, up to 3 (2 on deload). Judged per workout: every set at the top of the range at the prescribed weight → `progress`; a set below the range → `stall`; else `hold`. Stored per exercise (`exercise_state.last_weight/last_verdict`, with the block). The next week's weight is the phase schedule (working max × phase intensity) gated by that result: progress → at least +1 increment, hold/stall → no higher than last time, two stalls → ≤90% of last time. Only within the same block, never on deload. Unfinished ramp rows from older plans are flattened at boot. |
| 2026-12-01 | Home equipment: the owner's JEFIT lifts are tagged with equipment and plan slot at boot (`HOME_LIFTS` in plan/library.ts). A can't-do list (`profile.blocked_exercises`) filters the planning pool; blocked exercises in unfinished sessions are swapped for the best alternative. Planning pool per slot: up to 4 of the owner's lifts plus the best other options (curated slot, then role), 10 max; the AI picks by fit to slot/goal/phase, with history only a tiebreak (owner: don't push usual lifts over a better fit). Swap picks (meta `preferred_exercises`) come first and are the no-AI fallback. Exercise pictures come from free-exercise-db (public domain) by exact or hand-mapped name only, never fuzzy. |
| 2026-12-01 | Loads come from a per-lift strength estimate (Epley e1RM, `exercise_state.estimate/estimate_at`), not the all-time working max. Prescription = estimate × 1/(1+(repMax+RIR)/30) with RIR 3/2/1 for On-Ramp/Accumulation/Intensification, deload 65%; then the flat-set gate. Estimate update after a workout: a set below the range sets it to that set's e1RM; sets at the top count as done with the planned RIR (the owner caps at the top, so capped sets never lower it); otherwise it only rises. Seeded from the latest training period of history (sessions within 6 weeks of the last). Time off decays it: <3 wk 100%, <6 wk 97%, <12 wk 94%, <6 mo 90%, <12 mo 85%, else 80% (Mujika & Padilla 2000, Bosquet 2013, McMaster 2013; bands are judgment). No lifting for >28 days → the next week starts a fresh block at On-Ramp. |
| 2026-12-01 | Auto split decides the week: lift days = the most (≤ profile.sessionsPerWeek, the "most lift days") that all place via planWeek, capped at 2 when the week has 3+ games, min 1; split by count (1–3 full body A/B, 4 upper/lower, 5 PPL+UL, 6 PPL×2). The current phase's target = banked + that week's lift days (deload: half), so a short week doesn't extend the phase. |
| 2026-12-03 | Research review (four Sonnet researchers; abstracts spot-checked via Europe PMC). Changed: deload loads at RIR 4 (was 65% e1RM) with 2 sets for accessories too (Bell 2023 Delphi, Coleman 2024); detraining 6–12 mo 88% and >1 yr 85% (were 85/80; Bosquet 2013: trained lifters lose less); a single workout lowers the estimate ≤5% (judgment; Halperin 2022 RIR error ~1 rep); accessory rest base 105 s (~90 s at 12 reps; Schoenfeld 2016); LTHR retest 42 days (Friel 4–6 wk). Kept: Epley + RIR 3/2/1, rep ranges, flat-set double progression and 2-stall back-off, 3 sets, split-by-day-count (Grgic 2018), hockey spacing (Rønnestad 2011, ~48 h fatigue), Tanaka HRmax, Friel zones, 4×4 ladder (Helgerud 2007), polarized ride mix. |
| 2026-12-04 | After a workout: sets shown as JEFIT-style lines (tap a logged set to fix or delete it; PRs and the in-session ease-down are re-scored). Bodyweight lifts with no load increment (pull-ups, knee raises) are reps only: weight 0, target = lowest set last time + 1 (cap 15 compound / 20 accessory; deload repeats last time), refreshed at boot and after each workout so a later session in the week builds on an earlier one. Keep-awake fallback video now covers the viewport (transparent, behind content): Chrome ignores tiny muted videos for its screen lock. Rejected: an audible silent track (would take audio focus and pause music). |
| 2026-12-04 | Android app as a thin Capacitor 9 shell (android-shell/) loading the coach from server.url, not a native rewrite: the engine/DB/AI stay on the add-on and coach updates need no reinstall. Native bits: a local Screen plugin (FLAG_KEEP_SCREEN_ON) and scheduled local notifications for rest-over (USE_EXACT_ALARM so they fire on time). Debug-signed (no keystore password to manage); APK served by the coach at /android.apk from the share. Rejected: Trusted Web Activity (needs HTTPS), community keep-awake plugin (a 10-line local plugin avoids version lag). |
| 2026-12-04 | SvelteKit 2 → 3 (kit 3.5, adapter-node 6) to clear the kit advisories (high: remote-functions form DoS, not used here). Ran `sv migrate sveltekit-3` (all tasks), then by hand: service worker → src/service-worker/ with $app/manifest; `handleError` rewritten for the `kind`-tagged errors (4xx = warning); Wahoo connect redirect allowlisted (`external: [api.wahooligan.com]`); json() → Response.json(); noscroll links → data-sveltekit-reset="false"; vitest stubs `$app/env/private` (values read at load; the Wahoo test re-imports). Kept the add-on's ORIGIN env (adapter-node 6.0.2+ still honours it when paths.origin is unset) so no config change. drizzle-kit's dev-only esbuild advisory left as is. |
| 2026-11-30 | Progress stats (PRs, estimated 1RM, sets per muscle, streaks, reviews) are display only and computed at read time; the engine never reads them. Muscle groups for JEFIT imports with no stored muscle are read from the exercise name, not written back to the DB. Spelling variants of a lift are merged by a name key. |
| 2026-11-27 | Repo stays **public** (the add-on builds from it). Personal details (age, calendars, family, schedule specifics) stay out of the repo, in /setup and the DB. |

---

## 9. Research basis (verified 2026-11-27)

Three research passes were checked against sources. Strength key: **S** = strong
(meta-analysis or guideline), **M** = moderate, **P** = practitioner convention or our
synthesis, encoded as a tunable default.

| Claim used in the design | Strength | Source |
|---|---|---|
| Separate-session cardio doesn't blunt max strength (SMD −0.06) or hypertrophy (−0.01). Only explosive strength suffers (−0.28), and only same-session (≤20 min apart); ≥3 h apart showed none. Modality didn't moderate it. | S | Schumann 2022, Sports Med, https://pmc.ncbi.nlm.nih.gov/articles/PMC8891239/ |
| The trained-lifter lower-body penalty appears with same-session training, not >2 h apart | M | Petré 2021, Sports Med, https://pmc.ncbi.nlm.nih.gov/articles/PMC8053170 |
| 24 h between strength and aerobic sessions was best for aerobic gains; 0 h was worst for strength | M | Robineau 2016, https://pubmed.ncbi.nlm.nih.gov/25546450/ |
| If same day, lift first (lower-body strength); evidence mixed | M | Murlasits 2018, https://pubmed.ncbi.nlm.nih.gov/28783467/ ; Eddens 2018, https://pubmed.ncbi.nlm.nih.gov/28917030/ |
| Frequency doesn't matter once volume is matched, so no need for a 3rd lift day | M | Schoenfeld 2016, https://pubmed.ncbi.nlm.nih.gov/27102172/ and later work |
| About 12–20 sets/muscle/week for trained men | M | Baz-Valle 2022, https://pmc.ncbi.nlm.nih.gov/articles/PMC8884877 |
| Strength and size can be maintained on very low doses; older adults need more | M | Spiering 2021, https://pubmed.ncbi.nlm.nih.gov/33629972 ; Bickel 2011, https://pubmed.ncbi.nlm.nih.gov/21131862/ |
| 150–300 min moderate or 75–150 min vigorous per week, plus strength ≥2 days | S | WHO 2020, https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/ |
| Hockey shifts are 30–80 s with 4–5 min recovery; on-ice HR about 85% HRmax, peaks >90% | M | Montgomery 1988, https://pubmed.ncbi.nlm.nih.gov/3281210/ |
| Rec/old-timer hockey work:rest may be closer to 1:1 | P | snippet of PMC4551551 (unopened) |
| Aerobic capacity is associated with repeated-shift performance | M | Peterson 2015, JSCR (college players) |
| 4×4 raised VO2max +7.2% (vs 15/15 +5.5%), both beating steady state. Treadmill study. | M | Helgerud 2007, https://pubmed.ncbi.nlm.nih.gov/17414804/ |
| HIIT/SIT improve aerobic capacity efficiently | M | Gist 2014, https://pubmed.ncbi.nlm.nih.gov/24129784/ ; Weston 2014 (clinical), https://pubmed.ncbi.nlm.nih.gov/24144531/ |
| Repeated-sprint training improves RSA in team sports (bike→skate transfer unproven) | M | Taylor 2015, https://link.springer.com/doi/10.1007/s40279-015-0324-9 |
| Best taper: cut volume 41–60% and keep intensity and frequency | S | Bosquet 2007, https://pubmed.ncbi.nlm.nih.gov/17762369/ |
| Fitness is lost when *intensity* is cut, kept when only volume or frequency is cut | M | Hickson 1985, https://pubmed.ncbi.nlm.nih.gov/3156841/ ; Neufer 1989, https://pubmed.ncbi.nlm.nih.gov/2692122/ |
| A submaximal cycling test is reliable (ICC 0.85–1.00), but HRR is the weak marker (r ≈ 0.6) | M | Lamberts 2011, https://www.ncbi.nlm.nih.gov/pubmed/19622525 |
| Resting HR/HRV and submaximal exercise HR are the most useful monitoring tools | M | Buchheit 2014, https://pubmed.ncbi.nlm.nih.gov/24578692/ |
| Tanaka HRmax = 208 − 0.7 × age; any formula errs by about ±10–12 bpm | S | Tanaka 2001, https://pubmed.ncbi.nlm.nih.gov/11153730/ |
| Cycling HRmax is about 2–6 bpm below running | M | PMC10146295, PMC8834943 |
| Friel LTHR zones and the 30-min test | P | https://www.trainingpeaks.com/learn/articles/joe-friel-s-quick-guide-to-setting-zones |
| HR drift <5% = aerobically sustainable | P | TrainingPeaks (no peer-reviewed validation found) |
| "No heavy legs 48 h before a game" | P | coaching practice (NSCA Coach, paywalled); no research found |
| Games + 1 interval session + Zone 2 for in-season rec players | P | synthesis; no hockey-specific study found |
| Web Bluetooth needs a secure context and a user gesture, and is supported in Chrome Android | S | https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API ; https://developer.chrome.com/docs/capabilities/bluetooth |
| `getDevices()` (silent reconnect) is disabled by default on Chrome Android | M | https://caniuse.com/mdn-api_bluetooth_getdevices |
| Screen Wake Lock is Baseline, HTTPS-only, and released when the page is hidden | S | https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API |
| Current TICKR supports up to 3 BLE connections | M | Wahoo support 204281384 (via search snippet) |
| Strava's Nov 2024 terms bar using API data in AI models | M | https://dcrainmaker.com/2024/11/stravas-changes-to-kill-off-apps.html (check against strava.com/legal/api) |
| Wahoo Cloud API: personal sandbox apps (25/5 min, 100/h, 250/day); OAuth with 2 h access tokens that rotate on refresh; `GET /v1/workouts` + `workout_summary` (avg HR, duration, FIT file URL; FIT downloads don't count against limits); webhooks optional; rides from third-party apps not shared | S | https://cloud-api.wahooligan.com/ (read 2026-11-27) |

**Not verified, test on the hardware:**
- what happens to the GATT connection on screen lock;
- whether the TICKR sends RR intervals over Bluetooth;
- whether Web Bluetooth works in the installed PWA (it should, the same as Chrome);
- Wahoo: the redirect-URI rules for a personal app, and whether the FIT file carries
  per-second HR. Check both on the first ride.

**Age matters:** if Fred is 40+, recovery between hard sessions lengthens and the
maintenance dose rises. Revisit the hard-day cap and the lower-lift buffer once his
age is in the profile.
