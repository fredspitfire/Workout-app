import { describe, it, expect } from 'vitest';
import { notificationDue, composeMessage, buildPayload, parseAction, parseHm } from './compose.ts';

const times = { weekday: '20:00', weekend: '12:30' };
const session = { date: '2026-12-01', status: 'planned', notifiedAt: null, checkin: null }; // Tuesday

describe('notificationDue', () => {
	it('fires at 20:00 on a weekday, not before', () => {
		expect(notificationDue({ date: '2026-12-01', minute: 19 * 60 + 59 }, session, times)).toBe(false);
		expect(notificationDue({ date: '2026-12-01', minute: 20 * 60 }, session, times)).toBe(true);
	});

	it('uses the weekend time on Saturday/Sunday', () => {
		const sat = { ...session, date: '2026-12-05' };
		expect(notificationDue({ date: '2026-12-05', minute: 12 * 60 + 30 }, sat, times)).toBe(true);
		expect(notificationDue({ date: '2026-12-05', minute: 12 * 60 }, sat, times)).toBe(false);
	});

	it('only once, only for planned sessions on that day, and not long after (server was down)', () => {
		expect(notificationDue({ date: '2026-12-01', minute: 20 * 60 }, { ...session, notifiedAt: 1 }, times)).toBe(false);
		expect(notificationDue({ date: '2026-12-01', minute: 20 * 60 }, { ...session, status: 'completed' }, times)).toBe(false);
		expect(notificationDue({ date: '2026-12-02', minute: 20 * 60 }, session, times)).toBe(false);
		expect(notificationDue({ date: '2026-12-01', minute: 22 * 60 + 30 }, session, times)).toBe(false);
		expect(notificationDue({ date: '2026-12-01', minute: 20 * 60 }, { ...session, checkin: 'skip' }, times)).toBe(false);
	});

	it('rejects bad time settings', () => {
		expect(parseHm('8pm')).toBeNull();
		expect(notificationDue({ date: '2026-12-01', minute: 20 * 60 }, session, { weekday: 'x', weekend: 'y' })).toBe(false);
	});
});

describe('messages', () => {
	it('weekday ride: “Tonight” with duration and HR band', () => {
		const m = composeMessage({ sessionId: 7, date: '2026-12-02', kind: 'cardio', title: 'Zone 2 ride', minutes: 35, target: 'HR 130–143' });
		expect(m.title).toBe('Tonight: Zone 2 ride');
		expect(m.message).toBe('Zone 2 ride · 35 min · HR 130–143');
	});

	it('payload has three buttons, a tag and the app link', () => {
		const p = buildPayload({ sessionId: 7, date: '2026-12-05', kind: 'lift', title: 'Lower lift', minutes: 50 }, 'http://homeassistant.local:3000');
		expect(p.title).toBe('Today: Lower lift');
		expect(p.data.actions.map((a) => a.title)).toEqual(['Tired', 'Short on time', 'Can’t today']);
		expect(p.data.tag).toBe('coach-7');
		expect(p.data.clickAction).toBe('http://homeassistant.local:3000');
	});
});

describe('parseAction', () => {
	it('maps buttons back to check-ins', () => {
		expect(parseAction('COACH_TIRED_42')).toEqual({ level: 'tired', sessionId: 42 });
		expect(parseAction('COACH_SHORT_9')).toEqual({ level: 'short', sessionId: 9 });
		expect(parseAction('COACH_SKIP_1')).toEqual({ level: 'skip', sessionId: 1 });
	});
	it('ignores other apps’ actions', () => {
		expect(parseAction('OPEN_GARAGE')).toBeNull();
		expect(parseAction('COACH_DELETE_1')).toBeNull();
		expect(parseAction(undefined)).toBeNull();
	});
});
