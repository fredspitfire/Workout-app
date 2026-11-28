import { describe, it, expect } from 'vitest';
import { classifyEvents, type ClassifySettings } from './classify.ts';
import type { HaCalendarEvent } from '../ha/client.ts';

const ME = 'calendar.me';
const FAMILY = 'calendar.family';

const ev = (summary: string, start: string, end: string, uid = summary + start): HaCalendarEvent => ({
	summary,
	uid,
	start: start.length === 10 ? { date: start } : { dateTime: start },
	end: end.length === 10 ? { date: end } : { dateTime: end }
});

const settings: ClassifySettings = {
	gamesCalendar: ME,
	gameMatch: '^hockey',
	busyCalendars: [ME, FAMILY],
	weekdayWindow: [20 * 60, 22 * 60],
	weekendWindow: [13 * 60, 18 * 60],
	minBusyMinutes: 30
};

// Shapes taken from the owner's real calendars (titles generalized).
const byCal: Record<string, HaCalendarEvent[]> = {
	[ME]: [
		ev('Hockey Varennes', '2026-11-29T19:45:00-05:00', '2026-11-29T20:45:00-05:00'),
		ev('Hockey st liboire', '2026-12-03T21:00:00-05:00', '2026-12-03T22:00:00-05:00'),
		ev('Pick up kid', '2026-12-01T16:00:00-05:00', '2026-12-01T17:00:00-05:00'), // before the window
		ev('Team dinner', '2026-12-02T18:00:00-05:00', '2026-12-02T22:00:00-05:00'), // overlaps 20–22
		ev('Card payment reminder', '2026-11-27T18:00:00-05:00', '2026-11-27T18:05:00-05:00'), // 5 min
		ev('Ear cleaning', '2026-12-04T19:30:00-05:00', '2026-12-04T19:35:00-05:00'), // 5 min, in window-ish
		ev('Birthday', '2026-12-05', '2026-12-06') // all-day
	],
	[FAMILY]: [
		ev('🏒 Canadiens vs Vegas', '2026-12-08T19:00:00-05:00', '2026-12-08T22:00:00-05:00'),
		ev('🏒 Canadiens vs Florida', '2026-12-05T13:00:00-05:00', '2026-12-05T16:00:00-05:00') // Saturday afternoon
	]
};

describe('classifyEvents', () => {
	const { games, busy } = classifyEvents(byCal, settings);

	it('finds the owner’s hockey games by title', () => {
		expect(games.map((g) => [g.date, g.startMinute])).toEqual([
			['2026-11-29', 19 * 60 + 45],
			['2026-12-03', 21 * 60]
		]);
	});

	it('NHL games on the family calendar are busy, never games', () => {
		expect(games.some((g) => g.label.includes('Canadiens'))).toBe(false);
		expect(busy.map((b) => b.date)).toContain('2026-12-08');
		expect(busy.map((b) => b.date)).toContain('2026-12-05'); // weekend window 13–18
	});

	it('only evenings overlapping the training window count as busy', () => {
		expect(busy.map((b) => b.label)).toContain('Team dinner');
		expect(busy.map((b) => b.label)).not.toContain('Pick up kid');
	});

	it('ignores short reminders and all-day events', () => {
		const labels = busy.map((b) => b.label);
		expect(labels).not.toContain('Card payment reminder');
		expect(labels).not.toContain('Ear cleaning');
		expect(labels).not.toContain('Birthday');
	});

	it('a game is not also a busy block', () => {
		expect(busy.some((b) => b.label.toLowerCase().startsWith('hockey'))).toBe(false);
	});

	it('uses wall-clock time from the event, independent of server timezone', () => {
		const late = classifyEvents({ [ME]: [ev('Hockey late', '2026-12-10T23:30:00+00:00', '2026-12-11T00:30:00+00:00')] }, settings);
		expect(late.games[0]).toMatchObject({ date: '2026-12-10', startMinute: 23 * 60 + 30 });
	});

	it('survives a broken regex', () => {
		expect(() => classifyEvents(byCal, { ...settings, gameMatch: '([' })).not.toThrow();
	});

	it('uids are stable across syncs (dedupe key)', () => {
		const again = classifyEvents(byCal, settings);
		expect(again.games.map((g) => g.uid)).toEqual(games.map((g) => g.uid));
	});
});
