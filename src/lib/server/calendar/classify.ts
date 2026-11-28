/**
 * Turn raw Home Assistant calendar events into what the planner needs
 * (PLAN.md §9.1): game dates, and busy evenings that overlap the training window.
 *
 * Pure. Times are read from the event's own wall-clock value ("2026-12-03T19:30:00-05:00"
 * → 19:30), which HA reports in its configured timezone — the owner's local time —
 * so the result doesn't depend on the server's timezone.
 */
import type { HaCalendarEvent } from '../ha/client.ts';
import { isWeekend } from '../../engine/dates.ts';

export interface ClassifySettings {
	gamesCalendar: string | null;
	/** Case-insensitive regex for game titles. */
	gameMatch: string;
	busyCalendars: string[];
	weekdayWindow: [number, number];
	weekendWindow: [number, number];
	minBusyMinutes: number;
}

export interface CalendarGame {
	date: string;
	startMinute: number | null;
	label: string;
	uid: string;
}

export interface BusyBlock {
	date: string;
	startMinute: number;
	endMinute: number;
	label: string;
	calendar: string;
	uid: string;
}

function wallClock(v: { dateTime?: string; date?: string }): { date: string; minute: number | null } | null {
	if (v.dateTime) {
		const m = v.dateTime.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/);
		return m ? { date: m[1], minute: Number(m[2]) * 60 + Number(m[3]) } : null;
	}
	if (v.date && /^\d{4}-\d{2}-\d{2}$/.test(v.date)) return { date: v.date, minute: null };
	return null;
}

function safeRegex(src: string): RegExp {
	try {
		return new RegExp(src, 'i');
	} catch {
		return /^hockey/i;
	}
}

const uidOf = (cal: string, e: HaCalendarEvent, date: string) => `${cal}|${e.uid ?? e.summary ?? ''}|${e.recurrence_id ?? date}`;

export function classifyEvents(
	byCalendar: Record<string, HaCalendarEvent[]>,
	s: ClassifySettings
): { games: CalendarGame[]; busy: BusyBlock[] } {
	const gameRe = safeRegex(s.gameMatch);
	const games: CalendarGame[] = [];
	const busy: BusyBlock[] = [];
	const gameKeys = new Set<string>();

	if (s.gamesCalendar) {
		for (const e of byCalendar[s.gamesCalendar] ?? []) {
			const title = (e.summary ?? '').trim();
			if (!gameRe.test(title)) continue;
			const st = wallClock(e.start);
			if (!st) continue;
			const uid = uidOf(s.gamesCalendar, e, st.date);
			gameKeys.add(uid);
			games.push({ date: st.date, startMinute: st.minute, label: title.slice(0, 80) || 'Game', uid });
		}
	}

	for (const cal of s.busyCalendars) {
		for (const e of byCalendar[cal] ?? []) {
			const st = wallClock(e.start);
			const en = wallClock(e.end);
			if (!st || !en || st.minute === null || en.minute === null) continue; // all-day events don't block an evening
			const uid = uidOf(cal, e, st.date);
			if (gameKeys.has(uid)) continue; // a game is a game, not a busy block
			if (cal === s.gamesCalendar && gameRe.test((e.summary ?? '').trim())) continue;
			// Ends on a later day → treat as running to midnight on the start day.
			const end = en.date > st.date ? 24 * 60 : en.minute;
			const dur = end - st.minute;
			if (dur < s.minBusyMinutes) continue; // reminders, 5-minute placeholders
			const [ws, we] = isWeekend(st.date) ? s.weekendWindow : s.weekdayWindow;
			const overlaps = st.minute < we && end > ws;
			if (!overlaps) continue;
			busy.push({
				date: st.date,
				startMinute: st.minute,
				endMinute: end,
				label: (e.summary ?? 'Busy').trim().slice(0, 80) || 'Busy',
				calendar: cal,
				uid
			});
		}
	}
	games.sort((a, b) => a.date.localeCompare(b.date));
	busy.sort((a, b) => a.date.localeCompare(b.date) || a.startMinute - b.startMinute);
	return { games, busy };
}
