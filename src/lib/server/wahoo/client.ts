/**
 * Wahoo Cloud API client (PLAN.md §9.7). Personal sandbox app, OAuth 2.
 *
 *  - Client id/secret come from the add-on options (WAHOO_CLIENT_ID / _SECRET).
 *  - Tokens live in a private file (WAHOO_TOKEN_FILE; in the add-on /data, which
 *    isn't Samba-shared or copied by DB backups) — never in the database.
 *  - Access tokens last 2 h; refreshing rotates BOTH tokens, so the new pair is
 *    written to disk (atomically) before it's used.
 */
import {
	WAHOO_CLIENT_ID,
	WAHOO_CLIENT_SECRET,
	WAHOO_TOKEN_FILE,
	ORIGIN,
	WAHOO_REDIRECT_URI
} from '$app/env/private';

import { readFile, writeFile, rename, mkdir, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';

const API = 'https://api.wahooligan.com';
/** Where the sign-in redirect goes (allowed as the one external redirect). */
export const WAHOO_ORIGIN = API;
export const WAHOO_SCOPES = 'user_read workouts_read offline_data';

export interface WahooTokens {
	access_token: string;
	refresh_token: string;
	/** epoch ms */
	expires_at: number;
}

export function wahooConfigured(): boolean {
	return Boolean(WAHOO_CLIENT_ID && WAHOO_CLIENT_SECRET);
}

const tokenFile = () => WAHOO_TOKEN_FILE || './data/wahoo-tokens.json';

/** Wahoo only accepts https redirects; this one never loads, so the code is pasted into setup. */
export const PASTE_REDIRECT_URI = 'https://localhost/wahoo/callback';

const origin = () => (ORIGIN || 'http://localhost:5173').replace(/\/+$/, '');

/**
 * Must match the redirect URI registered on the Wahoo app exactly.
 * WAHOO_REDIRECT_URI overrides; otherwise the app's own callback when it's served
 * over https, else PASTE_REDIRECT_URI (the usual case on a home network).
 */
export function redirectUri(): string {
	if (WAHOO_REDIRECT_URI) return WAHOO_REDIRECT_URI;
	return origin().startsWith('https://') ? `${origin()}/wahoo/callback` : PASTE_REDIRECT_URI;
}

/** True when Wahoo can't send the browser back to this app, so the code is pasted by hand. */
export function redirectNeedsPaste(): boolean {
	return !redirectUri().startsWith(`${origin()}/`);
}

export function authorizeUrl(state: string): string {
	const q = new URLSearchParams({
		client_id: WAHOO_CLIENT_ID ?? '',
		redirect_uri: redirectUri(),
		scope: WAHOO_SCOPES,
		response_type: 'code',
		state
	});
	return `${API}/oauth/authorize?${q}`;
}

export async function loadTokens(): Promise<WahooTokens | null> {
	try {
		const t = JSON.parse(await readFile(tokenFile(), 'utf-8')) as WahooTokens;
		return t.access_token && t.refresh_token ? t : null;
	} catch {
		return null;
	}
}

async function saveTokens(t: WahooTokens): Promise<void> {
	const f = tokenFile();
	await mkdir(dirname(f), { recursive: true });
	const tmp = `${f}.tmp`;
	await writeFile(tmp, JSON.stringify(t), { mode: 0o600 });
	await rename(tmp, f); // atomic: a crash never leaves a half-written token
}

export async function forgetTokens(): Promise<void> {
	await unlink(tokenFile()).catch(() => {});
}

async function tokenRequest(params: Record<string, string>): Promise<WahooTokens> {
	const res = await fetch(`${API}/oauth/token`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			client_id: WAHOO_CLIENT_ID ?? '',
			client_secret: WAHOO_CLIENT_SECRET ?? '',
			...params
		})
	});
	if (!res.ok) throw new Error(`Wahoo token request failed (${res.status}): ${(await res.text()).slice(0, 200)}`);

	const j = await res.json() as { 
		access_token: string;
		refresh_token: string;
		expires_in?: number
	 };

	const t = {
		access_token: j.access_token,
		refresh_token: j.refresh_token,
		expires_at: Date.now() + (j.expires_in ?? 7200) * 1000
	};

	await saveTokens(t); // persist BEFORE first use (the old pair is revoked once this one is used)
	return t;
}

/** Finish the OAuth flow with the code from the redirect (or pasted by hand). */
export async function exchangeCode(code: string): Promise<void> {
	await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri() });
}

/** A valid access token, refreshing it (and rotating the refresh token) when needed. */
async function accessToken(): Promise<string> {
	const t = await loadTokens();
	if (!t) throw new Error('Wahoo not connected');
	if (Date.now() < t.expires_at - 5 * 60_000) return t.access_token;
	const fresh = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token });
	return fresh.access_token;
}

async function api<T>(path: string): Promise<T> {
	const token = await accessToken();
	const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
	if (!res.ok) throw new Error(`Wahoo GET ${path} → ${res.status}`);
	return await res.json() as T;
}

export interface WahooWorkout {
	id: number;
	starts: string; // ISO
	minutes?: number | null;
	name?: string | null;
	workout_type_id?: number | null;
}

export interface WahooSummary {
	duration_active_accum?: string | number | null;
	duration_total_accum?: string | number | null;
	heart_rate_avg?: string | number | null;
	file?: { url?: string | null } | null;
}

/** The port the sync uses — swapped for a fake in tests. */
export interface WahooApi {
	listWorkouts(): Promise<WahooWorkout[]>;
	summary(id: number): Promise<WahooSummary | null>;
	download(url: string): Promise<Uint8Array>;
}

/** Paged listing, newest first — used by the one-time history import. */
export interface WahooHistoryApi extends WahooApi {
	listPage(page: number, perPage: number): Promise<WahooWorkout[]>;
}

export const wahooApi: WahooHistoryApi = {
	async listWorkouts() {
		const r = await api<{ workouts?: WahooWorkout[] }>('/v1/workouts?page=1&per_page=15');
		return r.workouts ?? [];
	},
	async listPage(page, perPage) {
		const r = await api<{ workouts?: WahooWorkout[] }>(`/v1/workouts?page=${page}&per_page=${perPage}`);
		return r.workouts ?? [];
	},
	async summary(id) {
		try {
			return await api<WahooSummary>(`/v1/workouts/${id}/workout_summary`);
		} catch (e) {
			if (String(e).includes('→ 404')) return null; // still processing on Wahoo's side
			throw e;
		}
	},
	async download(url) {
		const res = await fetch(url); // FIT downloads don't count against rate limits
		if (!res.ok) throw new Error(`FIT download → ${res.status}`);
		return new Uint8Array(await res.arrayBuffer());
	}
};
