import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Encoder, Profile } from '@garmin/fitsdk';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import * as schema from '../db/schema.ts';
import { testDb, type TestDb } from '../../../test/db.ts';
import { startHistoryImport, historyImportTick, getHistoryImport, PER_PAGE } from './history.ts';
import type { WahooHistoryApi, WahooWorkout } from './client.ts';

let t: TestDb;
let db: LibSQLDatabase<typeof schema>;

function fit(start: Date): Uint8Array {
	const enc = new Encoder();
	enc.onMesg(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'development', product: 0, timeCreated: start, serialNumber: 1 } as never);
	for (let i = 0; i <= 600; i++) enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(start.getTime() + i * 1000), heartRate: 125 } as never);
	return enc.close();
}

/** A fake Wahoo with `n` workouts, one per day going back from 2025-12-01. */
function fakeWahoo(n: number, opts: { failSummaryOnce429?: boolean } = {}) {
	const all: WahooWorkout[] = Array.from({ length: n }, (_, i) => ({
		id: 1000 + i,
		starts: new Date(Date.UTC(2025, 11, 1, 23, 0) - i * 86_400_000).toISOString()
	}));
	let failed = false;
	const calls = { list: 0, summary: 0 };
	const api: WahooHistoryApi = {
		async listWorkouts() {
			return all.slice(0, 15);
		},
		async listPage(page, perPage) {
			calls.list++;
			return all.slice((page - 1) * perPage, page * perPage);
		},
		async summary(id) {
			calls.summary++;
			if (opts.failSummaryOnce429 && !failed) {
				failed = true;
				throw new Error(`Wahoo GET /v1/workouts/${id}/workout_summary → 429`);
			}
			return { duration_active_accum: 600, file: { url: `https://cdn/${id}.fit` } };
		},
		async download(url) {
			const id = Number(url.match(/(\d+)\.fit/)![1]);
			return fit(new Date(all.find((w) => w.id === id)!.starts));
		}
	};
	return { api, calls };
}

beforeEach(async () => {
	t = await testDb();
	db = t.db;
	await db.insert(schema.profile).values({ id: 1, currentGoal: 'hockey', splitType: 'upper_lower', sessionsPerWeek: 2, ridesPerWeek: 2, age: 36 });
});
afterEach(() => t.close());

async function runUntilDone(api: WahooHistoryApi, max = 500) {
	for (let i = 0; i < max; i++) {
		const s = await historyImportTick(db, api);
		if (!s || s.status === 'done') return s;
	}
	throw new Error('did not finish');
}

describe('Wahoo history import', () => {
	it('imports every workout across pages, one rate-limited call per tick', async () => {
		const n = PER_PAGE + 7;
		const { api, calls } = fakeWahoo(n);
		await startHistoryImport(db);
		const s = await runUntilDone(api);
		expect(s?.imported).toBe(n);
		expect(await db.select().from(schema.loggedCardio)).toHaveLength(n);
		expect(calls.summary).toBe(n);
		expect(calls.list).toBe(2); // a full page, then the short last page
	});

	it('skips workouts already imported without spending a summary call', async () => {
		const { api, calls } = fakeWahoo(5);
		await startHistoryImport(db);
		await runUntilDone(api);
		const first = calls.summary;
		await startHistoryImport(db);
		const s = await runUntilDone(api);
		expect(calls.summary).toBe(first);
		expect(s?.imported).toBe(0);
	});

	it('pauses for an hour on a rate limit, then resumes', async () => {
		const { api } = fakeWahoo(3, { failSummaryOnce429: true });
		await startHistoryImport(db);
		await historyImportTick(db, api); // list
		const now = Date.now();
		const paused = await historyImportTick(db, api, now); // 429
		expect(paused?.pausedUntil).toBeGreaterThanOrEqual(now + 59 * 60_000);
		// still paused a minute later — no call made
		expect((await historyImportTick(db, api, now + 60_000))?.queue.length).toBe(paused?.queue.length);
		// after the pause it finishes
		let s = await getHistoryImport(db);
		for (let i = 0; i < 10 && s?.status !== 'done'; i++) s = await historyImportTick(db, api, now + 61 * 60_000);
		expect(s?.status).toBe('done');
		expect(s?.imported).toBe(3);
	});
});
