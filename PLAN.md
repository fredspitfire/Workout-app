# Training Coach — Master Plan

> The plan of record for this project. It lives in the repo so it travels with the code.
> Day-to-day operational notes (how to run, deploy gotchas, security) are in
> [HANDOFF.md](HANDOFF.md). Last full revision: 2026-11-27.

---

## 1. Why this exists

A personal, single-user training coach that **replaces JEFIT Adaptive** (drop the
subscription, own the logic) and adds what JEFIT can't do:

1. **Real-schedule awareness**: plan around recurring hockey (Tue/Thu) and dated games.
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
| AI | `@anthropic-ai/sdk`, `claude-sonnet-4-6` (set in `selectExercises.ts` + `tweakPlan.ts`) |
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

---

## 5. Roadmap

### Phase 9a: Housekeeping (small, do first)

- [ ] **Revoke the old `ANTHROPIC_API_KEY`** in the Anthropic console, then confirm the
      new key works with one Adjust in the browser.
- [ ] Versioning convention: add a `/health` endpoint that returns the version, plus a
      `CHANGELOG.md`, and bump `ha-addon/config.yaml` (now `1.0.0`) on every push
      (patch for fixes, minor for features).
- [ ] Centralize the model ID in one constant (it's duplicated in two files today).
- [ ] Replace the boilerplate `README.md` with a short project intro that points here.

### Phase 9: Cardio

**Goal:** the coach programs and tracks cardio alongside lifting, in the same
mesocycle, scheduled around hockey, with numbers owned by the engine.

**Design:**

- **Session kinds**
  - *Zone 2 steady*: aerobic base on the bike, rower, treadmill or outdoors.
  - *Hockey intervals*: repeated-sprint work that mimics shifts (for example 30–45 s
    on, about 1:3 rest).
  - *Recovery flush*: short and easy, allowed the day after hockey.
- **Intensity**: HR zones computed by the engine from max HR, or from heart-rate
  reserve when resting HR is known, with an RPE target as the fallback when no HR
  monitor is used.
- **Engine (`src/lib/engine/cardio.ts`, pure + tested)**
  - `hrZones(maxHr, restHr?)`
  - `prescribeCardio(kind, phase, state, goal)`
  - `progressCardio(state, logged)`
  - Progression follows the lifting phase:
    - **On-Ramp**: baseline volume.
    - **Accumulation**: Zone 2 minutes climb and intervals add rounds.
    - **Intensification**: intervals get harder or rest shrinks, while Zone 2 holds.
    - **Deload**: about half the volume.
  - Progress only when the session was completed in the target zone at or below the
    expected RPE; otherwise hold (the same gate idea as lifting).
- **Scheduling (extend `schedule.ts`)**
  - Hockey counts as a hard conditioning session.
  - Hard intervals never go the day before hockey or a game, and never on the same day
    as a leg day.
  - Zone 2 and flushes can go almost anywhere.
  - The weekly hard-session cap includes hockey, so he arrives at games fresh.
- **AI role**: choose the modality for a slot (equipment, weather, preference), swap on
  request, explain. It never sets durations, zones or rounds.
- **Data model (new tables, not overloading `logged_sets`)**
  - `planned_cardio`: date/session, kind, modality, target minutes, target zone or RPE,
    and an interval spec (work s, rest s, rounds).
  - `logged_cardio`: date, modality, duration, average/max HR, distance (optional),
    RPE, notes, and `source` (manual for now, Health Connect later).
  - `cardio_state`: per-kind progression state.
  - `profile` gains max HR, resting HR, cardio days/week, cardio goal and cardio
    equipment.
- **UI**
  - Cardio sessions appear on Today.
  - A cardio logging screen (a timer for intervals, and a quick log for steady work).
  - Cardio shows in history.
  - Setup gets the new cardio fields.

**Decide before building:**

1. Cardio equipment at home (bike? rower? treadmill?) and whether he runs outdoors.
2. The goal: general base, hockey conditioning, body composition, or a mix.
3. Does he train with an HR monitor or watch? This decides zones vs RPE, and it's the
   input for Phase 11.
4. Sessions per week, and whether cardio can attach to lift days as a finisher or must
   be a separate session.

**Done when:** cardio appears in the generated week, respects the hockey rules, can be
logged, progresses deterministically across a block (with tests), and deloads with the
block.

### Phase 10: Engine fidelity (close the gap with JEFIT Adaptive)

- [ ] **Effort signal upgrade**: log RIR (or RPE) on the top set instead of the
      `easy`/`hard` tag. This is the input JEFIT uses when reps are capped.
- [ ] **Earned-progression gate** in `advanceWeek`: weigh load progression, volume
      completion and effort trend, then choose **advance / bridge week / early
      deload**. Today it's only "target met → advance, else extend".
- [ ] **Validation harness**: compare engine output against Fred's post-June-2026
      JEFIT Adaptive weeks (optionally pulled through the JEFIT connector as a one-time
      export), and record the mismatches.
- [ ] Hockey in-season fatigue: a game-heavy week lowers lifting volume automatically.
- [ ] Backfill muscle and equipment for JEFIT-imported exercises (currently `unknown`),
      so accessories link to history and rotate correctly.

### Phase 11: Phone access, remote (deferred by Fred)

- [ ] HTTPS at a stable root URL: **Tailscale** (private, simplest, recommended) or
      Cloudflare Tunnel + Access (public URL + login). Ingress stays off.
- [ ] Install the PWA from the HTTPS URL on the Pixel so it works away from home.
- [ ] Optional offline logging (service-worker queue). It's nice to have; he has signal
      at home.

### Phase 12 (conditional): Native Android shell

Do this **only if live sensor cardio becomes a must-have**: GPS-tracked runs or rides,
automatic HR from a wearable, background tracking, Health Connect import.

- Wrap the existing SvelteKit app with **Capacitor** (an APK that keeps the codebase
  and adds native plugins). No Kotlin rewrite.
- It needs Phase 11 first: the phone becomes a client of the server on the mini PC.
- The first plugin is Health Connect, which feeds `logged_cardio` with `source =
  healthconnect`.

**Decision (2026-11-27):** stay on the PWA. It's already an installable Android app,
and programming plus manual logging covers most of the value. Revisit after Phase 9
based on how cardio is tracked in practice.

### Backlog / ideas

- Weekly summary (volume, PRs, phase progress), possibly as an HA notification.
- An HA sensor exposing "today's session" for dashboards and automations.
- Off-box backup copy (HA backup add-on or a synced folder). Today backups share a
  disk with the DB.
- Plan more than one week ahead (today only the current week's planned sessions exist).
- Cheaper model (Haiku) for exercise selection if cost ever matters (usage is tiny).

---

## 6. Deploy & release workflow

1. Develop locally: `npm run dev -- --host`. Run `npm test` and `npm run check`.
2. Bump the version (config.yaml + `/health` + CHANGELOG once 9a lands), commit, push to
   `main`. CI runs.
3. On HA, rebuild the add-on, since its Dockerfile clones and builds `main`, then
   restart it. Check that `http://homeassistant.local:3000` loads and one Adjust works.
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
- The AI model choice affects tokens: `claude-sonnet-5` used about 30% more tokens,
  which is why the app reverted to `sonnet-4-6`. Re-measure before switching.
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
