/**
 * Check-in adjustments for a lift session (PLAN.md §9.2). Pure + deterministic.
 *
 * The stored prescription never changes — the adjustment is applied when the
 * session is shown, so "As planned" undoes it instantly and the plan's real
 * progression state is never touched by a tired day.
 *
 *  - Tired: no progression attempt today. Main lifts go back to last week's
 *    level (previous phase's intensity), and each accessory loses a set.
 *  - Short on time: keep the first N exercises that fit the cap (templates list
 *    compounds first, so accessories drop first).
 */
import type { Phase } from './types.ts';
import { roundToIncrement } from './progression.ts';

/** Fraction of the working max the week's top set targets, per phase. */
export const PHASE_INTENSITY: Record<Phase, number> = {
	onramp: 0.9,
	accumulation: 0.97,
	intensification: 1.03,
	deload: 0.75
};

const PREVIOUS: Record<Phase, Phase> = {
	onramp: 'onramp',
	accumulation: 'onramp',
	intensification: 'accumulation',
	deload: 'deload'
};

/** Minutes per exercise used to fit a time cap (same rule as plan generation). */
export const MINUTES_PER_EXERCISE = 9;

export interface LiftLine {
	type: 'ramp' | 'straight';
	/** Main lift (flat sets since v1.14; older plans marked these 'ramp'). */
	isCompound?: boolean | null;
	topWeight: number;
	sets: number;
	increment: number;
}

export interface LiftAdjust {
	tired?: boolean;
	timeCapMin?: number | null;
}

export interface AdjustedSession<T extends LiftLine> {
	exercises: T[];
	notes: string[];
}

export function adjustLiftSession<T extends LiftLine>(exercises: T[], phase: Phase, adj: LiftAdjust): AdjustedSession<T> {
	let out = exercises.map((e) => ({ ...e }));
	const notes: string[] = [];

	if (adj.tired) {
		const ratio = PHASE_INTENSITY[PREVIOUS[phase]] / PHASE_INTENSITY[phase];
		let held = 0;
		let trimmed = 0;
		out = out.map((e) => {
			if (e.isCompound ?? e.type === 'ramp') {
				if (ratio < 1) {
					const top = Math.min(e.topWeight, roundToIncrement(e.topWeight * ratio, e.increment || 5));
					if (top < e.topWeight) held++;
					return { ...e, topWeight: top };
				}
				return e;
			}
			if (e.sets > 2) {
				trimmed++;
				return { ...e, sets: e.sets - 1 };
			}
			return e;
		});
		notes.push(
			'Tired: no weight increase today' +
				(held ? ` (main lifts back to last week's level)` : '') +
				(trimmed ? `, one set fewer on ${trimmed} accessor${trimmed === 1 ? 'y' : 'ies'}` : '') +
				'.'
		);
	}

	const cap = adj.timeCapMin;
	if (cap) {
		const keep = Math.max(2, Math.floor(cap / MINUTES_PER_EXERCISE));
		if (out.length > keep) {
			notes.push(`Short on time (${cap} min): ${keep} of ${out.length} exercises, accessories dropped first.`);
			out = out.slice(0, keep);
		}
	}
	return { exercises: out, notes };
}
