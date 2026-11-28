/**
 * Calendar sync (PLAN.md §9.1): pull games and busy evenings from Home Assistant,
 * store them, and reflow the current week when anything changed.
 *
 * Calendar games live in dated_events (source = 'calendar'); busy evenings in
 * busy_blocks. Each sync replaces the synced rows inside its window, so an event
 * deleted from the calendar disappears here too. Manual games are never touched.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { and, eq, gte, lte } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { addDays, localIso } from '../../engine/dates.ts';
import { classifyEvents } from './classify.ts';
import type { HaCalendarEvent } from '../ha/client.ts';
import { reflowWeek, type Move } from '../plan/generatePlan.ts';

type DB = LibSQLDatabase<typeof schema>;
export type FetchEvents = (entityId: string, startIso: string, endIso: string) => Promise<HaCalendarEvent[]>;

export interface SyncResult {
	ok: boolean;
	games: number;
	busy: number;
	changed: boolean;
	moves: Move[];
	error?: string;
}

const LOOKBACK_DAYS = 1;
const LOOKAHEAD_DAYS = 14;

function parseList(json: string): string[] {
	try {
		const v = JSON.parse(json);
		return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

export async function syncCalendar(db: DB, fetchEvents: FetchEvents, now = new Date()): Promise<SyncResult> {
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	if (!profile) return { ok: false, games: 0, busy: 0, changed: false, moves: [], error: 'no profile' };
	const busyCalendars = parseList(profile.busyCalendars);
	const calendars = [...new Set([profile.gamesCalendar, ...busyCalendars].filter((c): c is string => Boolean(c)))];
	if (calendars.length === 0) return { ok: true, games: 0, busy: 0, changed: false, moves: [] };

	const today = localIso(now);
	const from = addDays(today, -LOOKBACK_DAYS);
	const to = addDays(today, LOOKAHEAD_DAYS);

	try {
		const byCalendar: Record<string, HaCalendarEvent[]> = {};
		for (const cal of calendars) byCalendar[cal] = await fetchEvents(cal, `${from}T00:00:00`, `${to}T23:59:59`);

		const { games, busy } = classifyEvents(byCalendar, {
			gamesCalendar: profile.gamesCalendar,
			gameMatch: profile.gameMatch,
			busyCalendars,
			weekdayWindow: [profile.weekdayWindowStart, profile.weekdayWindowEnd],
			weekendWindow: [profile.weekendWindowStart, profile.weekendWindowEnd],
			minBusyMinutes: profile.minBusyMinutes
		});

		const inWindow = (d: string) => d >= from && d <= to;
		const newGames = games.filter((g) => inWindow(g.date));
		const newBusy = busy.filter((b) => inWindow(b.date));

		// Compare with what's stored, so we only reflow on a real change.
		const oldGames = await db
			.select()
			.from(schema.datedEvents)
			.where(and(eq(schema.datedEvents.source, 'calendar'), gte(schema.datedEvents.date, from), lte(schema.datedEvents.date, to)));
		const oldBusy = await db
			.select()
			.from(schema.busyBlocks)
			.where(and(gte(schema.busyBlocks.date, from), lte(schema.busyBlocks.date, to)));
		const key = (xs: { date: string }[]) => xs.map((x) => x.date).sort().join(',');
		const changed = key(oldGames) !== key(newGames) || key(oldBusy) !== key(newBusy);

		await db.transaction(async (tx) => {
			await tx
				.delete(schema.datedEvents)
				.where(and(eq(schema.datedEvents.source, 'calendar'), gte(schema.datedEvents.date, from), lte(schema.datedEvents.date, to)));
			if (newGames.length)
				await tx.insert(schema.datedEvents).values(
					newGames.map((g) => ({ label: g.label, date: g.date, type: 'game' as const, source: 'calendar' as const, externalUid: g.uid, startMinute: g.startMinute }))
				);
			await tx.delete(schema.busyBlocks).where(and(gte(schema.busyBlocks.date, from), lte(schema.busyBlocks.date, to)));
			if (newBusy.length)
				await tx.insert(schema.busyBlocks).values(
					newBusy.map((b) => ({ date: b.date, startMinute: b.startMinute, endMinute: b.endMinute, label: b.label, calendar: b.calendar, externalUid: b.uid }))
				);
			await tx.update(schema.profile).set({ lastCalendarSync: Date.now(), lastCalendarError: null }).where(eq(schema.profile.id, 1));
		});

		const moves = changed ? await reflowWeek(db, now) : [];
		if (changed) console.log(`[calendar] synced: ${newGames.length} games, ${newBusy.length} busy evenings (changed)`);
		return { ok: true, games: newGames.length, busy: newBusy.length, changed, moves };
	} catch (e) {
		const msg = (e as Error).message ?? String(e);
		console.error('[calendar] sync failed:', msg);
		await db.update(schema.profile).set({ lastCalendarError: msg.slice(0, 300) }).where(eq(schema.profile.id, 1));
		return { ok: false, games: 0, busy: 0, changed: false, moves: [], error: msg };
	}
}
