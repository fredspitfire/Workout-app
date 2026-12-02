/**
 * Home library, can't-do list, swaps and flat-set progression, over a real
 * (in-memory) database. AI is off, so exercise picks are deterministic.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { eq } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { testDb, type TestDb } from '../../../test/db.ts';
import { generatePlan, advanceWeek } from './generatePlan.ts';
import { classifyLifts, flattenRamps, replaceBlocked, setBlocked, swapPlanned, blockedIds } from './library.ts';

type DB = LibSQLDatabase<typeof schema>;
let t: TestDb;
let db: DB;
const MON = new Date('2026-11-30T12:00:00');

beforeEach(async () => {
	t = await testDb();
	db = t.db;
	await db.insert(schema.profile).values({ id: 1, currentGoal: 'hockey', splitType: 'upper_lower', sessionsPerWeek: 2, timeBudgetMin: 60, ridesPerWeek: 0 });
	await db.insert(schema.equipment).values([
		{ name: 'Barbell', type: 'barbell', available: true },
		{ name: 'Machines', type: 'machine', available: true }
	]);
	await db.insert(schema.exercises).values([
		{ name: 'Barbell Squat', primaryMuscle: 'legs', equipmentType: 'barbell', isCompound: true, substitutionGroup: 'squat' },
		{ name: 'Barbell Deadlift', primaryMuscle: 'back', equipmentType: 'barbell', isCompound: true, substitutionGroup: 'hinge' },
		{ name: 'Leg Extension', primaryMuscle: 'quads', equipmentType: 'machine', substitutionGroup: 'leg_ext', defaultIncrement: 10 },
		{ name: 'Lying Leg Curl', primaryMuscle: 'hamstrings', equipmentType: 'machine', substitutionGroup: 'leg_curl', defaultIncrement: 10 },
		{ name: 'Standing Calf Raise', primaryMuscle: 'calves', equipmentType: 'machine', substitutionGroup: 'calf', defaultIncrement: 10 },
		{ name: 'Hanging Leg Raise', primaryMuscle: 'core', equipmentType: 'bodyweight', substitutionGroup: 'core', defaultIncrement: 0 },
		// The owner's JEFIT lifts arrive untagged.
		{ name: 'Barbell Standing Calf Raise', primaryMuscle: 'unknown', equipmentType: 'unknown', source: 'jefit' },
		{ name: 'Hanging Knee Raise', primaryMuscle: 'unknown', equipmentType: 'unknown', source: 'jefit' },
		{ name: 'Dumbbell Bulgarian Split Squat', primaryMuscle: 'unknown', equipmentType: 'unknown', source: 'jefit' }
	]);
});
afterEach(() => t.close());

const idOf = async (name: string) => (await db.select().from(schema.exercises).where(eq(schema.exercises.name, name)))[0].id;

async function lower() {
	const [s] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.template, 'Lower'));
	const rows = await db
		.select({ id: schema.plannedExercises.id, name: schema.exercises.name, type: schema.plannedExercises.prescriptionType, sets: schema.plannedExercises.sets, topWeight: schema.plannedExercises.topWeight })
		.from(schema.plannedExercises)
		.innerJoin(schema.exercises, eq(schema.exercises.id, schema.plannedExercises.exerciseId))
		.where(eq(schema.plannedExercises.sessionId, s.id));
	return { session: s, rows };
}

describe('home library', () => {
	it('tags the owner’s JEFIT lifts so the planner can use them', async () => {
		expect(await classifyLifts(db)).toBe(3);
		const [calf] = await db.select().from(schema.exercises).where(eq(schema.exercises.name, 'Barbell Standing Calf Raise'));
		expect(calf).toMatchObject({ equipmentType: 'barbell', substitutionGroup: 'calf', isCompound: false });
		expect(await classifyLifts(db)).toBe(0); // idempotent
	});

	it('swaps can’t-do exercises out of the week for ones that can be done', async () => {
		await generatePlan(db, MON); // planned before the lifts were tagged, like the live plan
		await classifyLifts(db);
		const ids = await Promise.all(['Standing Calf Raise', 'Hanging Leg Raise'].map(idOf));
		await setBlocked(db, ids);
		const swaps = await replaceBlocked(db);
		expect(swaps).toEqual(expect.arrayContaining(['Standing Calf Raise → Barbell Standing Calf Raise', 'Hanging Leg Raise → Hanging Knee Raise']));
		const names = (await lower()).rows.map((r) => r.name);
		expect(names).not.toContain('Standing Calf Raise');
		expect(names).not.toContain('Hanging Leg Raise');
	});

	it('never plans a blocked exercise in a new block', async () => {
		await classifyLifts(db);
		await setBlocked(db, [await idOf('Standing Calf Raise')]);
		await generatePlan(db, MON);
		expect((await lower()).rows.map((r) => r.name)).toContain('Barbell Standing Calf Raise');
		expect([...(await blockedIds(db))]).toHaveLength(1);
	});

	it('refuses a swap to a blocked exercise', async () => {
		await classifyLifts(db);
		await generatePlan(db, MON);
		const calfRow = (await lower()).rows.find((r) => /calf/i.test(r.name))!;
		const blocked = await idOf('Dumbbell Bulgarian Split Squat');
		await setBlocked(db, [blocked]);
		expect(await swapPlanned(db, calfRow.id, blocked)).toBeNull();
	});
});

describe('flat sets', () => {
	it('plans main lifts as up to 3 flat sets', async () => {
		await generatePlan(db, MON);
		const squat = (await lower()).rows.find((r) => r.name === 'Barbell Squat')!;
		expect(squat).toMatchObject({ type: 'straight', sets: 3 });
	});

	it('turns an old ramped plan into flat sets', async () => {
		await generatePlan(db, MON);
		const { rows } = await lower();
		await db.update(schema.plannedExercises).set({ prescriptionType: 'ramp', sets: 5, perSetIncrement: 10 }).where(eq(schema.plannedExercises.id, rows[0].id));
		expect(await flattenRamps(db)).toBe(1);
		const [r] = await db.select().from(schema.plannedExercises).where(eq(schema.plannedExercises.id, rows[0].id));
		expect(r).toMatchObject({ prescriptionType: 'straight', sets: 3, perSetIncrement: null });
	});

	it('only climbs next week when the last workout earned it', async () => {
		await db.insert(schema.exerciseState).values({ exerciseId: await idOf('Barbell Squat'), currentTop: 155 });
		await generatePlan(db, MON);
		const [block] = await db.select().from(schema.blocks);
		const squatId = await idOf('Barbell Squat');
		const w1 = (await lower()).rows.find((r) => r.name === 'Barbell Squat')!.topWeight;
		expect(w1).toBe(140); // 155 × 0.9

		// Missed a rep: accumulation would schedule 150, but it holds at 140.
		await db.update(schema.exerciseState).set({ blockId: block.id, lastWeight: w1, lastVerdict: 'hold' }).where(eq(schema.exerciseState.exerciseId, squatId));
		await db.update(schema.plannedSessions).set({ status: 'completed' });
		await advanceWeek(db, new Date('2026-12-05T12:00:00'));
		expect((await lower()).rows.find((r) => r.name === 'Barbell Squat')!.topWeight).toBe(140);

		// All sets at the top: it climbs (the phase's 150 is above 140 + 5).
		await db.update(schema.exerciseState).set({ lastWeight: 140, lastVerdict: 'progress' }).where(eq(schema.exerciseState.exerciseId, squatId));
		await db.update(schema.plannedSessions).set({ status: 'completed' });
		await advanceWeek(db, new Date('2026-12-12T12:00:00'));
		expect((await lower()).rows.find((r) => r.name === 'Barbell Squat')!.topWeight).toBe(160); // intensification 155 × 1.03
	});
});
