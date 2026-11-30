/**
 * Recovery map (owner-requested 2026-11-30): a rough estimate of how recovered
 * each muscle group is from recent hard sets, hockey games and rides.
 *
 * Model (practitioner convention, not a measurement): every load fades out in a
 * straight line over the muscle's recovery window, 72 h for big muscles and
 * 48 h for small ones. About 10 hard sets on one muscle (a hard session) is
 * "fully fatigued". A sore or tired check-in in the last day scales everything
 * up a little. Display only: the engine never reads it.
 */
import { MUSCLES, type Muscle } from './progress.ts';

export interface Load {
	/** epoch ms the work ended */
	at: number;
	muscle: Muscle;
	/** hard-set equivalents */
	sets: number;
}

const BIG: Muscle[] = ['Quads', 'Hamstrings', 'Glutes', 'Back', 'Chest'];
export const windowHours = (m: Muscle): number => (BIG.includes(m) ? 72 : 48);
const CAP = 10;
const READY = 0.8; // "ready" once 80% recovered
const H = 3_600_000;

/** A hockey game in hard-set equivalents. */
export const GAME_LOAD: Partial<Record<Muscle, number>> = { Quads: 5, Glutes: 4, Hamstrings: 3, Calves: 2, Abs: 2, Back: 1 };

/** A ride: per 30 minutes, doubled for interval work. */
export function rideLoad(minutes: number, hard: boolean): Partial<Record<Muscle, number>> {
	const k = (minutes / 30) * (hard ? 2 : 1);
	return { Quads: k, Glutes: k / 2 };
}

function fatigue(loads: Load[], m: Muscle, t: number): number {
	const w = windowHours(m) * H;
	let f = 0;
	for (const l of loads) if (l.muscle === m && l.at <= t) f += l.sets * Math.max(0, 1 - (t - l.at) / w);
	return f;
}

export interface MuscleRecovery {
	muscle: Muscle;
	/** 0–100 */
	pct: number;
	/** hours until 80% recovered (0 when already there) */
	readyInH: number;
}

export function recoveryMap(loads: Load[], now: number, boost = 1): MuscleRecovery[] {
	return MUSCLES.map((muscle) => {
		const at = (t: number) => Math.max(0, 1 - (fatigue(loads, muscle, t) * boost) / CAP);
		const pct = Math.round(at(now) * 100);
		let readyInH = 0;
		while (at(now + readyInH * H) < READY && readyInH < windowHours(muscle)) readyInH++;
		return { muscle, pct, readyInH };
	});
}

/** Check-in multiplier: a sore or tired check-in in the last day. */
export function checkinBoost(level: string | null | undefined): number {
	return level === 'sore' ? 1.3 : level === 'tired' ? 1.15 : 1;
}
