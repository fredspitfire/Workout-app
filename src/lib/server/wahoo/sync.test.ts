import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Encoder, Profile } from '@garmin/fitsdk';
import { eq } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import * as schema from '../db/schema.ts';
import { testDb, type TestDb } from '../../../test/db.ts';
import { generatePlan } from '../plan/generatePlan.ts';
import { syncWahoo, alignToTimer, removeNonRides } from './sync.ts';
import type { WahooApi } from './client.ts';

let t: TestDb;
let db: LibSQLDatabase<typeof schema>;

/** A Zone 2 ride: 32 min at a steady ~136 bpm, starting at `start`. */
function rideFit(start: Date, minutes = 32): Uint8Array {
	const enc = new Encoder();
	enc.onMesg(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'development', product: 0, timeCreated: start, serialNumber: 1 } as never);
	for (let i = 0; i <= minutes * 60; i++) enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(start.getTime() + i * 1000), heartRate: 135 + (i % 3) } as never);
	return enc.close();
}

function fakeApi(workouts: { id: number; starts: string; name?: string }[], fit: Uint8Array): WahooApi & { calls: string[] } {
	const calls: string[] = [];
	return {
		calls,
		async listWorkouts() {
			calls.push('list');
			return workouts;
		},
		async summary(id) {
			calls.push(`summary:${id}`);
			return { duration_active_accum: '1920', heart_rate_avg: '136', file: { url: `https://cdn/${id}.fit` } };
		},
		async download() {
			calls.push('download');
			return fit;
		}
	};
}

beforeEach(async () => {
	t = await testDb();
	db = t.db;
	await db.insert(schema.profile).values({ id: 1, currentGoal: 'hockey', splitType: 'upper_lower', sessionsPerWeek: 2, ridesPerWeek: 2, age: 36 });
	await db.insert(schema.recurringCommitments).values({ label: 'Hockey', weekday: 0 });
	await db.insert(schema.datedEvents).values({ label: 'Hockey', date: '2026-12-03', source: 'calendar' });
	await generatePlan(db, new Date('2026-11-30T12:00:00'));
});
afterEach(() => t.close());

describe('syncWahoo', () => {
	// Wednesday 2026-12-02, 20:05 local (01:05Z next day) — the planned Zone 2 ride.
	const start = new Date('2026-12-02T20:05:00');

	it('imports a Wahoo ride, matches the planned ride, and analyses the HR stream', async () => {
		const api = fakeApi([{ id: 555, starts: start.toISOString() }], rideFit(start));
		const r = await syncWahoo(db, api, new Date('2026-12-02T22:00:00'));
		expect(r.error).toBeUndefined();
		expect(r.imported).toBe(1);

		const [logged] = await db.select().from(schema.loggedCardio);
		expect(logged.externalId).toBe('wahoo:555');
		expect(logged.kind).toBe('z2');
		expect(logged.source).toBe('wahoo');
		expect(logged.avgHr).toBe(136);
		expect(Math.abs(logged.drift ?? 99)).toBeLessThan(1);
		const tiz = JSON.parse(logged.timeInZones!);
		expect(tiz.z2).toBeGreaterThan(30 * 60); // zones 130–143 for age 36

		const [s] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.id, logged.sessionId!));
		expect(s.status).toBe('completed');
		expect(s.date).toBe('2026-12-02');
	});

	it('never imports the same workout twice', async () => {
		const api = fakeApi([{ id: 555, starts: start.toISOString() }], rideFit(start));
		await syncWahoo(db, api, new Date('2026-12-02T22:00:00'));
		const again = await syncWahoo(db, api, new Date('2026-12-02T22:30:00'));
		expect(again.imported).toBe(0);
		expect(api.calls.filter((c) => c.startsWith('summary'))).toHaveLength(1);
	});

	it('keeps a workout with no planned ride as “other” (no progression)', async () => {
		const mon = new Date('2026-11-30T19:00:00'); // Monday: no ride planned
		const api = fakeApi([{ id: 777, starts: mon.toISOString() }], rideFit(mon, 20));
		await syncWahoo(db, api, new Date('2026-11-30T22:00:00'));
		const [logged] = await db.select().from(schema.loggedCardio);
		expect(logged.kind).toBe('other');
		expect(logged.sessionId).toBeNull();
	});

	it('files strength sessions as lift heart rate, not rides, and cleans up old ones', async () => {
		const api = fakeApi([{ id: 888, starts: start.toISOString(), name: 'Strength ' }], rideFit(start));
		await syncWahoo(db, api, new Date('2026-12-02T22:00:00'));
		expect(await db.select().from(schema.loggedCardio)).toHaveLength(0);
		const [hr] = await db.select().from(schema.liftHr);
		expect(hr).toMatchObject({ date: '2026-12-02', externalId: 'wahoo:888', note: 'Strength' });
		expect(hr.avgHr).toBeGreaterThan(0);
		expect(hr.maxHr).toBeGreaterThanOrEqual(hr.avgHr!);
		// a second sync doesn't add it again
		await syncWahoo(db, api, new Date('2026-12-02T22:30:00'));
		expect(await db.select().from(schema.liftHr)).toHaveLength(1);
		await db.insert(schema.loggedCardio).values([
			{ date: '2025-01-01', durationS: 600, source: 'wahoo', externalId: 'wahoo:1', note: 'Strength ', kind: 'other' },
			{ date: '2025-01-02', durationS: 600, source: 'wahoo', externalId: 'wahoo:2', note: 'Indoor Cycling', kind: 'other' }
		] as never);
		expect(await removeNonRides(db)).toBe(1);
		expect((await db.select().from(schema.loggedCardio)).map((r) => r.note)).toEqual(['Indoor Cycling']);
	});

	it('records an API failure without throwing', async () => {
		const api: WahooApi = {
			listWorkouts: async () => {
				throw new Error('Wahoo down');
			},
			summary: async () => null,
			download: async () => new Uint8Array()
		};
		const r = await syncWahoo(db, api);
		expect(r.error).toMatch(/Wahoo down/);
		const [p] = await db.select().from(schema.profile);
		expect(p.lastWahooError).toMatch(/Wahoo down/);
	});
});

describe('alignToTimer', () => {
	it('shifts the HR stream so t=0 is when the timer started', () => {
		const fitStart = new Date('2026-12-02T20:00:00Z');
		const samples = [0, 30, 60, 90].map((t) => ({ t, bpm: 130 }));
		const aligned = alignToTimer(samples, fitStart, fitStart.getTime() + 30_000);
		expect(aligned.map((s) => s.t)).toEqual([0, 30, 60]);
		expect(alignToTimer(samples, fitStart, null)).toEqual(samples);
		// Implausible offset (> 30 min) → keep the recording's clock.
		expect(alignToTimer(samples, fitStart, fitStart.getTime() + 3_600_000)).toEqual(samples);
	});
});
