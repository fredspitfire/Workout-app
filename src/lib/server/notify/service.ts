/**
 * Notifications through the HA Companion app (PLAN.md §9.2).
 *
 *  - `notifyTick` (every minute): if today's session is due (20:00 weekdays /
 *    12:30 weekends by default) and hasn't been notified, send it with three
 *    buttons: Tired / Short on time / Can't today.
 *  - `startActionListener`: a websocket to HA listening for
 *    `mobile_app_notification_action`. A button press becomes a check-in, and the
 *    notification is replaced with what changed. No HA automation to maintain.
 */
import { and, eq, ne, count } from 'drizzle-orm';
import { ORIGIN } from '$app/env/private';
import { db } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { haAvailable, haWebsocket, notify } from '../ha/client.ts';
import { localIso } from '../../engine/dates.ts';
import { MINUTES_PER_EXERCISE } from '../../engine/adjust.ts';
import { rideView } from '../cardio/rides.ts';
import { applyCheckin } from '../plan/checkin.ts';
import { notificationDue, buildPayload, buildFollowUp, parseAction, type SessionSummary } from './compose.ts';

type Session = typeof schema.plannedSessions.$inferSelect;

const appUrl = () => ORIGIN || null;
const CHECKIN_WORD: Record<string, string> = { tired: 'Tired', short: 'Short on time', sore: 'Sore legs' };

async function summarize(session: Session): Promise<SessionSummary | null> {
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	if (!profile) return null;
	if (session.kind === 'cardio') {
		const v = await rideView(db, session, profile);
		if (!v) return null;
		return {
			sessionId: session.id,
			date: session.date,
			kind: 'cardio',
			title: v.rx.title,
			minutes: v.rx.minutes,
			target: v.rx.targetLabel,
			adjusted: session.checkin ? CHECKIN_WORD[session.checkin] : null
		};
	}
	const [{ n }] = await db
		.select({ n: count() })
		.from(schema.plannedExercises)
		.where(eq(schema.plannedExercises.sessionId, session.id));
	const capped = session.checkin === 'short' && session.timeCapMin ? session.timeCapMin : null;
	return {
		sessionId: session.id,
		date: session.date,
		kind: 'lift',
		title: `${session.template ?? 'Lift'} lift`,
		minutes: capped ?? Math.max(20, n * MINUTES_PER_EXERCISE),
		adjusted: session.checkin ? CHECKIN_WORD[session.checkin] : null
	};
}

/** Send today's notification if it's due. Returns true when one was sent. */
export async function notifyTick(now = new Date()): Promise<boolean> {
	if (!haAvailable()) return false;
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	if (!profile?.notifyTarget) return false;
	const today = localIso(now);
	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));
	if (!block) return false;
	const [session] = await db
		.select()
		.from(schema.plannedSessions)
		.where(and(eq(schema.plannedSessions.blockId, block.id), eq(schema.plannedSessions.date, today), ne(schema.plannedSessions.status, 'skipped')));
	if (!session) return false;
	const due = notificationDue(
		{ date: today, minute: now.getHours() * 60 + now.getMinutes() },
		session,
		{ weekday: profile.notifyWeekday, weekend: profile.notifyWeekend }
	);
	if (!due) return false;
	const summary = await summarize(session);
	if (!summary) return false;
	await notify(profile.notifyTarget, buildPayload(summary, appUrl()));
	await db.update(schema.plannedSessions).set({ notifiedAt: Date.now() }).where(eq(schema.plannedSessions.id, session.id));
	console.log(`[notify] sent session ${session.id} (${summary.title}) to ${profile.notifyTarget}`);
	return true;
}

/** Setup's "Send test" button. */
export async function sendTestNotification(target: string): Promise<void> {
	await notify(target, {
		title: 'Training Coach',
		message: 'Test notification — the session reminders will arrive like this, with Tired / Short on time / Can’t today buttons.',
		data: {
			tag: 'coach-test',
			channel: 'Training',
			...appUrl() ? { clickAction: appUrl(), url: appUrl() } : {}
		}
	});
}

/** A notification button was pressed. */
export async function handleAction(action: unknown): Promise<void> {
	const parsed = parseAction(action);
	if (!parsed) return;
	const result = await applyCheckin(db, parsed.sessionId, parsed.level, { source: 'notification' });
	console.log(`[notify] action ${String(action)} → ${result.summary}`);
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	if (profile?.notifyTarget) {
		try {
			await notify(profile.notifyTarget, buildFollowUp(parsed.sessionId, result.summary, appUrl()));
		} catch (e) {
			console.error('[notify] follow-up failed', e);
		}
	}
}

// ---------------------------------------------------------------- websocket listener

let listenerStarted = false;

export function startActionListener() {
	if (listenerStarted || !haAvailable() || typeof WebSocket === 'undefined') return;
	listenerStarted = true;
	let backoff = 5_000;
	let id = 1;

	const connect = () => {
		const conn = haWebsocket();
		if (!conn) return;
		const ws = new WebSocket(conn.url);
		let ping: ReturnType<typeof setInterval> | undefined;

		ws.onmessage = (ev) => {
			let msg: { type?: string; event?: { data?: { action?: unknown } } };
			try {
				msg = JSON.parse(String(ev.data));
			} catch {
				return;
			}
			if (msg.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: conn.token }));
			else if (msg.type === 'auth_ok') {
				backoff = 5_000;
				ws.send(JSON.stringify({ id: id++, type: 'subscribe_events', event_type: 'mobile_app_notification_action' }));
				ping = setInterval(() => ws.readyState === ws.OPEN && ws.send(JSON.stringify({ id: id++, type: 'ping' })), 30_000);
				console.log('[notify] listening for notification buttons');
			} else if (msg.type === 'auth_invalid') {
				console.error('[notify] HA rejected the websocket token');
			} else if (msg.type === 'event') {
				handleAction(msg.event?.data?.action).catch((e) => console.error('[notify] action failed', e));
			}
		};
		ws.onclose = () => {
			if (ping) clearInterval(ping);
			setTimeout(connect, backoff).unref?.();
			backoff = Math.min(backoff * 2, 5 * 60_000);
		};
		ws.onerror = () => {
			/* onclose follows and reconnects */
		};
	};
	connect();
}
