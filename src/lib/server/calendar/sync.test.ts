import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import * as schema from '../db/schema.ts';
import { testDb, type TestDb } from '../../../test/db.ts';
import { syncCalendar } from './sync.ts';
import type { HaCalendarEvent } from '../ha/client.ts';

let t: TestDb;
let db: LibSQLDatabase<typeof schema>;
const NOW = new Date('2026-11-30T12:00:00');

const ev = (summary: string, start: string, end: string): HaCalendarEvent => ({
	summary,
	uid: summary + start,
	start: { dateTime: start },
	end: { dateTime: end }
});

beforeEach(async () => {
	t = await testDb();
	db = t.db;
	await db.insert(schema.profile).values({
		id: 1,
		gamesCalendar: 'calendar.me',
		busyCalendars: JSON.stringify(['calendar.me', 'calendar.family'])
	});
	await db.insert(schema.datedEvents).values({ label: 'Manual game', date: '2026-12-09', source: 'manual' });
});
afterEach(() => t.close());

describe('syncCalendar', () => {
	it('stores games and busy evenings, leaves manual games alone, and is idempotent', async () => {
		let events: Record<string, HaCalendarEvent[]> = {
			'calendar.me': [
				ev('Hockey st liboire', '2026-12-03T21:00:00-05:00', '2026-12-03T22:00:00-05:00'),
				ev('Team dinner', '2026-12-02T18:00:00-05:00', '2026-12-02T22:00:00-05:00')
			],
			'calendar.family': [ev('🏒 Canadiens vs Vegas', '2026-12-08T19:00:00-05:00', '2026-12-08T22:00:00-05:00')]
		};
		const fetchEvents = async (cal: string) => events[cal] ?? [];

		const r1 = await syncCalendar(db, fetchEvents, NOW);
		expect(r1).toMatchObject({ ok: true, games: 1, busy: 2, changed: true });
		const games = await db.select().from(schema.datedEvents);
		expect(games.map((g) => [g.date, g.source]).sort()).toEqual([
			['2026-12-03', 'calendar'],
			['2026-12-09', 'manual']
		]);

		const r2 = await syncCalendar(db, fetchEvents, NOW);
		expect(r2.changed).toBe(false);
		expect((await db.select().from(schema.datedEvents)).length).toBe(2);

		// A game deleted from the calendar disappears here too.
		events = { 'calendar.me': [], 'calendar.family': [] };
		const r3 = await syncCalendar(db, fetchEvents, NOW);
		expect(r3.changed).toBe(true);
		expect((await db.select().from(schema.datedEvents)).map((g) => g.source)).toEqual(['manual']);
		expect(await db.select().from(schema.busyBlocks)).toEqual([]);
	});

	it('records a failure without throwing', async () => {
		const r = await syncCalendar(db, async () => {
			throw new Error('HA down');
		}, NOW);
		expect(r.ok).toBe(false);
		const [p] = await db.select().from(schema.profile);
		expect(p.lastCalendarError).toMatch(/HA down/);
	});
});
