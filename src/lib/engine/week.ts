/**
 * Week planner — decides WHICH day each session goes on (PLAN.md §9.3).
 *
 * Pure and deterministic: same inputs → same week. It places the lift sessions
 * and the bike rides for one 7-day window around fixed games, busy evenings and
 * the owner's check-ins, by enforcing the hard rules below and then scoring
 * every legal arrangement (the search space is tiny — 7 days).
 *
 * Hard rules (a placement that breaks one is never chosen):
 *  1. Nothing on a game day, a busy/unavailable day, a past day, or a day that
 *     already holds a completed session.
 *  2. Lifts: never the day before a game; never back-to-back with another lift.
 *  3. Lower-body lifts (legLoad 2): at least `lowerMinDaysBeforeGame` days before
 *     the next game, and not on a "sore legs" day.
 *  4. One session per day — cardio never shares a day with lifting.
 *  5. Intervals (and the LTHR test): not the day before or after a game (no two
 *     hard days in a row), not the day before a lower lift, not on a sore-legs
 *     day, at most `maxIntervalsPerWeek`, and games + intervals ≤ `hardDayCap`.
 *  6. Zone 2 rides can go on any remaining free day, including before a game.
 *
 * Scoring, most important first: place every lift; place every ride; spread lift
 * days (circular week, since weeks repeat); avoid lifting the day after a game;
 * keep lower days far from games on both sides; place the interval session if one
 * is allowed; avoid riding the day after a game; spread rides apart; earlier days
 * break ties.
 */
import { addDays, daysBetween, weekdayOf } from './dates.ts';

export interface PlannerConfig {
	lowerMinDaysBeforeGame: number;
	maxIntervalsPerWeek: number;
	hardDayCap: number;
}

export const PLANNER_DEFAULTS: PlannerConfig = {
	lowerMinDaysBeforeGame: 2,
	maxIntervalsPerWeek: 1,
	hardDayCap: 3
};

export interface LiftToPlace {
	id: number | string;
	legLoad: 0 | 1 | 2;
}

export interface LockedSession {
	date: string;
	kind: 'lift' | 'cardio';
	legLoad?: number;
	/** Intervals / LTHR test. */
	hard?: boolean;
}

export interface WeekInput {
	/** The 7 consecutive dates of the planning window. */
	dates: string[];
	/** Days before this date can't take new sessions (reflow mid-week). */
	openFrom?: string;
	/** Game dates. May include dates just outside the window (affects edge days). */
	games: string[];
	/** Busy evenings, "can't today", etc. */
	unavailable?: string[];
	/** Sore-legs days: no lower lift, no intervals. */
	noLower?: string[];
	/** Sessions already done this week (they occupy their day). */
	locked?: LockedSession[];
	lifts: LiftToPlace[];
	/** How many bike rides to place. */
	rides: number;
	/** Whether one of the rides may become the hard (interval/test) session. */
	intervalsAllowed: boolean;
	config?: Partial<PlannerConfig>;
}

export type Placement =
	| { date: string; kind: 'lift'; liftId: number | string }
	| { date: string; kind: 'ride'; hard: boolean };

export interface WeekPlan {
	placements: Placement[];
	unplacedLifts: (number | string)[];
	unplacedRides: number;
}

type Score = number[];

function better(a: Score, b: Score): boolean {
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		const x = a[i] ?? 0;
		const y = b[i] ?? 0;
		if (x !== y) return x > y;
	}
	return false;
}

function circDist(a: number, b: number): number {
	const d = Math.abs(a - b);
	return Math.min(d, 7 - d);
}

export function planWeek(input: WeekInput): WeekPlan {
	const cfg = { ...PLANNER_DEFAULTS, ...input.config };
	const games = new Set(input.games);
	const unavailable = new Set(input.unavailable ?? []);
	const noLower = new Set(input.noLower ?? []);
	const locked = input.locked ?? [];
	const lockedDates = new Set(locked.map((l) => l.date));
	const lockedLifts = locked.filter((l) => l.kind === 'lift');
	const lockedHard = locked.filter((l) => l.kind === 'cardio' && l.hard).length;
	const openFrom = input.openFrom ?? input.dates[0];

	const isGame = (d: string) => games.has(d);
	const dayBeforeGame = (d: string) => isGame(addDays(d, 1));
	const dayAfterGame = (d: string) => isGame(addDays(d, -1));
	const daysToNextGame = (d: string) => {
		for (let i = 1; i <= 7; i++) if (isGame(addDays(d, i))) return i;
		return 8;
	};
	const daysSincePrevGame = (d: string) => {
		for (let i = 1; i <= 7; i++) if (isGame(addDays(d, -i))) return i;
		return 8;
	};
	const gamesInWeek = input.dates.filter(isGame).length;

	// Days that can take any new session at all.
	const free = input.dates.filter(
		(d) => d >= openFrom && !isGame(d) && !unavailable.has(d) && !lockedDates.has(d)
	);

	const liftOk = (d: string, lift: LiftToPlace) => {
		if (dayBeforeGame(d)) return false;
		if (lift.legLoad >= 2) {
			if (noLower.has(d)) return false;
			if (daysToNextGame(d) < cfg.lowerMinDaysBeforeGame) return false;
		}
		return true;
	};

	// Order lifts heaviest-legs first so ties resolve the same way every time.
	const lifts = [...input.lifts].sort((a, b) => b.legLoad - a.legLoad);

	let best: { score: Score; placements: Placement[]; unplacedLifts: (number | string)[]; unplacedRides: number } | null =
		null;

	const assign = new Array<string | null>(lifts.length).fill(null);

	const evaluateLifts = () => {
		const liftDays = new Map<string, LiftToPlace>();
		assign.forEach((d, i) => {
			if (d) liftDays.set(d, lifts[i]);
		});
		const allLiftDates = [...liftDays.keys(), ...lockedLifts.map((l) => l.date)];

		// Lower-lift dates (placed + locked) — intervals can't sit the day before one.
		const lowerDates = new Set<string>([
			...[...liftDays.entries()].filter(([, l]) => l.legLoad >= 2).map(([d]) => d),
			...lockedLifts.filter((l) => (l.legLoad ?? 0) >= 2).map((l) => l.date)
		]);

		const rideCandidates = free.filter((d) => !liftDays.has(d));
		const want = Math.min(input.rides, rideCandidates.length);

		const hardOk = (d: string) =>
			!dayBeforeGame(d) &&
			!dayAfterGame(d) &&
			!lowerDates.has(addDays(d, 1)) &&
			!noLower.has(d) &&
			lockedHard < cfg.maxIntervalsPerWeek &&
			gamesInWeek + lockedHard + 1 <= cfg.hardDayCap;

		// Every subset of `want` ride days, with at most one marked hard.
		for (const rideDays of combinations(rideCandidates, want)) {
			const hardOptions: (string | null)[] = [null];
			if (input.intervalsAllowed) for (const d of rideDays) if (hardOk(d)) hardOptions.push(d);
			for (const hardDay of hardOptions) {
				// No two hard cardio days in a row (locked hard sessions included).
				if (hardDay && locked.some((l) => l.hard && Math.abs(daysBetween(l.date, hardDay)) === 1)) continue;

				// --- score ---
				const wds = allLiftDates.map(weekdayOf);
				let minGap = 7;
				for (let i = 0; i < wds.length; i++)
					for (let j = i + 1; j < wds.length; j++) minGap = Math.min(minGap, circDist(wds[i], wds[j]));
				let lowerRoom = 0;
				for (const [d, l] of liftDays)
					if (l.legLoad >= 2) lowerRoom += Math.min(daysToNextGame(d), daysSincePrevGame(d), 4);
				const liftAfterGame = [...liftDays.keys()].filter(dayAfterGame).length;
				const rideAfterGame = rideDays.filter(dayAfterGame).length;
				let rideSpread = 7;
				const rwd = rideDays.map(weekdayOf);
				for (let i = 0; i < rwd.length; i++)
					for (let j = i + 1; j < rwd.length; j++) rideSpread = Math.min(rideSpread, circDist(rwd[i], rwd[j]));
				const earliness = -[...liftDays.keys(), ...rideDays].reduce((s, d) => s + daysBetween(input.dates[0], d), 0);

				// Avoiding the day after a game ranks above fine-tuning the lower day:
				// it keeps lift days stable from week to week instead of reshuffling
				// whenever one game appears or disappears.
				const score: Score = [
					liftDays.size,
					rideDays.length,
					minGap,
					-liftAfterGame,
					lowerRoom,
					hardDay ? 1 : 0,
					-rideAfterGame,
					rideSpread,
					earliness
				];
				if (!best || better(score, best.score)) {
					const placements: Placement[] = [
						...[...liftDays.entries()].map(([date, l]) => ({ date, kind: 'lift' as const, liftId: l.id })),
						...rideDays.map((date) => ({ date, kind: 'ride' as const, hard: date === hardDay }))
					].sort((a, b) => a.date.localeCompare(b.date));
					best = {
						score,
						placements,
						unplacedLifts: lifts.filter((_, i) => !assign[i]).map((l) => l.id),
						unplacedRides: input.rides - rideDays.length
					};
				}
			}
		}
	};

	// Depth-first over lifts: each goes on a legal free day or stays unplaced.
	const used = new Set<string>();
	const recurse = (i: number) => {
		if (i === lifts.length) {
			evaluateLifts();
			return;
		}
		for (const d of free) {
			if (used.has(d) || !liftOk(d, lifts[i])) continue;
			// No back-to-back lifts (placed or locked).
			const prev = addDays(d, -1);
			const next = addDays(d, 1);
			if (used.has(prev) || used.has(next)) continue;
			if (lockedLifts.some((l) => l.date === prev || l.date === next)) continue;
			used.add(d);
			assign[i] = d;
			recurse(i + 1);
			used.delete(d);
			assign[i] = null;
		}
		assign[i] = null;
		recurse(i + 1); // leave this lift unplaced
	};
	recurse(0);

	const b = best as WeekPlan | null;
	return b
		? { placements: b.placements, unplacedLifts: b.unplacedLifts, unplacedRides: b.unplacedRides }
		: { placements: [], unplacedLifts: lifts.map((l) => l.id), unplacedRides: input.rides };
}

function combinations<T>(arr: T[], k: number): T[][] {
	if (k <= 0) return [[]];
	if (k > arr.length) return [];
	const out: T[][] = [];
	const rec = (start: number, acc: T[]) => {
		if (acc.length === k) {
			out.push([...acc]);
			return;
		}
		for (let i = start; i < arr.length; i++) {
			acc.push(arr[i]);
			rec(i + 1, acc);
			acc.pop();
		}
	};
	rec(0, []);
	return out;
}
