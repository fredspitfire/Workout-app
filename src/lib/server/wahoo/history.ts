/**
 * One-time import of the whole Wahoo history (the regular sync only looks back
 * two weeks). Owner-requested 2026-11-29.
 *
 * Paced to Wahoo's sandbox limits (25 calls / 5 min, 100 / hour, 250 / day):
 * each tick makes at most ONE rate-limited call — either listing the next page
 * of workouts, or one workout's summary. FIT downloads don't count. Progress
 * lives in the meta table, so a restart resumes where it stopped. A 429 pauses
 * the import for an hour instead of failing it.
 *
 * Old workouts usually have no planned ride that day, so they land as "other"
 * workouts: they show in History and feed the max-heart-rate check, and never
 * touch progression.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { eq } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import type { WahooHistoryApi, WahooWorkout } from './client.ts';
import { importWorkout } from './sync.ts';

type DB = LibSQLDatabase<typeof schema>;

export const HISTORY_KEY = 'wahoo_history_import';
export const PER_PAGE = 30;

export interface HistoryImport {
	status: 'running' | 'done';
	/** next page to list (1-based) */
	page: number;
	/** workouts listed but not imported yet */
	queue: WahooWorkout[];
	imported: number;
	skipped: number;
	startedAt: number;
	updatedAt: number;
	/** epoch ms — don't call Wahoo before this (rate limit back-off) */
	pausedUntil: number | null;
	lastError: string | null;
}

export async function getHistoryImport(db: DB): Promise<HistoryImport | null> {
	const [row] = await db.select().from(schema.meta).where(eq(schema.meta.key, HISTORY_KEY));
	if (!row) return null;
	try {
		return JSON.parse(row.value) as HistoryImport;
	} catch {
		return null;
	}
}

async function save(db: DB, s: HistoryImport): Promise<void> {
	const value = JSON.stringify({ ...s, updatedAt: Date.now() });
	await db.insert(schema.meta).values({ key: HISTORY_KEY, value }).onConflictDoUpdate({ target: schema.meta.key, set: { value } });
}

/** Start (or restart) the import. Already-imported workouts are skipped for free. */
export async function startHistoryImport(db: DB, now = Date.now()): Promise<HistoryImport> {
	const s: HistoryImport = {
		status: 'running',
		page: 1,
		queue: [],
		imported: 0,
		skipped: 0,
		startedAt: now,
		updatedAt: now,
		pausedUntil: null,
		lastError: null
	};
	await save(db, s);
	return s;
}

/**
 * Do at most one rate-limited Wahoo call. Returns the updated state, or null
 * when there's no import running.
 */
export async function historyImportTick(db: DB, api: WahooHistoryApi, now = Date.now()): Promise<HistoryImport | null> {
	const s = await getHistoryImport(db);
	if (!s || s.status !== 'running') return s;
	if (s.pausedUntil && now < s.pausedUntil) return s;
	s.pausedUntil = null;

	try {
		if (s.queue.length === 0) {
			const page = await api.listPage(s.page, PER_PAGE);
			if (page.length === 0) {
				s.status = 'done';
				console.log(`[wahoo] history import done: ${s.imported} imported, ${s.skipped} skipped`);
			} else {
				s.queue = page.map((w) => ({ id: w.id, starts: w.starts, minutes: w.minutes ?? null, name: w.name ?? null }));
				s.page += 1;
				if (page.length < PER_PAGE) s.page = -1; // last page: finish once the queue drains
			}
		} else {
			// Peek, and only drop it from the queue once it's handled — a rate-limited
			// call throws below and the same workout is retried after the pause.
			const r = await importWorkout(db, api, s.queue[0]);
			s.queue.shift();
			if (r === 'pending') s.skipped++; // never processed by Wahoo; nothing to import
			else if (r) s.imported++;
		}
		if (s.status === 'running' && s.queue.length === 0 && s.page === -1) {
			s.status = 'done';
			console.log(`[wahoo] history import done: ${s.imported} imported, ${s.skipped} skipped`);
		}
		s.lastError = null;
	} catch (e) {
		const msg = (e as Error).message;
		s.lastError = msg.slice(0, 200);
		// Rate-limited → wait an hour; anything else → retry in 10 minutes.
		s.pausedUntil = now + (msg.includes('429') ? 60 : 10) * 60_000;
		console.error('[wahoo] history import paused:', msg);
	}
	await save(db, s);
	return s;
}
