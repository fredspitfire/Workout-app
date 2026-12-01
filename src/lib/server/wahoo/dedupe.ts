/**
 * One ride, two Wahoo workouts (owner-reported 2026-11-30). The Wahoo app records
 * the ride, and the TICKR strap also keeps its own copy in memory that uploads
 * later as "TICKR Offline". Both come through the API, so the same ride arrived
 * twice. Rides whose times overlap are merged into one:
 *
 *  - the copy matched to the planned ride keeps that match (and its rpe);
 *  - start and length come from the longer recording (the app's copy runs the
 *    whole ride even if the sensor dropped);
 *  - heart rate comes from whichever stream has more readings (the strap's own
 *    copy survives a Bluetooth dropout).
 *
 * The merged ride is analysed again. If the kept copy stored the progression
 * state from before it was logged, and no later ride has progressed since, that
 * state is restored and progression runs again on the merged ride, so a short
 * first copy can't cost a streak. Otherwise the earlier progression stands.
 *
 * The dropped copy's Wahoo id is remembered so a re-sync never brings it back.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { eq, inArray } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { getCardioState, logRide, saveCardioState } from '../cardio/rides.ts';
import type { CardioState, HrSample } from '../../engine/index.ts';
import { alignToTimer } from './sync.ts';

type DB = LibSQLDatabase<typeof schema>;
type Row = typeof schema.loggedCardio.$inferSelect;

const MERGED_KEY = 'wahoo_merged';

/** Two recordings are one ride when they overlap for at least half the shorter one. */
export function sameRide(a: { startedAt: number | null; durationS: number }, b: { startedAt: number | null; durationS: number }): boolean {
	if (a.startedAt == null || b.startedAt == null) return false;
	const overlap = Math.min(a.startedAt + a.durationS * 1000, b.startedAt + b.durationS * 1000) - Math.max(a.startedAt, b.startedAt);
	return overlap > 0 && overlap >= 0.5 * Math.min(a.durationS, b.durationS) * 1000;
}

export function streamOf(row: Pick<Row, 'hrStream'>): HrSample[] {
	try {
		const v = JSON.parse(row.hrStream ?? '[]') as [number, number][];
		return Array.isArray(v) ? v.map(([t, bpm]) => ({ t, bpm })) : [];
	} catch {
		return [];
	}
}

const readings = (row: Pick<Row, 'hrStream'>) => streamOf(row).filter((s) => s.bpm > 0).length;

/** Which copy keeps its identity, which gives the length, which gives the heart rate. */
export function planMerge<T extends Pick<Row, 'id' | 'sessionId' | 'durationS' | 'hrStream'>>(a: T, b: T): { keep: T; drop: T; timing: T; hr: T } {
	const [keep, drop] = a.sessionId != null && b.sessionId == null ? [a, b] : b.sessionId != null && a.sessionId == null ? [b, a] : a.id < b.id ? [a, b] : [b, a];
	const timing = drop.durationS > keep.durationS ? drop : keep;
	const hr = readings(drop) > readings(keep) ? drop : keep;
	return { keep, drop, timing, hr };
}

export async function mergedIds(db: DB): Promise<Set<string>> {
	const [row] = await db.select().from(schema.meta).where(eq(schema.meta.key, MERGED_KEY));
	try {
		const v = JSON.parse(row?.value ?? '[]');
		return new Set(Array.isArray(v) ? v.map(String) : []);
	} catch {
		return new Set();
	}
}

async function remember(db: DB, ids: string[]) {
	const all = [...new Set([...(await mergedIds(db)), ...ids])];
	const value = JSON.stringify(all);
	await db.insert(schema.meta).values({ key: MERGED_KEY, value }).onConflictDoUpdate({ target: schema.meta.key, set: { value } });
}

async function merge(db: DB, a: Row, b: Row, all: Row[]): Promise<boolean> {
	const { keep, drop, timing, hr } = planMerge(a, b);

	// Redo progression only when this ride's was the last to change the state.
	const later = all.some((r) => r.id !== keep.id && r.id !== drop.id && r.stateBefore && r.createdAt > keep.createdAt);
	const redo = keep.sessionId != null && keep.stateBefore != null && !later;

	let samples = streamOf(hr);
	if (hr !== keep && keep.sessionId != null && hr.startedAt != null) {
		// The other copy's clock: line it up with the ride timer like the import does.
		const [s] = await db.select({ phaseLog: schema.plannedSessions.phaseLog }).from(schema.plannedSessions).where(eq(schema.plannedSessions.id, keep.sessionId));
		let timerStart: number | null = null;
		try {
			timerStart = (JSON.parse(s?.phaseLog ?? '[]') as { startedAt: number }[])[0]?.startedAt ?? null;
		} catch {
			/* no timer record */
		}
		samples = alignToTimer(samples, new Date(hr.startedAt), timerStart);
	}

	const now = await getCardioState(db);
	if (redo) await saveCardioState(db, JSON.parse(keep.stateBefore!) as CardioState);
	const res = await logRide(
		db,
		{
			sessionId: keep.sessionId,
			date: keep.date,
			startedAt: timing.startedAt,
			durationS: timing.durationS,
			avgHr: samples.length > 10 ? null : (timing.avgHr ?? keep.avgHr),
			maxHr: samples.length > 10 ? null : (timing.maxHr ?? keep.maxHr),
			samples,
			rpe: keep.rpe,
			source: 'wahoo',
			externalId: null,
			note: [timing.note, keep.note, drop.note].find((n) => n && !/tickr offline/i.test(n)) ?? (timing.note || keep.note || null)
		},
		{ progress: redo }
	);
	if (!res) {
		if (redo) await saveCardioState(db, now);
		return false;
	}
	await db.delete(schema.loggedCardio).where(inArray(schema.loggedCardio.id, [keep.id, drop.id]));
	await db.update(schema.loggedCardio).set({ externalId: keep.externalId }).where(eq(schema.loggedCardio.id, res.loggedId));
	if (drop.externalId) await remember(db, [drop.externalId]);
	console.log(`[wahoo] merged duplicate rides ${keep.externalId} + ${drop.externalId}${redo ? ' (progression redone)' : ''}`);
	return true;
}

/** Merge every pair of overlapping Wahoo rides. Idempotent; returns how many merges ran. */
export async function mergeDuplicateRides(db: DB): Promise<number> {
	let merged = 0;
	for (let guard = 0; guard < 50; guard++) {
		const rows = (await db.select().from(schema.loggedCardio).where(eq(schema.loggedCardio.source, 'wahoo')))
			.filter((r) => r.startedAt != null)
			.sort((x, y) => x.startedAt! - y.startedAt!);
		let pair: [Row, Row] | null = null;
		for (let i = 0; i < rows.length && !pair; i++)
			for (let j = i + 1; j < rows.length && rows[j].startedAt! < rows[i].startedAt! + rows[i].durationS * 1000; j++)
				if (sameRide(rows[i], rows[j])) {
					pair = [rows[i], rows[j]];
					break;
				}
		if (!pair || !(await merge(db, pair[0], pair[1], rows))) break;
		merged++;
	}
	return merged;
}
