/**
 * Background jobs, started once from the server `init` hook.
 *
 *  - Calendar sync: at boot and every 30 min (when HA + a calendar are configured).
 *  - Week check: auto-advance an expired week, every hour.
 *  - Notifications: once a minute, send the pre-session notification when due.
 *  - Wahoo: poll for new rides every 30 min (when connected).
 *  - Wahoo history import: while one is running, one paced API call every 40 s.
 *
 * Every job catches its own errors and never overlaps itself.
 */
import { db } from './db/index.ts';
import { haAvailable, calendarEvents } from './ha/client.ts';
import { syncCalendar, type SyncResult } from './calendar/sync.ts';
import { ensureCurrentWeek } from './plan/generatePlan.ts';
import * as schema from './db/schema.ts';
import { eq } from 'drizzle-orm';
import { notifyTick, startActionListener } from './notify/service.ts';
import { wahooConfigured, loadTokens, wahooApi } from './wahoo/client.ts';
import { syncWahoo, removeNonRides, type WahooSyncResult } from './wahoo/sync.ts';
import { mergeDuplicateRides } from './wahoo/dedupe.ts';
import { historyImportTick } from './wahoo/history.ts';
import { tidyLibrary } from './plan/library.ts';

/** One paced step of the one-time Wahoo history import (no-op unless one is running). */
export async function runWahooHistoryTick() {
	if (!wahooConfigured() || !(await loadTokens())) return null;
	return historyImportTick(db, wahooApi);
}

/** Wahoo poll when connected; no-op otherwise. */
export async function runWahooSync(): Promise<WahooSyncResult | null> {
	if (!wahooConfigured() || !(await loadTokens())) return null;
	return syncWahoo(db, wahooApi);
}

const running = new Set<string>();
let started = false;

function every(name: string, ms: number, fn: () => Promise<unknown>, firstDelayMs = 5_000) {
	const run = async () => {
		if (running.has(name)) return;
		running.add(name);
		try {
			await fn();
		} catch (e) {
			console.error(`[jobs] ${name} failed:`, e);
		} finally {
			running.delete(name);
		}
	};
	setTimeout(run, firstDelayMs).unref?.();
	setInterval(run, ms).unref?.();
}

/** Calendar sync when HA is reachable; no-op otherwise. */
export async function runCalendarSync(): Promise<SyncResult | null> {
	if (!haAvailable()) return null;
	return syncCalendar(db, calendarEvents);
}

/**
 * Sync if the last sync is older than `maxAgeMs` (used when Today opens), capped
 * at `timeoutMs` so a slow HA never blocks the page.
 */
export async function syncIfStale(maxAgeMs = 15 * 60_000, timeoutMs = 4_000): Promise<void> {
	if (!haAvailable() || running.has('calendar')) return;
	const [p] = await db.select({ last: schema.profile.lastCalendarSync, cal: schema.profile.gamesCalendar }).from(schema.profile).where(eq(schema.profile.id, 1));
	if (!p?.cal || (p.last && Date.now() - p.last < maxAgeMs)) return;
	running.add('calendar');
	try {
		await Promise.race([syncCalendar(db, calendarEvents), new Promise((r) => setTimeout(r, timeoutMs))]);
	} finally {
		running.delete('calendar');
	}
}

type Job = { name: string; everyMs: number; fn: () => Promise<unknown> };
const extra: Job[] = [];

/** Later phases register their own jobs (notifications, Wahoo) before start. */
export function registerJob(job: Job) {
	extra.push(job);
}

export function startJobs() {
	if (started) return;
	started = true;
	removeNonRides(db)
		.then(() => mergeDuplicateRides(db))
		.catch((e) => console.error('[wahoo] ride cleanup failed:', (e as Error).message));
	tidyLibrary(db).catch((e) => console.error('[library] tidy-up failed:', (e as Error).message));
	every('calendar', 30 * 60_000, runCalendarSync, 10_000);
	every('week', 60 * 60_000, () => ensureCurrentWeek(db), 15_000);
	every('notify', 60_000, () => notifyTick(), 20_000);
	every('wahoo', 30 * 60_000, runWahooSync, 30_000);
	// ~90 calls/hour max, under Wahoo's sandbox cap of 100/hour (the 30-min poll uses the rest).
	every('wahoo-history', 40_000, runWahooHistoryTick, 45_000);
	startActionListener();
	for (const j of extra) every(j.name, j.everyMs, j.fn);
	console.log(`[jobs] started (HA API ${haAvailable() ? 'available' : 'not configured'})`);
}
