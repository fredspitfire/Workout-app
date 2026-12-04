/**
 * Cardio engine (PLAN.md §9.4–9.6). Pure, deterministic, framework-free.
 *
 * Owns every cardio number: heart-rate zones, ride durations, interval
 * structure, progression and the deload, plus the analysis of a recorded ride
 * (time in zone, HR drift, interval compliance, LTHR from the field test).
 *
 * Zones use ONE model throughout: Friel's cycling zones as % of LTHR. Until a
 * field test gives a real LTHR, it's estimated from age (Tanaka − 4 bpm for
 * cycling, × 0.90) and flagged as an estimate.
 *
 * Every threshold lives in CARDIO_DEFAULTS. The research supports the approach,
 * not these exact numbers, so they're tunable (PLAN.md §9 research table).
 */
import type { Phase } from './types.ts';

export const CARDIO_DEFAULTS = {
	/** Cycling HRmax runs ~2–6 bpm below running; subtract from Tanaka. */
	cyclingHrMaxOffset: 4,
	/** Provisional LTHR as a fraction of estimated HRmax (until a field test). */
	provisionalLthrFraction: 0.9,
	z2: {
		shortStartMin: 30, // weekday ride
		longStartMin: 40, // weekend ride
		stepMin: 5,
		shortCapMin: 60,
		longCapMin: 75,
		/** Earned when this many qualifying rides in a row. */
		earnedStreak: 2,
		driftMaxPct: 5,
		rpeMax: 4,
		minCompletion: 0.9,
		/** Share of the steady part spent in Z1–Z2 to count as "in zone". */
		minInZone: 0.6
	},
	deloadMinutesFactor: 0.55,
	tiredMinutesFactor: 0.75,
	minRideMin: 20,
	warmupS: 600,
	cooldownS: 300,
	/** 4×4 ladder (Helgerud 2007). One step at most per week, only when earned. */
	intervalLadder: [
		{ reps: 3, workS: 180, restS: 180 },
		{ reps: 3, workS: 240, restS: 180 },
		{ reps: 4, workS: 240, restS: 180 },
		{ reps: 5, workS: 240, restS: 180 },
		{ reps: 5, workS: 240, restS: 120 }
	],
	/** Intensification variant approximating rec-hockey shifts (synthesis). */
	shiftLadder: [
		{ reps: 8, workS: 40, restS: 80 },
		{ reps: 10, workS: 40, restS: 80 },
		{ reps: 12, workS: 40, restS: 80 },
		{ reps: 12, workS: 40, restS: 60 }
	],
	deloadIntervals: { reps: 2, workS: 240, restS: 180 },
	/** Interval reps are judged on HR over the last part of each rep (HR lags). */
	judgeLastS: 120,
	lthrTest: { warmupS: 600, testS: 1800, cooldownS: 600, ignoreFirstS: 600 },
	/** Re-test about every 6 weeks (Friel recommends 4–6). */
	lthrRetestDays: 42,
	/** Rides before the first field test is offered (~3 weeks of riding). */
	ridesBeforeFirstTest: 6,
	checkRideS: 360,
	restingHrFlagBpm: 5
} as const;

export type CardioConfig = typeof CARDIO_DEFAULTS;
export type CardioKind = 'z2' | 'intervals' | 'shift' | 'lthr_test';

// ---------------------------------------------------------------- zones

export interface Zones {
	lthr: number;
	hrmax: number | null;
	estimated: boolean;
	/** Inclusive bpm bounds. z5 has no upper bound. */
	z1: [number, number];
	z2: [number, number];
	z3: [number, number];
	z4: [number, number];
	z5: [number, number | null];
}

export function estimateHrMax(age: number, cfg: CardioConfig = CARDIO_DEFAULTS): number {
	return Math.round(208 - 0.7 * age) - cfg.cyclingHrMaxOffset;
}

export function zonesFromLthr(lthr: number, estimated: boolean, hrmax: number | null = null): Zones {
	const pct = (p: number) => Math.round(lthr * p);
	return {
		lthr,
		hrmax,
		estimated,
		z1: [0, pct(0.81) - 1],
		z2: [pct(0.81), pct(0.89)],
		z3: [pct(0.89) + 1, pct(0.93)],
		z4: [pct(0.93) + 1, pct(0.99)],
		z5: [pct(0.99) + 1, null]
	};
}

/** Zones from what the profile knows: a tested LTHR wins, else an age estimate. */
export function resolveZones(
	p: { age?: number | null; lthr?: number | null; hrmaxObserved?: number | null },
	cfg: CardioConfig = CARDIO_DEFAULTS
): Zones | null {
	if (p.lthr) return zonesFromLthr(p.lthr, false, p.hrmaxObserved ?? null);
	if (!p.age) return null;
	const hrmax = p.hrmaxObserved ?? estimateHrMax(p.age, cfg);
	return zonesFromLthr(Math.round(hrmax * cfg.provisionalLthrFraction), true, hrmax);
}

export function zoneOf(bpm: number, z: Zones): 1 | 2 | 3 | 4 | 5 {
	if (bpm <= z.z1[1]) return 1;
	if (bpm <= z.z2[1]) return 2;
	if (bpm <= z.z3[1]) return 3;
	if (bpm <= z.z4[1]) return 4;
	return 5;
}

// ---------------------------------------------------------------- state

export interface CardioState {
	z2ShortMin: number;
	z2LongMin: number;
	z2Streak: number;
	/** Week key (block week start date) of the last Z2 step — one step per week. */
	z2LastStepWeek: string | null;
	intervalLevel: number;
	shiftLevel: number;
	hardLastStepWeek: string | null;
}

export function initialCardioState(cfg: CardioConfig = CARDIO_DEFAULTS): CardioState {
	return {
		z2ShortMin: cfg.z2.shortStartMin,
		z2LongMin: cfg.z2.longStartMin,
		z2Streak: 0,
		z2LastStepWeek: null,
		intervalLevel: 0,
		shiftLevel: 0,
		hardLastStepWeek: null
	};
}

// ---------------------------------------------------------------- prescriptions

export type StepType = 'warmup' | 'steady' | 'work' | 'recover' | 'test' | 'cooldown';

export interface RideStep {
	type: StepType;
	label: string;
	seconds: number;
	/** Target HR band for this step (bpm), when zones are known. */
	hrLow?: number;
	hrHigh?: number | null;
	/** RPE target (1–10), always given so a ride works without HR. */
	rpe: string;
}

export interface RidePrescription {
	kind: CardioKind;
	title: string;
	minutes: number;
	steps: RideStep[];
	/** The main target, for the one-line summary: e.g. "HR 130–143". */
	targetLabel: string;
	/** Notes on what changed (deload, tired, time cap). */
	notes: string[];
}

const round5 = (m: number) => Math.max(5, Math.round(m / 5) * 5);

/** The quality (hard) session kind for a phase. */
export function qualityKind(phase: Phase): 'intervals' | 'shift' {
	return phase === 'intensification' ? 'shift' : 'intervals';
}

/** Is a field test due? (Replaces that week's quality session.) */
export function lthrTestDue(
	p: { lthr?: number | null; lthrTestedAt?: string | null },
	ridesLogged: number,
	today: string,
	cfg: CardioConfig = CARDIO_DEFAULTS
): boolean {
	if (!p.lthr || !p.lthrTestedAt) return ridesLogged >= cfg.ridesBeforeFirstTest;
	const age = (Date.parse(today) - Date.parse(p.lthrTestedAt)) / 86_400_000;
	return age >= cfg.lthrRetestDays;
}

type Which = 'z1' | 'z2' | 'work';

/** HR bounds for a step (bpm). Empty when zones are unknown. */
function bounds(z: Zones | null, which: Which): { hrLow?: number; hrHigh: number | null } {
	if (!z) return { hrHigh: null };
	if (which === 'z1') return { hrHigh: z.z1[1] };
	if (which === 'z2') return { hrLow: z.z2[0], hrHigh: z.z2[1] };
	return { hrLow: z.lthr, hrHigh: null };
}

/** One-line target, e.g. "HR 130–143". Empty when zones are unknown. */
function bandLabel(z: Zones | null, which: Which): string {
	if (!z) return '';
	if (which === 'z1') return `HR under ${z.z1[1] + 1}`;
	if (which === 'z2') return `HR ${z.z2[0]}–${z.z2[1]}`;
	return `HR ${z.lthr}+`;
}

function intervalSteps(
	spec: { reps: number; workS: number; restS: number },
	z: Zones | null,
	cfg: CardioConfig,
	workRpe: string
): RideStep[] {
	const steps: RideStep[] = [{ type: 'warmup', label: 'Warm-up', seconds: cfg.warmupS, ...bounds(z, 'z2'), rpe: '3–4' }];
	for (let i = 0; i < spec.reps; i++) {
		steps.push({ type: 'work', label: `Work ${i + 1}/${spec.reps}`, seconds: spec.workS, ...bounds(z, 'work'), rpe: workRpe });
		if (i < spec.reps - 1)
			steps.push({ type: 'recover', label: 'Recover', seconds: spec.restS, ...bounds(z, 'z1'), rpe: '2' });
	}
	steps.push({ type: 'cooldown', label: 'Cool-down', seconds: cfg.cooldownS, ...bounds(z, 'z1'), rpe: '2' });
	return steps;
}

const totalMin = (steps: RideStep[]) => Math.round(steps.reduce((s, x) => s + x.seconds, 0) / 60);
const fmtWork = (s: number) => (s >= 60 && s % 60 === 0 ? `${s / 60} min` : `${s} s`);

export interface PrescribeInput {
	kind: CardioKind;
	phase: Phase;
	weekend: boolean;
	state: CardioState;
	zones: Zones | null;
	/** First 6 min at fixed gear/cadence as the fitness check ride. */
	checkRide?: boolean;
}

export function prescribeRide(input: PrescribeInput, cfg: CardioConfig = CARDIO_DEFAULTS): RidePrescription {
	const { kind, phase, weekend, state, zones } = input;
	const notes: string[] = [];

	if (kind === 'z2') {
		let minutes = weekend ? state.z2LongMin : state.z2ShortMin;
		if (phase === 'deload') {
			minutes = Math.max(cfg.minRideMin, round5(minutes * cfg.deloadMinutesFactor));
			notes.push('Deload week: shorter ride, same easy effort.');
		}
		const b = bounds(zones, 'z2');
		const steps: RideStep[] = [];
		if (input.checkRide) {
			steps.push({ type: 'steady', label: 'Check ride: fixed gear, ~90 rpm', seconds: cfg.checkRideS, ...b, rpe: '3–4' });
			notes.push('First 6 min is the fitness check: same gear and cadence as last time, note your heart rate at the end.');
		}
		steps.push({
			type: 'steady',
			label: 'Zone 2',
			seconds: minutes * 60 - (input.checkRide ? cfg.checkRideS : 0),
			...b,
			rpe: '3–4'
		});
		return {
			kind,
			title: weekend ? 'Zone 2 ride (long)' : 'Zone 2 ride',
			minutes,
			steps,
			targetLabel: bandLabel(zones, 'z2') || 'easy: you can still talk',
			notes
		};
	}

	if (kind === 'lthr_test') {
		const t = cfg.lthrTest;
		const steps: RideStep[] = [
			{ type: 'warmup', label: 'Warm-up', seconds: t.warmupS, ...bounds(zones, 'z2'), rpe: '3–5' },
			{ type: 'test', label: '30-min test: hard, even pace', seconds: t.testS, hrHigh: null, rpe: '8–9' },
			{ type: 'cooldown', label: 'Cool-down', seconds: t.cooldownS, ...bounds(zones, 'z1'), rpe: '2' }
		];
		return {
			kind,
			title: 'Zone test (30 min)',
			minutes: totalMin(steps),
			steps,
			targetLabel: 'as hard as you can hold evenly for 30 min',
			notes: ['Ride 30 min as hard as you can sustain evenly, like a time trial. Your zones come from the last 20 minutes.']
		};
	}

	// intervals / shift
	let spec: { reps: number; workS: number; restS: number };
	if (phase === 'deload') {
		spec = cfg.deloadIntervals;
		notes.push('Deload week: fewer reps, same intensity.');
	} else if (kind === 'shift') {
		spec = cfg.shiftLadder[Math.min(state.shiftLevel, cfg.shiftLadder.length - 1)];
	} else {
		spec = cfg.intervalLadder[Math.min(state.intervalLevel, cfg.intervalLadder.length - 1)];
	}
	const steps = intervalSteps(spec, zones, cfg, kind === 'shift' ? '9' : '8–9');
	return {
		kind,
		title: kind === 'shift' ? `Shift intervals ${spec.reps}×${fmtWork(spec.workS)}` : `Intervals ${spec.reps}×${fmtWork(spec.workS)}`,
		minutes: totalMin(steps),
		steps,
		targetLabel: bandLabel(zones, 'work') || 'hard: RPE 8–9',
		notes
	};
}

// ---------------------------------------------------------------- check-in adjustments

export interface RideAdjust {
	tired?: boolean;
	timeCapMin?: number | null;
}

/** Apply a check-in to a ride, deterministically. */
export function adjustRide(
	rx: RidePrescription,
	adj: RideAdjust,
	ctx: { phase: Phase; weekend: boolean; state: CardioState; zones: Zones | null },
	cfg: CardioConfig = CARDIO_DEFAULTS
): RidePrescription {
	let out = rx;
	if (adj.tired) {
		const base =
			rx.kind === 'z2' ? rx.minutes : prescribeRide({ ...ctx, kind: 'z2' }, cfg).minutes;
		const minutes = Math.max(cfg.minRideMin, round5(base * cfg.tiredMinutesFactor));
		const z2 = prescribeRide({ ...ctx, kind: 'z2' }, cfg);
		out = {
			...z2,
			minutes,
			steps: [{ ...z2.steps[z2.steps.length - 1], seconds: minutes * 60 }],
			title: 'Easy Zone 2 ride (tired)',
			notes: [
				...(rx.kind !== 'z2' ? ['Tired: the hard session is now an easy Zone 2 ride.'] : []),
				`Tired: ${minutes} min instead of ${base}.`
			]
		};
	}
	const cap = adj.timeCapMin;
	if (cap && out.minutes > cap) {
		if (out.kind === 'z2') {
			const minutes = Math.max(10, Math.floor(cap / 5) * 5);
			out = {
				...out,
				minutes,
				steps: [{ ...out.steps[out.steps.length - 1], seconds: minutes * 60 }],
				notes: [...out.notes, `Short on time: ${minutes} min.`]
			};
		} else {
			// Drop reps until it fits (min 2), else fall back to a capped Z2 ride.
			const work = out.steps.filter((s) => s.type === 'work');
			const rec = out.steps.find((s) => s.type === 'recover');
			const fixed = cfg.warmupS + cfg.cooldownS;
			let reps = work.length;
			while (reps > 2 && (fixed + reps * work[0].seconds + (reps - 1) * (rec?.seconds ?? 0)) / 60 > cap) reps--;
			const fits = (fixed + reps * work[0].seconds + (reps - 1) * (rec?.seconds ?? 0)) / 60 <= cap;
			if (fits && out.kind !== 'lthr_test') {
				const spec = { reps, workS: work[0].seconds, restS: rec?.seconds ?? 0 };
				const steps = intervalSteps(spec, ctx.zones, cfg, work[0].rpe);
				out = {
					...out,
					steps,
					minutes: totalMin(steps),
					title: out.title.replace(/^(\D*)\d+×/, `$1${reps}×`),
					notes: [...out.notes, `Short on time: ${reps} reps instead of ${work.length}.`]
				};
			} else {
				out = adjustRide(prescribeRide({ ...ctx, kind: 'z2' }, cfg), { timeCapMin: cap }, ctx, cfg);
				out = { ...out, notes: ['Short on time: an easy Zone 2 ride instead.', ...out.notes] };
			}
		}
	}
	return out;
}

// ---------------------------------------------------------------- ride analysis

export interface HrSample {
	/** Seconds since the start of the ride. */
	t: number;
	bpm: number;
}

function avgBetween(samples: HrSample[], from: number, to: number): number | null {
	const xs = samples.filter((s) => s.t >= from && s.t < to && s.bpm > 0);
	if (xs.length === 0) return null;
	return xs.reduce((a, s) => a + s.bpm, 0) / xs.length;
}

export function averageHr(samples: HrSample[]): number | null {
	const xs = samples.filter((s) => s.bpm > 0);
	return xs.length ? Math.round(xs.reduce((a, s) => a + s.bpm, 0) / xs.length) : null;
}

/** Highest HR held for at least `windowS` seconds (rejects one-sample strap spikes). */
export function sustainedMax(samples: HrSample[], windowS = 5): number | null {
	let best: number | null = null;
	for (let i = 0; i < samples.length; i++) {
		let lo = Infinity;
		let last = samples[i].t;
		for (let j = i; j < samples.length && samples[j].t - samples[i].t < windowS; j++) {
			lo = Math.min(lo, samples[j].bpm);
			last = samples[j].t;
		}
		// Only windows that really span `windowS` seconds count.
		if (last - samples[i].t >= windowS - 1 && lo > 0 && lo !== Infinity && (best === null || lo > best)) best = lo;
	}
	return best;
}

/**
 * HR drift (aerobic decoupling, HR-only): % rise in average HR from the first to
 * the second half of the steady part (after `skipS` of warm-up). Null when there
 * isn't at least 10 minutes of steady riding to compare.
 */
export function hrDrift(samples: HrSample[], from = 300, to?: number): number | null {
	const end = to ?? (samples.length ? samples[samples.length - 1].t + 1 : 0);
	if (end - from < 600) return null;
	const mid = from + (end - from) / 2;
	const a = avgBetween(samples, from, mid);
	const b = avgBetween(samples, mid, end);
	if (a === null || b === null) return null;
	return Math.round(((b - a) / a) * 1000) / 10;
}

/** Seconds spent in each zone. Gaps longer than 5 s are not counted. */
export function timeInZones(samples: HrSample[], z: Zones): Record<'z1' | 'z2' | 'z3' | 'z4' | 'z5', number> {
	const out = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
	for (let i = 0; i < samples.length - 1; i++) {
		const dt = Math.min(5, samples[i + 1].t - samples[i].t);
		if (dt <= 0 || samples[i].bpm <= 0) continue;
		out[`z${zoneOf(samples[i].bpm, z)}` as keyof typeof out] += dt;
	}
	return out;
}

/** HR drop in the 60 s after `atT` (end of the last hard rep). */
export function hrr1(samples: HrSample[], atT: number): number | null {
	const at = avgBetween(samples, atT - 3, atT + 3);
	const after = avgBetween(samples, atT + 57, atT + 63);
	if (at === null || after === null) return null;
	return Math.round(at - after);
}

/** Absolute step boundaries (seconds from ride start) for a step list. */
export function stepTimeline(steps: RideStep[], startT = 0): { step: RideStep; from: number; to: number }[] {
	let t = startT;
	return steps.map((step) => {
		const from = t;
		t += step.seconds;
		return { step, from, to: t };
	});
}

/** Per work rep: did HR over the last part of the rep reach the work zone? */
export function intervalHits(
	samples: HrSample[],
	timeline: { step: RideStep; from: number; to: number }[],
	cfg: CardioConfig = CARDIO_DEFAULTS
): boolean[] | null {
	const work = timeline.filter((x) => x.step.type === 'work' && x.step.hrLow);
	if (work.length === 0) return null;
	const out: boolean[] = [];
	for (const w of work) {
		const judge = Math.min(cfg.judgeLastS, (w.to - w.from) / 2);
		const avg = avgBetween(samples, w.to - judge, w.to);
		if (avg === null) return null;
		out.push(avg >= (w.step.hrLow ?? 0));
	}
	return out;
}

/** LTHR from the field test: average HR of the last 20 min of the 30-min effort. */
export function lthrFromTest(samples: HrSample[], testStartT: number, cfg: CardioConfig = CARDIO_DEFAULTS): number | null {
	const t = cfg.lthrTest;
	const avg = avgBetween(samples, testStartT + t.ignoreFirstS, testStartT + t.testS);
	return avg === null ? null : Math.round(avg);
}

/** End HR of the check ride: average of its last 30 s. */
export function checkRideHr(samples: HrSample[], cfg: CardioConfig = CARDIO_DEFAULTS): number | null {
	const avg = avgBetween(samples, cfg.checkRideS - 30, cfg.checkRideS);
	return avg === null ? null : Math.round(avg);
}

// ---------------------------------------------------------------- progression

export type RideOutcome =
	| {
			kind: 'z2';
			/** Actual minutes ÷ prescribed minutes. */
			completion: number;
			drift: number | null;
			rpe: number | null;
			/** Share of the steady part in Z1–Z2, if HR is known. */
			inZone: number | null;
	  }
	| { kind: 'intervals' | 'shift'; completedAllReps: boolean; hits: boolean[] | null; rpe: number | null }
	| { kind: 'lthr_test'; lthr: number | null };

export interface ProgressResult {
	state: CardioState;
	note: string;
	/** Set when a field test produced a new LTHR. */
	newLthr?: number;
}

const LOADING: Phase[] = ['onramp', 'accumulation'];

/**
 * Update cardio progression after a ride. Changes at most one variable, at most
 * one step per week (`weekKey`), and only when the step was earned.
 */
export function progressRide(
	state: CardioState,
	outcome: RideOutcome,
	ctx: { phase: Phase; weekKey: string },
	cfg: CardioConfig = CARDIO_DEFAULTS
): ProgressResult {
	if (outcome.kind === 'lthr_test') {
		return outcome.lthr
			? { state, note: `New LTHR ${outcome.lthr} bpm — zones updated.`, newLthr: outcome.lthr }
			: { state, note: 'Zone test had no usable heart-rate data; zones unchanged.' };
	}

	if (outcome.kind === 'z2') {
		const c = cfg.z2;
		const hasSignal = outcome.drift !== null || outcome.rpe !== null;
		const ok =
			hasSignal &&
			outcome.completion >= c.minCompletion &&
			(outcome.drift === null || outcome.drift < c.driftMaxPct) &&
			(outcome.rpe === null || outcome.rpe <= c.rpeMax) &&
			(outcome.inZone === null || outcome.inZone >= c.minInZone);
		if (!hasSignal) return { state, note: 'No heart-rate or effort data — progression unchanged.' };
		if (!ok) return { state: { ...state, z2Streak: 0 }, note: 'Holding the same Zone 2 duration (not earned yet).' };

		const streak = state.z2Streak + 1;
		const canStep = LOADING.includes(ctx.phase) && state.z2LastStepWeek !== ctx.weekKey;
		if (streak >= c.earnedStreak && canStep) {
			const short = Math.min(c.shortCapMin, state.z2ShortMin + c.stepMin);
			const long = Math.min(c.longCapMin, state.z2LongMin + c.stepMin);
			if (short === state.z2ShortMin && long === state.z2LongMin)
				return { state: { ...state, z2Streak: 0 }, note: 'Zone 2 rides are at their cap.' };
			return {
				state: { ...state, z2ShortMin: short, z2LongMin: long, z2Streak: 0, z2LastStepWeek: ctx.weekKey },
				note: `Earned: Zone 2 rides go to ${short} / ${long} min.`
			};
		}
		return { state: { ...state, z2Streak: streak }, note: 'Good Zone 2 ride — counts toward the next step.' };
	}

	// intervals / shift
	const earned =
		outcome.completedAllReps &&
		(outcome.hits ? outcome.hits.every(Boolean) : outcome.rpe !== null && outcome.rpe >= 7 && outcome.rpe <= 9);
	if (!earned || ctx.phase === 'deload' || state.hardLastStepWeek === ctx.weekKey)
		return { state, note: earned ? 'Good session — holding the level this week.' : 'Holding the same interval level.' };
	if (outcome.kind === 'shift') {
		const max = cfg.shiftLadder.length - 1;
		if (state.shiftLevel >= max) return { state, note: 'Shift intervals are at the top of the ladder.' };
		return { state: { ...state, shiftLevel: state.shiftLevel + 1, hardLastStepWeek: ctx.weekKey }, note: 'Earned: next shift-interval level.' };
	}
	const max = cfg.intervalLadder.length - 1;
	if (state.intervalLevel >= max) return { state, note: 'Intervals are at the top of the ladder.' };
	return {
		state: { ...state, intervalLevel: state.intervalLevel + 1, hardLastStepWeek: ctx.weekKey },
		note: 'Earned: next interval level.'
	};
}
