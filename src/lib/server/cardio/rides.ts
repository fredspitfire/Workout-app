/**
 * Ride service: turns the cardio engine's pure functions into app behaviour —
 * today's ride prescription (with the check-in applied), logging a ride (by hand
 * or from Wahoo), analysing it, progressing the cardio state, and updating zones.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { eq } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import {
	resolveZones,
	prescribeRide,
	adjustRide,
	initialCardioState,
	progressRide,
	hrDrift,
	timeInZones,
	sustainedMax,
	averageHr,
	hrr1,
	stepTimeline,
	intervalHits,
	lthrFromTest,
	checkRideHr,
	isWeekend,
	localIso,
	CARDIO_DEFAULTS,
	type CardioState,
	type CardioKind,
	type HrSample,
	type RidePrescription,
	type RideOutcome,
	type Zones,
	type Phase
} from '../../engine/index.ts';

type DB = LibSQLDatabase<typeof schema>;
type Profile = typeof schema.profile.$inferSelect;
type Session = typeof schema.plannedSessions.$inferSelect;
type CardioRow = typeof schema.plannedCardio.$inferSelect;

export async function getCardioState(db: DB): Promise<CardioState> {
	const [row] = await db.select().from(schema.cardioState).where(eq(schema.cardioState.id, 1));
	if (!row) {
		const s = initialCardioState();
		await db.insert(schema.cardioState).values({ id: 1, ...s }).onConflictDoNothing();
		return s;
	}
	return {
		z2ShortMin: row.z2ShortMin,
		z2LongMin: row.z2LongMin,
		z2Streak: row.z2Streak,
		z2LastStepWeek: row.z2LastStepWeek,
		intervalLevel: row.intervalLevel,
		shiftLevel: row.shiftLevel,
		hardLastStepWeek: row.hardLastStepWeek
	};
}

export async function saveCardioState(db: DB, s: CardioState) {
	await db
		.insert(schema.cardioState)
		.values({ id: 1, ...s, updatedAt: Date.now() })
		.onConflictDoUpdate({ target: schema.cardioState.id, set: { ...s, updatedAt: Date.now() } });
}

export function zonesFor(profile: Profile): Zones | null {
	return resolveZones(profile);
}

export interface RideView {
	session: Session;
	cardio: CardioRow;
	/** Engine prescription with the check-in applied. */
	rx: RidePrescription;
	/** The un-adjusted prescription, for "instead of" notes. */
	base: RidePrescription;
	zones: Zones | null;
}

/** The ride to do for a cardio session (frozen snapshot if it already started). */
export async function rideView(db: DB, session: Session, profile: Profile, state?: CardioState): Promise<RideView | null> {
	const [cardio] = await db.select().from(schema.plannedCardio).where(eq(schema.plannedCardio.sessionId, session.id));
	if (!cardio) return null;
	const zones = zonesFor(profile);
	const st = state ?? (await getCardioState(db));
	const phase = session.phase as Phase;
	const weekend = isWeekend(session.date);

	if (cardio.prescription) {
		const rx = JSON.parse(cardio.prescription) as RidePrescription;
		return { session, cardio, rx, base: rx, zones };
	}
	const base = prescribeRide({ kind: cardio.kind as CardioKind, phase, weekend, state: st, zones, checkRide: cardio.checkRide });
	const rx = adjustRide(
		base,
		{ tired: session.checkin === 'tired', timeCapMin: session.checkin === 'short' ? session.timeCapMin : null },
		{ phase, weekend, state: st, zones }
	);
	return { session, cardio, rx, base, zones };
}

export interface LogRideInput {
	sessionId?: number | null;
	date?: string;
	startedAt?: number | null;
	durationS: number;
	avgHr?: number | null;
	maxHr?: number | null;
	/** Manual logs: average HR over the second half (for drift). */
	secondHalfAvgHr?: number | null;
	samples?: HrSample[] | null;
	rpe?: number | null;
	/** Manual intervals: did you finish every rep? */
	completedAllReps?: boolean | null;
	/** Manual zone test: average HR of the last 20 min, if read off the watch. */
	testAvgHr?: number | null;
	source: 'manual' | 'wahoo';
	externalId?: string | null;
	note?: string | null;
}

export interface LogRideResult {
	loggedId: number;
	notes: string[];
}

/**
 * Save a ride, analyse it, and update progression and zones. Idempotent per
 * Wahoo workout (externalId). Marks the planned session completed.
 */
export async function logRide(db: DB, input: LogRideInput, opts: { progress?: boolean } = {}): Promise<LogRideResult | null> {
	const progress = opts.progress ?? true;
	if (input.externalId) {
		const [dup] = await db.select({ id: schema.loggedCardio.id }).from(schema.loggedCardio).where(eq(schema.loggedCardio.externalId, input.externalId));
		if (dup) return null;
	}
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	if (!profile) return null;
	const state = await getCardioState(db);

	let session: Session | undefined;
	let view: RideView | null = null;
	if (input.sessionId) {
		[session] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.id, input.sessionId));
		if (session) view = await rideView(db, session, profile, state);
	}
	const kind: CardioKind | 'other' = view?.rx.kind ?? 'other';
	const zones = view?.zones ?? zonesFor(profile);
	const samples = input.samples && input.samples.length > 10 ? input.samples : null;
	const notes: string[] = [];

	// ---- analysis
	const avgHr = input.avgHr ?? (samples ? averageHr(samples) : null);
	const maxHr = input.maxHr ?? (samples ? Math.max(...samples.map((s) => s.bpm)) : null);
	let drift: number | null = null;
	let tiz: ReturnType<typeof timeInZones> | null = null;
	let checkHr: number | null = null;
	let hits: boolean[] | null = null;
	let recovery: number | null = null;
	let testLthr: number | null = null;

	const timeline = view ? stepTimeline(view.rx.steps) : [];
	if (samples) {
		if (zones) tiz = timeInZones(samples, zones);
		if (kind === 'z2') {
			const steady = timeline.find((x) => x.step.type === 'steady' && x.step.label === 'Zone 2');
			drift = hrDrift(samples, Math.max(300, steady?.from ?? 0));
			if (view?.cardio.checkRide) checkHr = checkRideHr(samples);
		}
		if (kind === 'intervals' || kind === 'shift') {
			hits = intervalHits(samples, timeline);
			const lastWork = [...timeline].reverse().find((x) => x.step.type === 'work');
			if (lastWork) recovery = hrr1(samples, lastWork.to);
		}
		if (kind === 'lthr_test') {
			const test = timeline.find((x) => x.step.type === 'test');
			testLthr = lthrFromTest(samples, test?.from ?? CARDIO_DEFAULTS.lthrTest.warmupS);
		}
	} else if (kind === 'z2' && avgHr && input.secondHalfAvgHr) {
		// Manual: first-half average from the overall and second-half averages.
		const first = 2 * avgHr - input.secondHalfAvgHr;
		if (first > 0) drift = Math.round(((input.secondHalfAvgHr - first) / first) * 1000) / 10;
	}
	if (kind === 'lthr_test' && !testLthr && input.testAvgHr) testLthr = Math.round(input.testAvgHr);

	const date = input.date ?? session?.date ?? localIso();
	const [row] = await db
		.insert(schema.loggedCardio)
		.values({
			sessionId: session?.id ?? null,
			date,
			startedAt: input.startedAt ?? null,
			durationS: Math.round(input.durationS),
			avgHr,
			maxHr,
			drift,
			hrr1: recovery,
			timeInZones: tiz ? JSON.stringify(tiz) : null,
			checkRideHr: checkHr,
			rpe: input.rpe ?? session?.rpe ?? null,
			kind,
			source: input.source,
			externalId: input.externalId ?? null,
			hrStream: samples ? JSON.stringify(samples.map((s) => [s.t, s.bpm])) : null,
			note: input.note ?? null,
			stateBefore: progress && view && kind !== 'other' ? JSON.stringify(state) : null
		})
		.returning({ id: schema.loggedCardio.id });

	// ---- mark done + freeze what was prescribed
	if (session && view) {
		await db.update(schema.plannedSessions).set({ status: 'completed', rpe: input.rpe ?? session.rpe }).where(eq(schema.plannedSessions.id, session.id));
		await db.update(schema.plannedCardio).set({ prescription: JSON.stringify(view.rx) }).where(eq(schema.plannedCardio.id, view.cardio.id));
	}

	// ---- progression
	if (progress && view && kind !== 'other') {
		const rpe = input.rpe ?? session?.rpe ?? null;
		let outcome: RideOutcome;
		if (kind === 'z2') {
			const steadyS = tiz ? Object.values(tiz).reduce((a, b) => a + b, 0) : 0;
			const inZone = tiz && steadyS > 0 ? (tiz.z1 + tiz.z2) / steadyS : avgHr && zones ? (avgHr <= zones.z2[1] ? 1 : 0) : null;
			outcome = { kind, completion: input.durationS / 60 / view.rx.minutes, drift, rpe, inZone };
		} else if (kind === 'lthr_test') {
			outcome = { kind, lthr: testLthr };
		} else {
			const plannedReps = view.rx.steps.filter((s) => s.type === 'work').length;
			const completedAll = input.completedAllReps ?? (hits ? hits.length === plannedReps : input.durationS / 60 >= view.rx.minutes * 0.9);
			outcome = { kind, completedAllReps: completedAll, hits, rpe };
		}
		const weekKey = (await weekKeyFor(db, session!)) ?? date;
		const res = progressRide(state, outcome, { phase: session!.phase as Phase, weekKey });
		await saveCardioState(db, res.state);
		notes.push(res.note);
		if (res.newLthr) {
			await db.update(schema.profile).set({ lthr: res.newLthr, lthrTestedAt: date, updatedAt: Date.now() }).where(eq(schema.profile.id, 1));
		}
		if (view.rx.kind !== view.base.kind) notes.push('Logged as the adjusted ride.');
	}

	// ---- max HR seen (sustained) — suggest, never silently change zones
	if (samples && zones) {
		const peak = sustainedMax(samples);
		const known = zones.hrmax ?? 0;
		if (peak && peak > known && peak <= 220) {
			await db
				.insert(schema.meta)
				.values({ key: 'hrmax_suggestion', value: String(peak) })
				.onConflictDoUpdate({ target: schema.meta.key, set: { value: String(peak) } });
			notes.push(`New max heart rate seen: ${peak} bpm. Confirm it on Today to update your zones.`);
		}
	}
	return { loggedId: row.id, notes };
}

async function weekKeyFor(db: DB, session: Session): Promise<string | null> {
	const [b] = await db.select({ w: schema.blocks.weekStartDate }).from(schema.blocks).where(eq(schema.blocks.id, session.blockId));
	return b?.w ?? null;
}

/** Freeze a ride's prescription when the timer starts, so a mid-ride check-in can't change it. */
export async function startRide(db: DB, sessionId: number): Promise<RideView | null> {
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	const [session] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.id, sessionId));
	if (!profile || !session || session.kind !== 'cardio') return null;
	const view = await rideView(db, session, profile);
	if (!view) return null;
	if (!view.cardio.prescription) {
		await db.update(schema.plannedCardio).set({ prescription: JSON.stringify(view.rx) }).where(eq(schema.plannedCardio.id, view.cardio.id));
	}
	if (!session.startedAt) await db.update(schema.plannedSessions).set({ startedAt: Date.now() }).where(eq(schema.plannedSessions.id, sessionId));
	return view;
}
