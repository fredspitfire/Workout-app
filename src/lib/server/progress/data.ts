/**
 * Progress data (owner-requested 2026-11-30): reads logged sets, rides, games
 * and body weight, and shapes them for the Progress pages with the pure maths
 * in $lib/progress. Display only: the engine never reads any of this.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { and, asc, desc, eq, gte, lte, ne } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { addDays, localIso, weekdayOf } from '../../engine/dates.ts';
import { recoveryMap, rideLoad, checkinBoost, GAME_LOAD, type Load } from '../../recovery.ts';
import { currentWeekStart } from '../plan/generatePlan.ts';
import {
	MUSCLES,
	isCardioName,
	muscleOf,
	setsByMuscle,
	summarizeLifts,
	periodRange,
	type Lift,
	type Muscle,
	type PrKind,
	type SetRow
} from '../../progress.ts';

type DB = LibSQLDatabase<typeof schema>;

/** Every logged set with its exercise's name and stored muscle. */
export async function loadSetRows(db: DB): Promise<SetRow[]> {
	return db
		.select({
			date: schema.loggedSets.date,
			exerciseId: schema.loggedSets.exerciseId,
			name: schema.exercises.name,
			primary: schema.exercises.primaryMuscle,
			weight: schema.loggedSets.weight,
			reps: schema.loggedSets.reps
		})
		.from(schema.loggedSets)
		.innerJoin(schema.exercises, eq(schema.exercises.id, schema.loggedSets.exerciseId))
		.orderBy(asc(schema.loggedSets.date), asc(schema.loggedSets.setIndex));
}

/** Lift, ride and game days, for the calendar and streaks. */
export async function activityDays(db: DB, rows: SetRow[]) {
	const lift = new Set<string>();
	const ride = new Set<string>();
	for (const r of rows) (isCardioName(r.name) ? ride : lift).add(r.date);
	for (const h of await db.select({ date: schema.liftHr.date }).from(schema.liftHr)) lift.add(h.date);
	for (const c of await db.select({ date: schema.loggedCardio.date }).from(schema.loggedCardio)) ride.add(c.date);
	const game = new Set(
		(await db.select({ date: schema.datedEvents.date }).from(schema.datedEvents).where(eq(schema.datedEvents.type, 'game'))).map((g) => g.date)
	);
	return { lift, ride, game };
}

export interface MuscleWeek {
	from: string;
	to: string;
	rows: { muscle: Muscle; done: number; planned: number }[];
	/** muscle groups with nothing planned or done this week */
	untouched: Muscle[];
}

/**
 * Sets per muscle for the current plan week: done (logged) against planned
 * (the engine's prescription). Without an active block, the last 7 days.
 */
export async function muscleWeek(db: DB, rows: SetRow[], today: string): Promise<MuscleWeek> {
	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));
	const from = block ? await currentWeekStart(db, block) : addDays(today, -6);
	const to = addDays(from, 6);
	const done = setsByMuscle(rows, from, to);
	const planned: Partial<Record<Muscle, number>> = {};
	if (block) {
		const pe = await db
			.select({ sets: schema.plannedExercises.sets, name: schema.exercises.name, primary: schema.exercises.primaryMuscle })
			.from(schema.plannedExercises)
			.innerJoin(schema.plannedSessions, eq(schema.plannedSessions.id, schema.plannedExercises.sessionId))
			.innerJoin(schema.exercises, eq(schema.exercises.id, schema.plannedExercises.exerciseId))
			.where(
				and(
					eq(schema.plannedSessions.blockId, block.id),
					gte(schema.plannedSessions.date, from),
					lte(schema.plannedSessions.date, to),
					eq(schema.plannedSessions.kind, 'lift'),
					ne(schema.plannedSessions.status, 'skipped')
				)
			);
		for (const p of pe) {
			const m = muscleOf(p.primary, p.name);
			if (m) planned[m] = (planned[m] ?? 0) + p.sets;
		}
	}
	const list = MUSCLES.map((muscle) => ({ muscle, done: done[muscle] ?? 0, planned: planned[muscle] ?? 0 }));
	return {
		from,
		to,
		rows: list.filter((r) => r.done || r.planned),
		untouched: list.filter((r) => !r.done && !r.planned).map((r) => r.muscle)
	};
}

export interface PrDay {
	date: string;
	id: number;
	name: string;
	kinds: PrKind[];
	/** the set to show: the 1RM set when that record fell, else the heaviest */
	set: { weight: number; reps: number };
	e1rm: number;
	bwReps: number;
	timed: boolean;
}

/** Sessions that set a record, newest first, optionally within dates. */
export function prDays(lifts: Map<string, Lift>, from = '0000', to = '9999'): PrDay[] {
	const out: PrDay[] = [];
	for (const l of lifts.values())
		for (const s of l.sessions)
			if (s.prs.length && s.date >= from && s.date <= to)
				out.push({ date: s.date, id: l.id, name: l.name, kinds: s.prs, set: s.prs.includes('e1rm') ? s.e1rmSet : s.top, e1rm: s.e1rm, bwReps: s.bwReps, timed: l.timed });
	return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name.localeCompare(b.name)));
}

/** One line per lift for the list on Progress. */
export function liftList(lifts: Map<string, Lift>) {
	return [...lifts.values()]
		.map((l) => {
			const last = l.sessions[l.sessions.length - 1];
			return {
				id: l.id,
				name: l.name,
				muscle: l.muscle,
				timed: l.timed,
				sessions: l.sessions.length,
				lastDate: last.date,
				e1rm: l.records.e1rm?.value ?? 0,
				bwReps: l.records.reps?.value ?? 0
			};
		})
		.sort((a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : b.sessions - a.sessions));
}

/** The lift an exercise id belongs to (spelling variants included). */
export function liftForId(lifts: Map<string, Lift>, id: number): Lift | undefined {
	for (const l of lifts.values()) if (l.ids.includes(id)) return l;
	return undefined;
}

// ---- month / year review --------------------------------------------------

interface Totals {
	liftDays: number;
	sets: number;
	volume: number;
	rides: number;
	rideMinutes: number;
	games: number;
}

async function totals(db: DB, rows: SetRow[], from: string, to: string, today: string): Promise<Totals> {
	const liftDays = new Set<string>();
	let sets = 0;
	let volume = 0;
	const cardioDays = new Map<string, number>(); // JEFIT cardio: seconds in reps
	for (const r of rows) {
		if (r.date < from || r.date > to) continue;
		if (isCardioName(r.name)) {
			cardioDays.set(r.date, (cardioDays.get(r.date) ?? 0) + (r.weight > 0 ? 0 : r.reps));
			continue;
		}
		liftDays.add(r.date);
		sets++;
		if (r.weight > 0) volume += r.weight * r.reps;
	}
	const rides = await db
		.select({ date: schema.loggedCardio.date, durationS: schema.loggedCardio.durationS })
		.from(schema.loggedCardio)
		.where(and(gte(schema.loggedCardio.date, from), lte(schema.loggedCardio.date, to)));
	for (const h of await db
		.select({ date: schema.liftHr.date })
		.from(schema.liftHr)
		.where(and(gte(schema.liftHr.date, from), lte(schema.liftHr.date, to))))
		liftDays.add(h.date);
	const games = await db
		.select({ date: schema.datedEvents.date })
		.from(schema.datedEvents)
		.where(and(eq(schema.datedEvents.type, 'game'), gte(schema.datedEvents.date, from), lte(schema.datedEvents.date, to < today ? to : today)));
	const rideSeconds = rides.reduce((t, r) => t + r.durationS, 0) + [...cardioDays.values()].reduce((t, s) => t + s, 0);
	return {
		liftDays: liftDays.size,
		sets,
		volume: Math.round(volume),
		rides: rides.length + cardioDays.size,
		rideMinutes: Math.round(rideSeconds / 60),
		games: games.length
	};
}

export async function review(db: DB, rows: SetRow[], lifts: Map<string, Lift>, p: string, today: string) {
	const range = periodRange(p)!;
	const { from, to } = range;
	const prevRange = periodRange(range.prev)!;
	const [now, before] = await Promise.all([totals(db, rows, from, to, today), totals(db, rows, prevRange.from, prevRange.to, today)]);

	// Top lifts by sets, with the best set.
	const perLift = new Map<string, { id: number; name: string; sets: number; best: { weight: number; reps: number } }>();
	for (const l of lifts.values())
		for (const s of l.sessions) {
			if (s.date < from || s.date > to) continue;
			const cur = perLift.get(l.key) ?? { id: l.id, name: l.name, sets: 0, best: { weight: 0, reps: 0 } };
			cur.sets += s.sets.length;
			if (s.top.weight > cur.best.weight || (s.top.weight === cur.best.weight && s.top.reps > cur.best.reps)) cur.best = s.top;
			perLift.set(l.key, cur);
		}
	const topLifts = [...perLift.values()].sort((a, b) => b.sets - a.sets).slice(0, 6);

	const muscles = setsByMuscle(rows, from, to);
	const muscleRows = MUSCLES.map((m) => ({ muscle: m, sets: muscles[m] ?? 0 }))
		.filter((m) => m.sets)
		.sort((a, b) => b.sets - a.sets);

	// Monthly bars for a year: lift days and rides per month.
	let months: { month: string; lift: number; ride: number }[] = [];
	if (range.kind === 'year') {
		months = Array.from({ length: 12 }, (_, i) => ({ month: `${p}-${String(i + 1).padStart(2, '0')}`, lift: 0, ride: 0 }));
		const seen = new Set<string>(); // one count per kind per day
		for (const r of rows) {
			if (r.date < from || r.date > to) continue;
			const kind = isCardioName(r.name) ? 'ride' : 'lift';
			if (seen.has(kind + r.date)) continue;
			seen.add(kind + r.date);
			months[Number(r.date.slice(5, 7)) - 1][kind]++;
		}
		for (const c of await db
			.select({ date: schema.loggedCardio.date })
			.from(schema.loggedCardio)
			.where(and(gte(schema.loggedCardio.date, from), lte(schema.loggedCardio.date, to))))
			months[Number(c.date.slice(5, 7)) - 1].ride++;
	}

	const weights = await db
		.select({ date: schema.bodyStats.date, value: schema.bodyStats.value })
		.from(schema.bodyStats)
		.where(and(eq(schema.bodyStats.metric, 'weight'), gte(schema.bodyStats.date, from), lte(schema.bodyStats.date, to)))
		.orderBy(asc(schema.bodyStats.date));
	const body =
		weights.length > 0
			? { first: weights[0], last: weights[weights.length - 1], change: Math.round((weights[weights.length - 1].value - weights[0].value) * 10) / 10 }
			: null;

	return {
		period: p,
		kind: range.kind,
		from,
		to,
		prev: range.prev,
		next: range.next,
		hasNext: range.next <= (range.kind === 'year' ? today.slice(0, 4) : today.slice(0, 7)),
		totals: now,
		before,
		prs: prDays(lifts, from, to),
		topLifts,
		muscles: muscleRows,
		months,
		body
	};
}

// ---- recovery map ----------------------------------------------------------

/** Local epoch ms for a date at a minute of the day (server runs in local time). */
const localAt = (date: string, minute: number) => new Date(`${date}T00:00:00`).getTime() + minute * 60_000;
const LIFT_END_MIN = 21 * 60; // imported sets have no time: assume an evening session

/** Recent sets, games and rides as recovery loads, plus a recent check-in. */
export async function recoveryNow(db: DB, now = Date.now()) {
	const today = localIso(new Date(now));
	const since = addDays(today, -4);
	const loads: Load[] = [];

	const sets = await db
		.select({
			date: schema.loggedSets.date,
			loggedAt: schema.loggedSets.loggedAt,
			source: schema.loggedSets.source,
			name: schema.exercises.name,
			primary: schema.exercises.primaryMuscle
		})
		.from(schema.loggedSets)
		.innerJoin(schema.exercises, eq(schema.exercises.id, schema.loggedSets.exerciseId))
		.where(gte(schema.loggedSets.date, since));
	for (const s of sets) {
		if (isCardioName(s.name)) continue;
		const m = muscleOf(s.primary, s.name);
		if (m) loads.push({ at: s.source === 'app' ? s.loggedAt : localAt(s.date, LIFT_END_MIN), muscle: m, sets: 1 });
	}

	// Hockey: dated games plus the fixed weekly ones.
	const gameAts: number[] = [];
	for (const g of await db.select().from(schema.datedEvents).where(and(eq(schema.datedEvents.type, 'game'), gte(schema.datedEvents.date, since))))
		gameAts.push(localAt(g.date, (g.startMinute ?? 19 * 60 + 45) + 75));
	const fixed = await db.select().from(schema.recurringCommitments);
	for (let d = since; d <= today; d = addDays(d, 1))
		for (const c of fixed)
			if (weekdayOf(d) === c.weekday) {
				const at = localAt(d, (c.startMinute ?? 19 * 60 + 45) + 75);
				if (!gameAts.some((x) => Math.abs(x - at) < 6 * 3_600_000)) gameAts.push(at); // same game, already counted
			}
	for (const at of gameAts) for (const [m, n] of Object.entries(GAME_LOAD)) loads.push({ at, muscle: m as Muscle, sets: n });

	for (const r of await db.select().from(schema.loggedCardio).where(gte(schema.loggedCardio.date, since))) {
		const at = r.startedAt ? r.startedAt + r.durationS * 1000 : localAt(r.date, 20 * 60);
		const hard = r.kind === 'intervals' || r.kind === 'shift' || r.kind === 'lthr_test';
		for (const [m, n] of Object.entries(rideLoad(r.durationS / 60, hard))) loads.push({ at, muscle: m as Muscle, sets: n });
	}

	const [checkin] = await db
		.select({ level: schema.checkins.level, createdAt: schema.checkins.createdAt })
		.from(schema.checkins)
		.where(gte(schema.checkins.createdAt, now - 24 * 3_600_000))
		.orderBy(desc(schema.checkins.createdAt))
		.limit(1);
	const boost = checkinBoost(checkin?.level);
	return { muscles: recoveryMap(loads, now, boost), checkin: boost > 1 ? checkin!.level : null };
}
