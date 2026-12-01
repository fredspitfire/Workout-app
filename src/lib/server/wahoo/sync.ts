/**
 * Pull new Wahoo workouts into the app (PLAN.md §9.7).
 *
 * For each workout not imported yet: fetch its summary, download the FIT file,
 * read the heart-rate stream, match it to the planned ride for that day, line the
 * stream up with the ride timer's record (if the timer was used), and log it —
 * which runs the analysis and progression. A workout with no planned ride that day
 * is kept as an "other" workout (shows in History, doesn't touch progression).
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { and, eq, gte, like, lte, sql } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { addDays, localIso } from '../../engine/dates.ts';
import type { HrSample } from '../../engine/cardio.ts';
import { logRide } from '../cardio/rides.ts';
import { parseFitHr } from './fit.ts';
import type { WahooApi, WahooWorkout } from './client.ts';
import { mergedIds, mergeDuplicateRides, sameRide } from './dedupe.ts';
import { sessionForRide, MATCH_NOTE } from '../cardio/match.ts';

type DB = LibSQLDatabase<typeof schema>;

export interface WahooSyncResult {
	imported: number;
	skipped: number;
	notes: string[];
	error?: string;
}

const num = (v: unknown): number | null => {
	const n = Number(v);
	return Number.isFinite(n) ? n : null;
};

/** Shift samples so t = 0 is when the ride timer started (drops anything before it). */
export function alignToTimer(samples: HrSample[], fitStart: Date, timerStartMs: number | null): HrSample[] {
	if (!timerStartMs) return samples;
	const offset = Math.round((timerStartMs - fitStart.getTime()) / 1000);
	if (Math.abs(offset) > 30 * 60) return samples; // implausible — keep the recording's own clock
	return samples.map((s) => ({ t: s.t - offset, bpm: s.bpm })).filter((s) => s.t >= 0);
}

/**
 * Wahoo workouts that aren't rides: a lifting session recorded with the TICKR
 * strap. Owner-requested 2026-11-29. Judged from the name in the workout list.
 * These go to `lift_hr` (heart rate shown with that day's lifts), never to rides.
 */
const NOT_A_RIDE = /strength/i;
export const isNonRide = (w: Pick<WahooWorkout, 'name'>): boolean => NOT_A_RIDE.test(w.name ?? '');

/** Remove non-ride Wahoo workouts filed as rides before the filter existed. Idempotent. */
export async function removeNonRides(db: DB): Promise<number> {
	const gone = await db
		.delete(schema.loggedCardio)
		.where(and(like(schema.loggedCardio.externalId, 'wahoo:%'), sql`lower(coalesce(${schema.loggedCardio.note}, '')) like '%strength%'`))
		.returning({ id: schema.loggedCardio.id });
	if (gone.length) console.log(`[wahoo] removed ${gone.length} non-ride workout(s)`);
	return gone.length;
}

export async function syncWahoo(db: DB, wahoo: WahooApi, now = new Date()): Promise<WahooSyncResult> {
	const out: WahooSyncResult = { imported: 0, skipped: 0, notes: [] };
	try {
		const workouts = await wahoo.listWorkouts();
		const merged = await mergedIds(db);
		for (const w of workouts) {
			const externalId = `wahoo:${w.id}`;
			if (merged.has(externalId)) continue; // folded into another copy of the same ride
			const [seen] = await db.select({ id: schema.loggedCardio.id }).from(schema.loggedCardio).where(eq(schema.loggedCardio.externalId, externalId));
			if (seen) continue;
			const start = new Date(w.starts);
			if (Number.isNaN(start.getTime())) continue;
			// Only look back two weeks — older history comes in through the one-time import.
			if (now.getTime() - start.getTime() > 14 * 86_400_000) continue;

			const r = await importWorkout(db, wahoo, w);
			if (r === 'pending') out.skipped++;
			else if (r) {
				out.imported++;
				out.notes.push(...r.notes);
			}
		}
		await db.update(schema.profile).set({ lastWahooSync: Date.now(), lastWahooError: null }).where(eq(schema.profile.id, 1));
		if (out.imported) console.log(`[wahoo] imported ${out.imported} workout(s)`);
	} catch (e) {
		out.error = (e as Error).message;
		console.error('[wahoo] sync failed:', out.error);
		await db.update(schema.profile).set({ lastWahooError: out.error.slice(0, 300) }).where(eq(schema.profile.id, 1));
	}
	return out;
}

/**
 * Import one Wahoo workout: summary, FIT heart-rate stream, match to that day's
 * planned ride (if any), then log it. 'pending' = Wahoo hasn't processed it yet;
 * null = nothing logged. Costs one rate-limited API call (the summary).
 */
export async function importWorkout(
	db: DB,
	wahoo: WahooApi,
	w: WahooWorkout
): Promise<{ notes: string[] } | 'pending' | null> {
	const externalId = `wahoo:${w.id}`;
	const [seen] = await db.select({ id: schema.loggedCardio.id }).from(schema.loggedCardio).where(eq(schema.loggedCardio.externalId, externalId));
	if (seen) return null;
	if (isNonRide(w)) return importLiftHr(db, wahoo, w);
	if ((await mergedIds(db)).has(externalId)) return null;
	const start = new Date(w.starts);
	if (Number.isNaN(start.getTime())) return null;

	const notes: string[] = [];
	const summary = await wahoo.summary(w.id);
	if (!summary) return 'pending'; // not processed by Wahoo yet; try again later
	let samples: HrSample[] | null = null;
	let fitStart: Date | null = null;
	let fitDuration = 0;
	if (summary.file?.url) {
		try {
			const fit = parseFitHr(await wahoo.download(summary.file.url));
			samples = fit.samples;
			fitStart = fit.start;
			fitDuration = fit.durationS;
		} catch (e) {
			notes.push(`Workout ${w.id}: couldn’t read the FIT file (${(e as Error).message}); using the summary only.`);
		}
	}

	const date = localIso(start);
	const durationS =
		num(summary.duration_active_accum) ?? num(summary.duration_total_accum) ?? (fitDuration || (num(w.minutes) ?? 0) * 60);

	// Another recording of a ride already logged (the strap's copy): no plan match,
	// the merge below folds it in. Otherwise find the planned ride it counts as.
	const nearby = await db
		.select({ startedAt: schema.loggedCardio.startedAt, durationS: schema.loggedCardio.durationS })
		.from(schema.loggedCardio)
		.where(and(eq(schema.loggedCardio.source, 'wahoo'), gte(schema.loggedCardio.date, addDays(date, -1)), lte(schema.loggedCardio.date, addDays(date, 1))));
	const copy = nearby.some((r) => sameRide(r, { startedAt: start.getTime(), durationS }));
	const match = copy ? null : await sessionForRide(db, date);
	const session = match?.session;
	if (match && match.how !== 'planned') notes.push(MATCH_NOTE[match.how]);

	let timerStart: number | null = null;
	if (session?.phaseLog) {
		try {
			timerStart = (JSON.parse(session.phaseLog) as { startedAt: number }[])[0]?.startedAt ?? null;
		} catch {
			/* no timer record */
		}
	}
	if (samples && fitStart) samples = alignToTimer(samples, fitStart, timerStart);

	const res = await logRide(db, {
		sessionId: session?.id ?? null,
		date,
		startedAt: start.getTime(),
		durationS,
		avgHr: samples ? null : num(summary.heart_rate_avg),
		samples,
		source: 'wahoo',
		externalId,
		note: w.name ?? null
	});
	// The strap's offline copy and the app's copy of one ride: fold them together.
	if (res && (await mergeDuplicateRides(db))) notes.push('Merged with another recording of the same ride.');
	return res ? { notes: [...notes, ...res.notes] } : null;
}

/**
 * A Wahoo strength workout: keep its heart rate (duration, average, max) for
 * that day's lifting session. Same API cost as a ride (one summary call).
 */
async function importLiftHr(db: DB, wahoo: WahooApi, w: WahooWorkout): Promise<{ notes: string[] } | 'pending' | null> {
	const externalId = `wahoo:${w.id}`;
	const [seen] = await db.select({ id: schema.liftHr.id }).from(schema.liftHr).where(eq(schema.liftHr.externalId, externalId));
	if (seen) return null;
	const start = new Date(w.starts);
	if (Number.isNaN(start.getTime())) return null;
	const summary = await wahoo.summary(w.id);
	if (!summary) return 'pending';

	let bpm: number[] = [];
	let fitDuration = 0;
	if (summary.file?.url) {
		try {
			const fit = parseFitHr(await wahoo.download(summary.file.url));
			bpm = fit.samples.map((s) => s.bpm).filter((b) => b > 0);
			fitDuration = fit.durationS;
		} catch {
			/* summary only */
		}
	}
	const durationS =
		num(summary.duration_active_accum) ?? num(summary.duration_total_accum) ?? (fitDuration || (num(w.minutes) ?? 0) * 60);
	const avgHr = bpm.length ? Math.round(bpm.reduce((a, b) => a + b, 0) / bpm.length) : num(summary.heart_rate_avg);
	const maxHr = bpm.length ? Math.max(...bpm) : null;

	await db.insert(schema.liftHr).values({
		date: localIso(start),
		startedAt: start.getTime(),
		durationS: Math.round(durationS),
		avgHr: avgHr === null ? null : Math.round(avgHr),
		maxHr,
		source: 'wahoo',
		externalId,
		note: w.name?.trim() || null
	});
	return { notes: [] };
}

/** How many Wahoo workouts have been imported (for the setup status line). */
export async function wahooImportedCount(db: DB): Promise<number> {
	const rows = await db.select({ id: schema.loggedCardio.id }).from(schema.loggedCardio).where(like(schema.loggedCardio.externalId, 'wahoo:%'));
	return rows.length;
}
