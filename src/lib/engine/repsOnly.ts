/**
 * Reps-only lifts (owner-requested 2026-12-04: "I can't do pull-ups with weight,
 * should be just reps"). Bodyweight exercises with no load increment get no
 * weight at all; reps are the only thing that moves.
 *
 * Progression: aim for one more rep than you managed on EVERY set last time
 * (the lowest set), so 3·3·3 → target 4, 4·4·3 → still 4, 4·4·4 → 5. A deload
 * week asks for the same reps as last time (fewer sets do the unloading).
 */
import type { Phase } from './types.ts';

export const isRepsOnly = (e: { equipmentType: string | null | undefined; increment: number | null | undefined }) =>
	e.equipmentType === 'bodyweight' && !(Number(e.increment) > 0);

/** Highest rep target: past this, more reps mostly trains endurance. */
export const REPS_ONLY_CAP = { compound: 15, accessory: 20 } as const;

/** The rep range for a reps-only lift, from last time's reps (none: the slot's usual range). */
export function repsOnlyRange(
	lastReps: number[] | null | undefined,
	base: { min: number; max: number },
	role: 'compound' | 'accessory',
	phase: Phase
): { min: number; max: number } {
	const done = (lastReps ?? []).filter((r) => r > 0);
	if (!done.length) return base;
	const floor = Math.min(...done);
	const max = Math.max(1, Math.min(phase === 'deload' ? floor : floor + 1, REPS_ONLY_CAP[role]));
	return { min: Math.max(1, max - 2), max };
}
