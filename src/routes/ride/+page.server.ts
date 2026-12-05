import { redirect, fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { rideView, startRide, logRide } from '#lib/server/cardio/rides.ts';
import type { PageServerLoad, Actions } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const sessionId = Number(url.searchParams.get('session'));
	if (!Number.isInteger(sessionId) || sessionId <= 0) throw redirect(303, '/');
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	const [session] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.id, sessionId));
	if (!profile || !session || session.kind !== 'cardio') throw redirect(303, '/');
	const view = await rideView(db, session, profile);
	if (!view) throw redirect(303, '/');
	const [logged] = await db.select({ id: schema.loggedCardio.id }).from(schema.loggedCardio).where(eq(schema.loggedCardio.sessionId, sessionId));
	return {
		session: { id: session.id, date: session.date, status: session.status, rpe: session.rpe, startedAt: session.startedAt },
		rx: view.rx,
		zones: view.zones,
		wahooPackage: profile.wahooPackage,
		hasRideData: Boolean(logged)
	};
};

const PHASE_LOG_MAX = 20_000;

export const actions: Actions = {
	start: async ({ request }) => {
		const sessionId = Number((await request.formData()).get('sessionId'));
		if (!Number.isInteger(sessionId)) return fail(400, { msg: 'Bad request.' });
		const v = await startRide(db, sessionId);
		if (!v) return fail(400, { msg: 'That ride isn’t available.' });
		return { started: true };
	},
	finish: async ({ request }) => {
		const f = await request.formData();
		const sessionId = Number(f.get('sessionId'));
		const rpeRaw = Number(f.get('rpe'));
		const rpe = Number.isInteger(rpeRaw) && rpeRaw >= 1 && rpeRaw <= 10 ? rpeRaw : null;
		const phaseLog = String(f.get('phaseLog') ?? '');
		const elapsedS = Math.max(0, Math.min(6 * 3600, Math.round(Number(f.get('elapsedS')) || 0)));
		const completedAll = f.get('completedAll') === '1';
		const saveNow = f.get('saveNow') === '1';
		if (!Number.isInteger(sessionId)) return fail(400, { msg: 'Bad request.' });

		// Keep the timer's record of what was actually done (for lining up the Wahoo HR later).
		let log: string | null = null;
		try {
			if (phaseLog && phaseLog.length < PHASE_LOG_MAX && Array.isArray(JSON.parse(phaseLog))) log = phaseLog;
		} catch {
			/* ignore a malformed log */
		}
		await db.update(schema.plannedSessions).set({ rpe, phaseLog: log }).where(eq(schema.plannedSessions.id, sessionId));

		if (saveNow) {
			// No Wahoo recording — save the ride from the timer alone.
			const r = await logRide(db, { sessionId, durationS: elapsedS, rpe, completedAllReps: completedAll, source: 'manual' });
			return { msg: r ? ['Ride saved.', ...r.notes].join(' ') : 'Couldn’t save the ride.', saved: true };
		}
		return { msg: 'Effort saved. Your Wahoo ride will sync with the heart-rate data shortly.', saved: false };
	}
};
