/**
 * Weights from strength estimates, time off, and the fresh block after a break,
 * over a real (in-memory) database.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { eq } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { testDb, type TestDb } from '../../../test/db.ts';
import { generatePlan, advanceWeek } from './generatePlan.ts';

type DB = LibSQLDatabase<typeof schema>;
let t: TestDb;
let db: DB;

beforeEach(async () => {
	t = await testDb();
	db = t.db;
	await db.insert(schema.profile).values({ id: 1, currentGoal: 'hockey', splitType: 'upper_lower', sessionsPerWeek: 2, timeBudgetMin: 60, ridesPerWeek: 0 });
	await db.insert(schema.equipment).values({ name: 'Barbell', type: 'barbell', available: true });
	await db.insert(schema.exercises).values([
		{ name: 'Barbell Squat', primaryMuscle: 'legs', equipmentType: 'barbell', isCompound: true, substitutionGroup: 'squat' },
		{ name: 'Barbell Bench Press', primaryMuscle: 'chest', equipmentType: 'barbell', isCompound: true, substitutionGroup: 'horiz_press' }
	]);
});
afterEach(() => t.close());

const idOf = async (name: string) => (await db.select().from(schema.exercises).where(eq(schema.exercises.name, name)))[0].id;

async function weightOf(name: string) {
	const id = await idOf(name);
	const [r] = await db.select().from(schema.plannedExercises).where(eq(schema.plannedExercises.exerciseId, id));
	return r?.topWeight;
}

describe('weights from the strength estimate', () => {
	it('takes time off into account', async () => {
		const squat = await idOf('Barbell Squat');
		const bench = await idOf('Barbell Bench Press');
		await db.insert(schema.loggedSets).values([
			{ exerciseId: squat, date: '2026-11-28', setIndex: 0, weight: 140, reps: 6 }, // fresh
			{ exerciseId: bench, date: '2026-01-12', setIndex: 0, weight: 165, reps: 5 }, // an older period
			{ exerciseId: bench, date: '2026-04-19', setIndex: 0, weight: 135, reps: 5 } // last time, 7½ months ago
		]);
		await generatePlan(db, new Date('2026-12-01T12:00:00'));
		// On-Ramp 5–8 reps with 3 in reserve: 11 to failure ≈ 73%.
		expect(await weightOf('Barbell Squat')).toBe(125); // 168 × 0.732 = 123
		expect(await weightOf('Barbell Bench Press')).toBe(100); // 157.5 × 0.85 × 0.732 = 98
	});

	it('starts a fresh block after more than 4 weeks without lifting', async () => {
		const squat = await idOf('Barbell Squat');
		await db.insert(schema.loggedSets).values({ exerciseId: squat, date: '2026-10-01', setIndex: 0, weight: 140, reps: 6 });
		await generatePlan(db, new Date('2026-10-03T12:00:00'));
		await db.update(schema.blocks).set({ currentPhase: 'intensification' });
		const res = await advanceWeek(db, new Date('2026-11-14T12:00:00'));
		expect(res).toEqual({ kind: 'newblock', phase: 'onramp' });
		const [block] = await db.select().from(schema.blocks);
		expect(block.currentPhase).toBe('onramp');
	});
});

describe('auto split', () => {
	it('plans as many lift days as fit, with the split to match', async () => {
		const { autoLiftDays } = await import('./generatePlan.ts');
		const week = { dates: ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'], games: ['2026-12-06'], unavailable: [], noLower: [] };
		expect(autoLiftDays(4, week, (n) => n <= 3)).toBe(3);
		expect(autoLiftDays(4, { ...week, games: ['2026-12-06', '2026-12-08', '2026-12-10'] }, () => true)).toBe(2); // heavy game week
		expect(autoLiftDays(4, week, () => false)).toBe(1);

		await db.update(schema.profile).set({ splitType: 'auto', sessionsPerWeek: 3 });
		await generatePlan(db, new Date('2026-12-05T12:00:00'));
		const lifts = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.kind, 'lift'));
		expect(lifts.map((s) => s.template).sort()).toEqual(['Full body A', 'Full body A', 'Full body B']);
		const [ph] = await db.select().from(schema.blockPhases).where(eq(schema.blockPhases.phase, 'onramp'));
		expect(ph.targetSessions).toBe(3);
	});
});

describe('reps-only lifts', () => {
	it('plans pull-ups with no weight, one rep past last time, and keeps up mid-week', async () => {
		const { refreshRepsOnly } = await import('./library.ts');
		await db.insert(schema.exercises).values({ name: 'Pull Ups', primaryMuscle: 'back', equipmentType: 'bodyweight', isCompound: true, defaultIncrement: 0, substitutionGroup: 'vert_pull' });
		const pull = await idOf('Pull Ups');
		await db.insert(schema.loggedSets).values([0, 1, 2].map((i) => ({ exerciseId: pull, date: '2026-11-28', setIndex: i, weight: 0, reps: 3 })));
		await generatePlan(db, new Date('2026-12-01T12:00:00'));
		const rows = await db.select().from(schema.plannedExercises).where(eq(schema.plannedExercises.exerciseId, pull));
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) expect([r.topWeight, r.repMin, r.repMax]).toEqual([0, 2, 4]);

		// A better day: the rest of the week's pull-ups aim one higher.
		await db.insert(schema.loggedSets).values([0, 1, 2].map((i) => ({ exerciseId: pull, date: '2026-12-01', setIndex: i, weight: 0, reps: 4 })));
		await db.update(schema.plannedExercises).set({ topWeight: 10 }).where(eq(schema.plannedExercises.exerciseId, pull));
		await refreshRepsOnly(db);
		for (const r of await db.select().from(schema.plannedExercises).where(eq(schema.plannedExercises.exerciseId, pull)))
			expect([r.topWeight, r.repMax]).toEqual([0, 5]);
	});
});
