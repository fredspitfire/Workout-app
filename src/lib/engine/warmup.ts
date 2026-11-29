/**
 * Warm-up sets for barbell lifts — light, low-rep build-up sets before the first
 * work set. They are guidance only: never logged, never counted for progression.
 *
 * The first barbell compound of the session gets the full build-up (empty bar,
 * then ~40/60/80% of the first work set); later barbell compounds are already
 * warm and get a single primer at ~60%. Sets that would round onto the bar or
 * onto a neighbour, or land within one plate step of the work weight, are
 * dropped — so a light first work set gets fewer warm-ups.
 */
import { roundToIncrement } from './progression.ts';

export interface WarmupSet {
	weight: number;
	reps: number;
}

export const BARBELL_LB = 45;

const FULL: [pct: number, reps: number][] = [
	[0.4, 8],
	[0.6, 5],
	[0.8, 3]
];
const PRIMER: [pct: number, reps: number][] = [[0.6, 5]];

export function warmupSets(
	firstWorkWeight: number,
	opts: { increment?: number; bar?: number; full?: boolean } = {}
): WarmupSet[] {
	const inc = opts.increment && opts.increment > 0 ? opts.increment : 5;
	const bar = opts.bar ?? BARBELL_LB;
	const full = opts.full ?? true;
	if (!Number.isFinite(firstWorkWeight) || firstWorkWeight <= bar) return []; // the bar is the work set

	const out: WarmupSet[] = full ? [{ weight: bar, reps: 10 }] : [];
	let last = full ? bar : bar - inc; // a primer may sit just above the bar
	for (const [pct, reps] of full ? FULL : PRIMER) {
		const w = roundToIncrement(firstWorkWeight * pct, inc);
		if (w <= last + inc / 2 || w <= bar || w > firstWorkWeight - inc) continue;
		out.push({ weight: w, reps });
		last = w;
	}
	return out;
}

export interface WarmupLine {
	type: 'ramp' | 'straight';
	topWeight: number;
	sets: number;
	perSetIncrement: number | null;
	increment: number;
	equipmentType?: string | null;
	isCompound?: boolean | null;
}

/** First work-set weight: the bottom of a ramp, or the straight-set weight. */
export function firstWorkWeight(e: WarmupLine): number {
	if (e.type !== 'ramp') return e.topWeight;
	const step = e.perSetIncrement ?? e.increment;
	return Math.min(e.topWeight, roundToIncrement(e.topWeight - (e.sets - 1) * step, e.increment || 5));
}

/** Warm-ups for each exercise of a session, in order (empty for non-barbell lifts). */
export function planWarmups(exercises: WarmupLine[]): WarmupSet[][] {
	let warmed = false;
	return exercises.map((e) => {
		if (e.equipmentType !== 'barbell' || !e.isCompound) return [];
		const sets = warmupSets(firstWorkWeight(e), { increment: e.increment, full: !warmed });
		warmed = true;
		return sets;
	});
}
