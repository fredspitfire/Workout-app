/**
 * Strength estimate → load (owner-requested 2026-12-01: "the weight should be
 * more dynamic based on phases, and go down if I haven't worked out for a while").
 *
 * Each lift carries an estimated one-rep max (e1RM). A prescription is that
 * estimate × the share of it you can lift for the phase's reps with the phase's
 * reps in reserve (RIR): fewer reps and less in reserve → heavier.
 *
 *  - The estimate rises when a workout shows more than it predicts, drops when a
 *    set falls below the rep range, and is NOT lowered by stopping at the top of
 *    the range (the owner always stops there: the reps not done are the planned
 *    reserve, not weakness).
 *  - Time off decays it (detrainFactor), measured from the last time the lift
 *    was done. The first workout back replaces the decayed number with evidence.
 *
 * Epley: e1RM = w × (1 + reps/30), so %1RM at n reps to failure = 1 / (1 + n/30).
 */
import type { Phase, WorkingSet } from './types.ts';
import { daysBetween } from './dates.ts';

/**
 * Most a single workout can lower the estimate: one bad day (sleep, stress)
 * shouldn't cut next week's weights much, and reps-in-reserve guesses are noisy
 * (Halperin 2022: lifters underestimate by ~1 rep). Repeated misses still back
 * off through the stall rule (progression.ts). Judgment, no direct source.
 */
export const MAX_DROP_PER_WORKOUT = 0.05;

/** Reps beyond this tell little about a max; formulas overshoot. */
const MAX_REPS_FOR_ESTIMATE = 15;

export function epley(weight: number, reps: number): number {
	if (!(weight > 0) || !(reps > 0)) return 0;
	const r = Math.min(reps, MAX_REPS_FOR_ESTIMATE);
	return r === 1 ? weight : weight * (1 + r / 30);
}

/** Share of the 1RM that can be lifted for `repsToFailure` reps. */
export const pctOf1rm = (repsToFailure: number) => 1 / (1 + Math.max(1, repsToFailure) / 30);

/** Reps kept in reserve, per loading phase. */
export const PHASE_RIR: Record<Exclude<Phase, 'deload'>, number> = {
	onramp: 3,
	accumulation: 2,
	intensification: 1
};

/**
 * Deload: cut the volume, keep the weight near normal (Bell et al. 2023 Delphi
 * consensus: reduce training stress, mainly by volume; Coleman et al. 2024: a
 * full week off mid-block cost strength gains). 4 reps in reserve, one more
 * than On-Ramp; fewer sets come from buildPrescription.
 */
export const DELOAD_RIR = 4;

/** Reps in reserve a phase asks for. */
export const rirFor = (phase: Phase) => (phase === 'deload' ? DELOAD_RIR : PHASE_RIR[phase]);

/** Share of the estimate to load for a phase and the top of its rep range. */
export function loadPct(phase: Phase, repMax: number): number {
	return pctOf1rm(repMax + rirFor(phase));
}

/**
 * Share of a lift's strength kept after `days` without doing it. Little is lost
 * in the first ~3 weeks, then it declines slowly (Mujika & Padilla 2000; Bosquet
 * 2013; McMaster 2013). Kept conservative because regaining is fast (muscle
 * memory): an easy first workout back climbs quickly, a too-heavy one is a bad
 * first day back. The bands are judgment on top of that evidence.
 */
export function detrainFactor(days: number): number {
	if (days < 21) return 1;
	if (days < 42) return 0.97;
	if (days < 84) return 0.94;
	if (days < 180) return 0.9;
	// Trained lifters lose less than untrained (Bosquet 2013); no study supports
	// deeper cuts for recreational lifters after long breaks.
	if (days < 365) return 0.88;
	return 0.85;
}

export interface Estimate {
	/** e1RM as of `at` (before any time-off decay). */
	value: number;
	/** Date of the evidence (the last time the lift was done). */
	at: string;
}

/** The estimate on a given day: decayed by the time since it was last done. */
export function estimateOn(e: Estimate, date: string): number {
	return e.value * detrainFactor(Math.max(0, daysBetween(e.at, date)));
}

/**
 * Seed an estimate from logged history (no stored estimate yet): the best set
 * of the most recent sessions, those within 6 weeks of the last one (one
 * training period). Older periods don't count: recent evidence wins.
 */
export function estimateFromHistory(sessions: { date: string; sets: WorkingSet[] }[]): Estimate | null {
	const done = sessions.filter((s) => s.sets.some((x) => x.weight > 0 && x.reps > 0));
	if (!done.length) return null;
	const last = done.map((s) => s.date).sort().at(-1)!;
	let best = 0;
	for (const s of done)
		if (daysBetween(s.date, last) <= 42) for (const x of s.sets) best = Math.max(best, epley(x.weight, x.reps));
	return best > 0 ? { value: best, at: last } : null;
}

export interface SessionTarget {
	weight: number;
	repMin: number;
	repMax: number;
	rir: number;
}

/**
 * The estimate after a workout. `before` is the estimate on the workout's day
 * (already decayed for time off).
 *  - A set below the range: the estimate drops to what that set shows (to failure).
 *  - Sets at the top of the range count as done with the planned reserve.
 *  - Other sets count as done to (near) failure.
 * It only rises on evidence of more; holding at the top never lowers it.
 */
export function updateEstimate(before: number, sets: WorkingSet[], t: SessionTarget): number {
	const valid = sets.filter((s) => s.weight > 0 && s.reps > 0);
	if (!valid.length) return before;
	const misses = valid.filter((s) => s.reps < t.repMin);
	if (misses.length) {
		const shown = Math.max(...misses.map((s) => epley(s.weight, s.reps)));
		return Math.min(before, Math.max(shown, before * (1 - MAX_DROP_PER_WORKOUT)));
	}
	const shown = Math.max(...valid.map((s) => epley(s.weight, s.reps >= t.repMax ? s.reps + t.rir : s.reps)));
	return Math.max(before, shown);
}
