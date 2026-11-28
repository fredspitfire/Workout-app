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

**Build order:** 9a housekeeping → 9 cardio (engine, scheduling, 9.1 manual logging)
→ 11 HTTPS via Tailscale → 9.2 live HR → 10 engine fidelity. Phase 12 is
conditional, and the backlog is anytime.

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
mesocycle and scheduled around hockey, with every number owned by the engine. The
design is based on verified research (see §9). Where the evidence supports an approach
but not an exact number, the number is a **tunable default** in config, not a constant.

**Inputs from Fred (2026-11-27):** stationary bike only. The goal is a mix (hockey
conditioning, body composition, health). He has a Wahoo TICKR chest strap and wants
cardio on its own days. Still to collect in /setup: **age**, and resting HR if known.
Lift days stay at **2/week**, since the evidence doesn't favor a 3rd day when volume is
matched (§9).

#### Default week (lift days unchanged)

| Day | Session | Why there |
|---|---|---|
| Mon | **Bike Zone 2** | Easy aerobic work the day before hockey is neutral |
| Tue | Hockey | Hard day |
| Wed | Off (optional 20–30 min Z1 flush) | Between two games, so keep it easy |
| Thu | Hockey | Hard day |
| Fri | Lower lift | (existing) |
| Sat | **Bike quality session**: intervals in loading weeks, long Z2 otherwise | ≥24 h after legs; not before legs or a game; next day is upper |
| Sun | Upper lift | (existing) |

That gives 2 hockey + 2 lifts + 2 bike sessions, all cardio on its own day, about
70–135 min/week of bike work. Fallback if Friday legs feel flat after Thursday hockey:
**Fri upper · Sat lower · Sun bike quality**, which satisfies every rule below.

#### Scheduling rules

These are constraints in `schedule.ts`, so dated games reflow the week automatically.

1. Hockey and games are fixed hard days.
2. Cardio never shares a day with lifting. Robineau 2016: 24 h between sessions was
   best for aerobic gains, and Schumann 2022 found no interference at ≥3 h.
3. **Intervals**:
   - never the day before a game;
   - never within 24 h before a lower-body lift;
   - at most 1/week, in On-Ramp → Intensification weeks plus the deload's short
     version.
4. **Zone 2 / flush**: any non-lift day, including the day before a game.
5. **Lower lift**: ≥48 h before the next game where possible. That's a tunable default
   (coaching practice, not research), and the existing rules still apply.
6. **Hard-day cap 3/week** (hockey + intervals, tunable). An extra dated game drops the
   interval session first: it becomes Zone 2 or off. **Cardio is cut before lifting.**
   No two consecutive hard-cardio days.

#### Heart-rate zones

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
  - Provisional LTHR = 0.90 × HRmax estimate (an approximation, tunable).
  - Flag these zones as estimated in the UI. Formula error is about ±10–12 bpm, so the
    talk test is the cross-check for Zone 2.
- **Field test:** a 30-minute solo all-out, evenly paced effort; LTHR = average HR of
  the last 20 min. It's scheduled automatically as **block 1's Intensification Saturday**
  (after about 3 weeks of riding), replacing that week's intervals. Then it repeats
  about every 2nd block (~8 weeks).
- **HRmax observed:** if a sustained reading (≥5 s, plausibility-checked against strap
  spikes) exceeds the stored HRmax, offer to update it. Never rewrite zones silently.

#### Sessions & progression

All steps are tunable defaults. The engine changes **one variable at a time, at most
one step per week**, and only when the step was earned.

- **Zone 2 (Mon, plus Sat in non-interval weeks):**
  - Starts at 30 min Mon / 40 min Sat.
  - **+5 min per loading week**, capped at 60 min Mon / 75 min Sat.
  - Earned when the session was completed in zone at RPE ≤4 with HR drift <5% (drift
    is a practitioner heuristic, so the threshold is tunable), on 2 consecutive
    sessions. Otherwise it holds.
- **4×4 intervals (Sat):**
  - Work at ≥100% LTHR (Z5a+, RPE 8–9), judged over the last 2 min of each rep because
    HR lags. Recovery is easy spinning in Z1.
  - Ladder: **3×3 → 3×4 → 4×4 → 5×4**, then recovery 3 → 2 min.
  - Earned when every rep reached zone. Helgerud 2007 found 4×4 the strongest format
    for VO2max (+7.2% in 8 weeks).
- **Shift intervals (Intensification variant, synthesis):**
  - 8–12 × 40 s hard / 60–80 s easy, approximating rec-hockey shifts (about 1:1–1:2
    work:rest).
  - Ladder: add reps, then cut rest.

#### Per mesocycle phase

| Phase | Mon | Sat |
|---|---|---|
| On-Ramp | Z2 baseline | Long Z2 (no intervals) |
| Accumulation | Z2 +5 min | 4×4, volume step (add a rep or lengthen) |
| Intensification | Z2 held | Intensity step (shorter recovery) or shift intervals; block 1 = LTHR test |
| Deload | Z2 at ~50–60% of duration | Short intervals (2×4) at full intensity |

The deload cuts volume but **keeps intensity and frequency**. Fitness holds when volume
drops 33–66% *only if intensity is kept* (Bosquet 2007, Hickson/Neufer). After a deload,
resume at the level reached.

#### Tracking & signals

These feed progression now and the Phase 10 fatigue gate.

- **Per session:** duration, average/max HR, time in each zone, RPE.
- **Zone 2:** HR drift, comparing the 2nd half with the 1st half.
- **Intervals:** 1-min HR recovery after the last rep. It's a weak marker (r ≈ 0.6), so
  use the trend only and never gate on it alone.
- **Check ride (fitness marker):** in every On-Ramp week, the first 6 min of Monday's
  Zone 2 at a fixed gear and cadence (~90 rpm), recording the end HR. A falling HR
  means improving fitness. This is adapted from Lamberts 2011, which used power; we
  have HR only.
- **Optional resting HR:** a fatigue flag when it sits ≥5 bpm over the 7-day baseline.

#### Data capture (staged)

- **9.1 Manual log (works now on the LAN):** duration, average/max HR read off the
  Wahoo app, RPE, and a 2nd-half average HR for drift.
- **9.2 Live HR in the PWA (the main goal):**
  - **Web Bluetooth** reads the TICKR's standard Heart Rate Service directly in
    Chrome/PWA on the Pixel. **Screen Wake Lock** keeps it alive, re-requested on
    `visibilitychange`.
  - The app records the HR stream itself and computes zones, drift and HRR. The live
    screen shows the current zone, the interval timer, and the target.
  - **Requires HTTPS** (Web Bluetooth only works in a secure context; plain http on the
    LAN won't do), so Phase 11 moves ahead of 9.2.
  - One device-picker tap per ride (silent reconnect is disabled by default on Chrome
    Android).
  - Test on the Pixel first:
    - behavior on screen lock (add reconnect logic);
    - whether the TICKR sends RR intervals, which would enable HRV;
    - a TICKR connected to both the Wahoo app and the browser (current TICKRs support
      up to 3 BLE connections).
- **9.3 Optional backup import, Wahoo Cloud API:** a personal sandbox app. Each workout
  yields a FIT file. This covers rides recorded in the Wahoo app with this app closed.
- **Rejected:**
  - **Strava:** its Nov 2024 API terms bar using API data in AI models, and this app
    sends training data to Claude.
  - **Health Connect:** native-only, and Wahoo's support for it is unofficial.

#### Engine & data model

- **`src/lib/engine/cardio.ts`** (pure, tested):
  - `zonesFromLthr`, `estimateHrMax`
  - `prescribeCardio(kind, phase, state, cfg)`
  - `progressCardio(state, logged, cfg)`
  - `hrDrift(stream)`, `hrr1(stream)`, `timeInZones(stream, zones)`
- **Tables:**
  - `planned_cardio`: date, kind (`z2`/`intervals`/`shift`/`flush`/`lthr_test`/`check`),
    target minutes, target zone, interval spec (work s, rest s, reps).
  - `logged_cardio`: duration, average/max HR, drift, HRR1, time-in-zone, RPE, notes,
    and `source` (`manual`/`ble`/`wahoo`).
  - `cardio_hr_samples`: session, t, bpm, RR (optional).
  - `cardio_state`: ladder position per kind.
  - `profile` gains `age`, `resting_hr`, `hrmax_observed`, `lthr`, `lthr_tested_at`.
- **Config:** every threshold above in one `CARDIO_DEFAULTS`, overridable.
- **AI role:** explain the session ("why intervals today, why easy Monday") and handle
  natural-language tweaks such as "skip intervals this week" or "make Saturday
  shorter". The AI never sets minutes, zones or reps; the engine recomputes them.

**Done when:**
- cardio appears in the generated week and obeys all the rules above, including
  dated-game reflow;
- zones come from the estimate, then from the LTHR test;
- 9.1 logging works;
- progression and deload behave deterministically across a full block (tests cover
  every ladder step and every rule);
- 9.2 live HR works on the Pixel over HTTPS.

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

### Phase 11: HTTPS + remote phone access (now required for cardio 9.2)

This was deferred, but it's now a prerequisite. Web Bluetooth (live HR) and Screen
Wake Lock only work over HTTPS, and they don't work on plain http on the LAN.

- [ ] HTTPS at a stable root URL. **Tailscale** is recommended: it's private, it issues
      a real `*.ts.net` certificate, and it works at home and away. Cloudflare Tunnel +
      Access is the alternative (a public URL + login). Ingress stays off.
- [ ] Update the add-on's `origin` option to the new HTTPS URL, or form POSTs will 403.
- [ ] Install the PWA from the HTTPS URL on the Pixel so it works away from home.
- [ ] Optional offline logging (service-worker queue). It's nice to have; he has signal
      at home.

### Phase 12 (conditional): Native Android shell

This is now **unlikely to be needed**. The research showed that live HR from the
TICKR works in the PWA itself (Web Bluetooth, §9). The only remaining reason for a
native shell is **recording with the screen off or the app in the background**, and only
if Wake Lock proves unreliable on the Pixel.

- If it's needed: wrap the existing SvelteKit app with **Capacitor** plus a BLE plugin
  (an APK that keeps the codebase). No Kotlin rewrite. It needs Phase 11.
- Health Connect is not a reason on its own: Wahoo's support for it is unofficial, and
  the PWA records the ride directly anyway.

**Decision (2026-11-27):** stay on the PWA. Revisit only if 9.2 testing shows that
screen-on recording isn't workable.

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
| 2026-11-27 | Cardio design from verified research (§9): bike Z2 Mon + quality session Sat, cardio never on lift days, intervals dropped first when games stack up, Friel LTHR zones, every threshold tunable. |
| 2026-11-27 | Keep 2 lift days/week; the evidence doesn't favor a 3rd once volume is matched. |
| 2026-11-27 | HR data via Web Bluetooth in the PWA (needs HTTPS, so Phase 11 moves up). Wahoo Cloud API as backup. Strava rejected (its terms bar AI use). Native shell now unlikely. |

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
| Wahoo Cloud API: personal sandbox apps; workout summary includes a FIT file URL | S | https://cloud-api.wahooligan.com/ |

**Not verified, test on the hardware:**
- what happens to the GATT connection on screen lock;
- whether the TICKR sends RR intervals over Bluetooth;
- whether Web Bluetooth works in the installed PWA (it should, the same as Chrome).

**Age matters:** if Fred is 40+, recovery between hard sessions lengthens and the
maintenance dose rises. Revisit the hard-day cap and the lower-lift buffer once his
age is in the profile.
