/**
 * End-to-end over the real server modules: migrate an in-memory database, seed a
 * profile like the owner's, generate a week, then reflow / check in / log rides /
 * auto-advance. AI is off (no key), so exercise picks are deterministic.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { eq } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { testDb, type TestDb } from '../../../test/db.ts';
import { generatePlan, reflowWeek, ensureCurrentWeek } from './generatePlan.ts';
import { applyCheckin } from './checkin.ts';
import { logRide, getCardioState, rideView } from '../cardio/rides.ts';

type DB = LibSQLDatabase<typeof schema>;
let t: TestDb;
let db: DB;

// Monday 2026-11-30 at noon local time.
const MON = new Date('2026-11-30T12:00:00');
const at = (iso: string) => new Date(iso + 'T12:00:00');

const GROUPS: [string, string, boolean][] = [
	['Bench Press', 'horiz_press', true],
	['Barbell Row', 'horiz_pull', true],
	['Overhead Press', 'vert_press', true],
	['Pull-up', 'vert_pull', true],
	['Lateral Raise', 'lateral_raise', false],
	['Curl', 'biceps_curl', false],
	['Triceps Pushdown', 'triceps_ext', false],
	['Back Squat', 'squat', true],
	['Romanian Deadlift', 'hinge', true],
	['Leg Extension', 'leg_ext', false],
	['Leg Curl', 'leg_curl', false],
	['Calf Raise', 'calf', false],
	['Plank', 'core', false]
];

beforeEach(async () => {
	t = await testDb();
	db = t.db;
	await db.insert(schema.profile).values({
		id: 1,
		currentGoal: 'hockey',
		splitType: 'upper_lower',
		sessionsPerWeek: 2,
		timeBudgetMin: 60,
		ridesPerWeek: 2,
		age: 36
	});
	await db.insert(schema.equipment).values({ name: 'Barbell', type: 'barbell', available: true });
	await db.insert(schema.exercises).values(
		GROUPS.map(([name, group, compound]) => ({
			name,
			primaryMuscle: 'x',
			equipmentType: 'barbell',
			isCompound: compound,
			substitutionGroup: group
		}))
	);
	// Sunday is the fixed weekly game; Thursday's comes from the calendar.
	await db.insert(schema.recurringCommitments).values({ label: 'Hockey', weekday: 0 });
	await db.insert(schema.datedEvents).values({ label: 'Hockey St-Liboire', date: '2026-12-03', source: 'calendar' });
});
afterEach(() => t.close());

async function week() {
	const s = await db.select().from(schema.plannedSessions);
	const c = await db.select().from(schema.plannedCardio);
	return s
		.map((x) => ({
			id: x.id,
			date: x.date,
			kind: x.kind,
			status: x.status,
			what: x.kind === 'lift' ? x.template : c.find((k) => k.sessionId === x.id)?.kind
		}))
		.sort((a, b) => a.date.localeCompare(b.date));
}

describe('plan integration', () => {
	it('generates the owner’s standard week', async () => {
		await generatePlan(db, MON);
		const w = await week();
		expect(w.filter((x) => x.status === 'planned').map((x) => [x.date, x.what])).toEqual([
			['2026-12-01', 'Lower'],
			['2026-12-02', 'z2'],
			['2026-12-04', 'Upper'],
			['2026-12-05', 'z2']
		]);
		const [block] = await db.select().from(schema.blocks);
		expect(block.weekStartDate).toBe('2026-11-30');
		// Exercises were created for the lift days.
		expect((await db.select().from(schema.plannedExercises)).length).toBeGreaterThan(4);
	});

	it('reflows around a new busy evening without touching completed sessions', async () => {
		await generatePlan(db, MON);
		// Tuesday's lower is done; then Friday becomes busy.
		const lower = (await week()).find((x) => x.what === 'Lower')!;
		await db.update(schema.plannedSessions).set({ status: 'completed' }).where(eq(schema.plannedSessions.id, lower.id));
		await db.insert(schema.busyBlocks).values({ date: '2026-12-04', startMinute: 1140, endMinute: 1320, label: 'Dinner', calendar: 'c' });
		const moves = await reflowWeek(db, at('2026-12-02'));
		const w = await week();
		expect(w.find((x) => x.id === lower.id)?.date).toBe('2026-12-01'); // untouched
		expect(w.some((x) => x.date === '2026-12-04' && x.status === 'planned')).toBe(false);
		expect(moves.length).toBeGreaterThan(0);
		// Nothing planned in the past.
		for (const x of w) if (x.status === 'planned') expect(x.date >= '2026-12-02').toBe(true);
	});

	it('Can’t today moves the session and blocks that day', async () => {
		await generatePlan(db, MON);
		const wedRide = (await week()).find((x) => x.date === '2026-12-02')!;
		const r = await applyCheckin(db, wedRide.id, 'skip', { now: at('2026-12-02') });
		expect(r.ok).toBe(true);
		const w = await week();
		expect(w.some((x) => x.date === '2026-12-02' && x.status === 'planned')).toBe(false);
		// Moved to another day, or dropped for the week when nothing fits (the phase extends).
		const ride = w.find((x) => x.id === wedRide.id)!;
		expect(ride.status === 'skipped' || ride.date !== '2026-12-02').toBe(true);
		expect(r.summary).toMatch(/moved to|doesn't fit/);
	});

	it('Tired shortens the ride (stored plan untouched)', async () => {
		await generatePlan(db, MON);
		const ride = (await week()).find((x) => x.date === '2026-12-02')!;
		await applyCheckin(db, ride.id, 'tired');
		const [s] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.id, ride.id));
		const [profile] = await db.select().from(schema.profile);
		const v = await rideView(db, s, profile);
		expect(v!.base.minutes).toBe(30);
		expect(v!.rx.minutes).toBe(25);
		expect(v!.rx.targetLabel).toBe('HR 130–143');
	});

	it('logs a manual ride, completes the session and counts toward progression', async () => {
		await generatePlan(db, MON);
		const ride = (await week()).find((x) => x.date === '2026-12-02')!;
		const res = await logRide(db, { sessionId: ride.id, durationS: 31 * 60, avgHr: 136, secondHalfAvgHr: 137, rpe: 3, source: 'manual' });
		expect(res).not.toBeNull();
		const [s] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.id, ride.id));
		expect(s.status).toBe('completed');
		const [logged] = await db.select().from(schema.loggedCardio);
		expect(logged.kind).toBe('z2');
		expect(logged.drift).toBeCloseTo(1.5, 1);
		expect((await getCardioState(db)).z2Streak).toBe(1);
	});

	it('a Wahoo workout is imported only once', async () => {
		await generatePlan(db, MON);
		const ride = (await week()).find((x) => x.date === '2026-12-02')!;
		const input = { sessionId: ride.id, durationS: 1800, source: 'wahoo' as const, externalId: 'w-123', rpe: 3, avgHr: 135 };
		expect(await logRide(db, input)).not.toBeNull();
		expect(await logRide(db, input)).toBeNull();
		expect((await db.select().from(schema.loggedCardio)).length).toBe(1);
	});

	it('auto-advances when the week is over, extending the phase if lifts were missed', async () => {
		await generatePlan(db, MON);
		expect(await ensureCurrentWeek(db, at('2026-12-03'))).toBeNull(); // mid-week: nothing
		const r = await ensureCurrentWeek(db, at('2026-12-07'));
		expect(r?.kind).toBe('extended'); // no lifts done → On-Ramp again
		const [block] = await db.select().from(schema.blocks);
		expect(block.currentPhase).toBe('onramp');
		expect(block.weekStartDate).toBe('2026-12-07');
	});

	it('advances the phase when both lifts were done', async () => {
		await generatePlan(db, MON);
		for (const x of (await week()).filter((x) => x.kind === 'lift'))
			await db.update(schema.plannedSessions).set({ status: 'completed' }).where(eq(schema.plannedSessions.id, x.id));
		const r = await ensureCurrentWeek(db, at('2026-12-07'));
		expect(r?.kind).toBe('advanced');
		expect(r?.phase).toBe('accumulation');
	});
});
