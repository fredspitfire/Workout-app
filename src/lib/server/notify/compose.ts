/**
 * Pre-session notification (PLAN.md §9.2) — the pure parts: when it's due, what
 * it says, and how button presses map back to check-ins.
 */
import { isWeekend } from '../../engine/dates.ts';

export const ACTION_PREFIX = 'COACH_';
export type NotifyAction = 'TIRED' | 'SHORT' | 'SKIP';
const LEVEL: Record<NotifyAction, 'tired' | 'short' | 'skip'> = { TIRED: 'tired', SHORT: 'short', SKIP: 'skip' };

/** "20:00" → 1200. Bad input → null. */
export function parseHm(hm: string): number | null {
	const m = hm.match(/^(\d{1,2}):(\d{2})$/);
	if (!m) return null;
	const h = Number(m[1]);
	const min = Number(m[2]);
	return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Send window: from the configured time until this many minutes after it. */
export const SEND_WINDOW_MIN = 120;

export function notificationDue(
	nowLocal: { date: string; minute: number },
	session: { date: string; status: string; notifiedAt: number | null; checkin: string | null },
	times: { weekday: string; weekend: string }
): boolean {
	if (session.date !== nowLocal.date || session.status !== 'planned' || session.notifiedAt) return false;
	if (session.checkin === 'skip') return false;
	const at = parseHm(isWeekend(session.date) ? times.weekend : times.weekday);
	if (at === null) return false;
	return nowLocal.minute >= at && nowLocal.minute < at + SEND_WINDOW_MIN;
}

export interface SessionSummary {
	sessionId: number;
	date: string;
	kind: 'lift' | 'cardio';
	title: string; // "Lower lift" / "Zone 2 ride"
	minutes: number | null;
	target?: string | null; // "HR 130–143"
	adjusted?: string | null; // "Tired" etc.
}

export function composeMessage(s: SessionSummary): { title: string; message: string } {
	const when = isWeekend(s.date) ? 'Today' : 'Tonight';
	const parts = [s.title, s.minutes ? `${s.minutes} min` : null, s.target ?? null].filter(Boolean);
	return {
		title: `${when}: ${s.title}`,
		message: parts.join(' · ') + (s.adjusted ? ` (${s.adjusted})` : '')
	};
}

export function actionsFor(sessionId: number) {
	return [
		{ action: `${ACTION_PREFIX}TIRED_${sessionId}`, title: 'Tired' },
		{ action: `${ACTION_PREFIX}SHORT_${sessionId}`, title: 'Short on time' },
		{ action: `${ACTION_PREFIX}SKIP_${sessionId}`, title: 'Can’t today' }
	];
}

/** HA Companion payload for notify.mobile_app_*. */
export function buildPayload(s: SessionSummary, appUrl: string | null) {
	const { title, message } = composeMessage(s);
	return {
		title,
		message,
		data: {
			tag: `coach-${s.sessionId}`, // later updates replace this notification
			channel: 'Training',
			...(appUrl ? { clickAction: appUrl, url: appUrl } : {}),
			actions: actionsFor(s.sessionId)
		}
	};
}

/** The follow-up that replaces the notification after a button press. */
export function buildFollowUp(sessionId: number, summary: string, appUrl: string | null) {
	return {
		title: 'Training Coach',
		message: summary,
		data: { tag: `coach-${sessionId}`, channel: 'Training', ...(appUrl ? { clickAction: appUrl, url: appUrl } : {}) }
	};
}

/** "COACH_TIRED_42" → { level: 'tired', sessionId: 42 }. Anything else → null. */
export function parseAction(action: unknown): { level: 'tired' | 'short' | 'skip'; sessionId: number } | null {
	if (typeof action !== 'string') return null;
	const m = action.match(/^COACH_(TIRED|SHORT|SKIP)_(\d+)$/);
	return m ? { level: LEVEL[m[1] as NotifyAction], sessionId: Number(m[2]) } : null;
}
