/**
 * Minimal Home Assistant API client.
 *
 * Inside the add-on (homeassistant_api: true) Supervisor injects SUPERVISOR_TOKEN
 * and proxies Core at http://supervisor/core — no credential for the owner to
 * manage. For local development, set HA_URL (e.g. http://homeassistant.local:8123)
 * and HA_TOKEN (a long-lived access token) in .env instead.
 */
import { SUPERVISOR_TOKEN, HASSIO_TOKEN, HA_URL, HA_TOKEN } from '$app/env/private';

function supervisorToken(): string | undefined {
	return SUPERVISOR_TOKEN || HASSIO_TOKEN || undefined;
}

export function haAvailable(): boolean {
	return Boolean(supervisorToken() || HA_URL && HA_TOKEN);
}

function base(): { api: string; ws: string; token: string } | null {
	const sup = supervisorToken();

	if (sup) return {
		api: 'http://supervisor/core/api',
		ws: 'ws://supervisor/core/websocket',
		token: sup
	};

	if (HA_URL && HA_TOKEN) {
		const root = HA_URL.replace(/\/+$/, '');

		return {
			api: `${root}/api`,
			ws: `${root.replace(/^http/, 'ws')}/api/websocket`,
			token: HA_TOKEN
		};
	}
	return null;
}

export class HaError extends Error {
	constructor(
		message: string,
		readonly status?: number
	) {
		super(message);
	}
}

async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs = 10_000): Promise<T> {
	const b = base();
	if (!b) throw new HaError('Home Assistant API not configured');
	const ctl = new AbortController();
	const timer = setTimeout(() => ctl.abort(), timeoutMs);
	try {
		const res = await fetch(`${b.api}${path}`, {
			method,
			headers: { Authorization: `Bearer ${b.token}`, 'Content-Type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: ctl.signal
		});
		if (!res.ok) throw new HaError(`HA ${method} ${path} → ${res.status}`, res.status);
		const text = await res.text();
		return (text ? JSON.parse(text) : null) as T;
	} catch (e) {
		if (e instanceof HaError) throw e;
		throw new HaError(`HA ${method} ${path} failed: ${(e as Error).message}`);
	} finally {
		clearTimeout(timer);
	}
}

export const haGet = <T>(path: string) => request<T>('GET', path);
export const haPost = <T>(path: string, body: unknown) => request<T>('POST', path, body);

/** WebSocket URL + token, for the notification-action listener. */
export function haWebsocket(): { url: string; token: string } | null {
	const b = base();
	return b ? { url: b.ws, token: b.token } : null;
}

// ---------------------------------------------------------------- typed helpers

export interface HaCalendar {
	entity_id: string;
	name: string;
}

export interface HaCalendarEvent {
	start: { dateTime?: string; date?: string };
	end: { dateTime?: string; date?: string };
	summary?: string;
	uid?: string | null;
	recurrence_id?: string | null;
}

export async function listCalendars(): Promise<HaCalendar[]> {
	return haGet<HaCalendar[]>('/calendars');
}

export async function calendarEvents(entityId: string, startIso: string, endIso: string): Promise<HaCalendarEvent[]> {
	const q = `start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}`;
	return haGet<HaCalendarEvent[]>(`/calendars/${encodeURIComponent(entityId)}?${q}`);
}

/** Phone notify services (notify.mobile_app_*), for the setup dropdown. */
export async function listNotifyTargets(): Promise<string[]> {
	const domains = await haGet<{ domain: string; services: Record<string, unknown> }[]>('/services');
	const notify = domains.find((d) => d.domain === 'notify');
	return notify ? Object.keys(notify.services).filter((s) => s.startsWith('mobile_app_')).sort() : [];
}

export async function notify(target: string, payload: Record<string, unknown>): Promise<void> {
	if (!(/^[a-z0-9_]+$/).test(target)) throw new HaError(`bad notify target "${target}"`);
	await haPost(`/services/notify/${target}`, payload);
}
