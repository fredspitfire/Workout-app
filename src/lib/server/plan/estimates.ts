/**
 * Each lift's strength estimate (engine/strength.ts): the stored one, updated
 * after every workout, or for a lift never done in the app, one seeded from its
 * logged history (JEFIT imports included).
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { and, eq, lt } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { estimateFromHistory, type Estimate, type WorkingSet } from '../../engine/index.ts';

type DB = LibSQLDatabase<typeof schema>;
type SetRow = { exerciseId: number; date: string; weight: number; reps: number };

function bySession(rows: SetRow[]): Map<number, { date: string; sets: WorkingSet[] }[]> {
	const out = new Map<number, Map<string, WorkingSet[]>>();
	for (const r of rows) {
		const days = out.get(r.exerciseId) ?? new Map<string, WorkingSet[]>();
		out.set(r.exerciseId, days);
		days.set(r.date, [...(days.get(r.date) ?? []), { weight: r.weight, reps: r.reps }]);
	}
	return new Map([...out].map(([id, days]) => [id, [...days].map(([date, sets]) => ({ date, sets }))]));
}

const setCols = {
	exerciseId: schema.loggedSets.exerciseId,
	date: schema.loggedSets.date,
	weight: schema.loggedSets.weight,
	reps: schema.loggedSets.reps
};

/** Every lift's estimate (before time off is taken off, with its date). */
export async function loadEstimates(db: DB): Promise<Map<number, Estimate>> {
	const states = await db.select().from(schema.exerciseState);
	const history = bySession(await db.select(setCols).from(schema.loggedSets));
	const out = new Map<number, Estimate>();
	for (const [id, sessions] of history) {
		const e = estimateFromHistory(sessions);
		if (e) out.set(id, e);
	}
	for (const s of states) if (s.estimate && s.estimateAt) out.set(s.exerciseId, { value: s.estimate, at: s.estimateAt });
	return out;
}

/** One lift's estimate from before `date`: stored, else from history before that day. */
export async function estimateBefore(db: DB, exerciseId: number, date: string): Promise<Estimate | null> {
	const [s] = await db.select().from(schema.exerciseState).where(eq(schema.exerciseState.exerciseId, exerciseId));
	if (s?.estimate && s.estimateAt && s.estimateAt < date) return { value: s.estimate, at: s.estimateAt };
	const rows = await db
		.select(setCols)
		.from(schema.loggedSets)
		.where(and(eq(schema.loggedSets.exerciseId, exerciseId), lt(schema.loggedSets.date, date)));
	return estimateFromHistory(bySession(rows).get(exerciseId) ?? []);
}
