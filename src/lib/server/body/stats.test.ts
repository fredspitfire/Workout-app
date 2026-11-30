import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import * as schema from '../db/schema.ts';
import { testDb, type TestDb } from '../../../test/db.ts';
import { logBodyStats, bodySummary, parseBodyForm, deleteBodyDay, latestWeight } from './stats.ts';

let t: TestDb;
let db: LibSQLDatabase<typeof schema>;
beforeEach(async () => {
	t = await testDb();
	db = t.db;
});
afterEach(() => t.close());

const form = (o: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) f.set(k, v);
	return f;
};

describe('body stats', () => {
	it('parses the form: blanks skipped, commas accepted, out-of-range rejected', () => {
		expect(parseBodyForm(form({ weight: '195,4', waist: '' }))).toEqual({ values: { weight: 195.4 } });
		expect(parseBodyForm(form({ weight: '' }))).toEqual({ error: 'Enter at least one number.' });
		expect('error' in parseBodyForm(form({ body_fat: '95' }))).toBe(true);
	});

	it('replaces a metric logged twice on the same day', async () => {
		await logBodyStats(db, '2026-11-01', { weight: 196, waist: 36 });
		await logBodyStats(db, '2026-11-01', { weight: 195 });
		const s = await bodySummary(db);
		expect(s.days).toEqual([{ date: '2026-11-01', values: { weight: 195, waist: 36 }, source: 'manual' }]);
	});

	it('summarises the latest value and the change over 30 days and all time', async () => {
		await logBodyStats(db, '2026-09-01', { weight: 200 });
		await logBodyStats(db, '2026-10-20', { weight: 198 });
		await logBodyStats(db, '2026-11-25', { weight: 195.5 });
		const s = await bodySummary(db);
		const w = s.metrics.find((m) => m.metric === 'weight')!;
		expect(w.latest).toEqual({ date: '2026-11-25', value: 195.5 });
		expect(w.change30).toEqual({ change: -2.5, from: '2026-10-20' }); // the last value 30+ days earlier
		expect(w.changeAll).toBe(-4.5);
		expect(s.weight.map((p) => p.date)).toEqual(['2026-09-01', '2026-10-20', '2026-11-25']);
		expect(await latestWeight(db)).toEqual({ date: '2026-11-25', value: 195.5 });
	});

	it('deletes a whole day', async () => {
		await logBodyStats(db, '2026-11-01', { weight: 196, arms: 16 });
		await deleteBodyDay(db, '2026-11-01');
		expect((await bodySummary(db)).metrics).toEqual([]);
	});
});
