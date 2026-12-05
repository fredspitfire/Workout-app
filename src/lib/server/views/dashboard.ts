import { fail, redirect } from '@sveltejs/kit';
import { and, asc, eq, gte, lte, inArray } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { generatePlan, advanceWeek, reflowWeek, ensureCurrentWeek, currentWeekStart } from '#lib/server/plan/generatePlan.ts';
import { applyTweak } from '#lib/server/plan/applyTweak.ts';
import { applyCheckin, describeMoves, CHECKIN_LEVELS, type CheckinLevel } from '#lib/server/plan/checkin.ts';
import { rideView, logRide, getCardioState, zonesFor } from '#lib/server/cardio/rides.ts';
import { syncIfStale } from '#lib/server/jobs.ts';
import { adjustLiftSession, addDays, localIso, type Phase } from '#lib/engine/index.ts';
import type { Actions } from '@sveltejs/kit';

/** Shared by Today and Plan: the active block, this week, today's session, games, zones. */
export const loadDashboard = async () => {
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	if (!profile) throw redirect(303, '/setup');

	try {
		await syncIfStale(); // pick up calendar changes (capped at a few seconds)
	} catch (e) {
		console.error('[today] calendar sync failed', e);
	}
	try {
		await ensureCurrentWeek(db);
	} catch (e) {
		console.error('[today] auto-advance failed', e);
	}

	const today = localIso();
	const games = await db
		.select()
		.from(schema.datedEvents)
		.where(gte(schema.datedEvents.date, today))
		.orderBy(asc(schema.datedEvents.date));
	const fixedGameDays = (await db.select().from(schema.recurringCommitments)).map((c) => c.weekday);

	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));

	type WeekItem = {
		id: number;
		date: string;
		phase: string;
		status: string;
		kind: 'lift' | 'cardio';
		label: string;
		checkin: string | null;
	};
	let week: WeekItem[] = [];
	let weekStart: string | null = null;
	let busy: { date: string; label: string }[] = [];
	let session: typeof schema.plannedSessions.$inferSelect | null = null;
	let exercises: Array<{
		id: number;
		name: string;
		type: 'ramp' | 'straight';
		topWeight: number;
		repMin: number;
		repMax: number;
		sets: number;
		perSetIncrement: number | null;
		increment: number;
		isCompound: boolean;
	}> = [];
	let liftNotes: string[] = [];
	let ride: Awaited<ReturnType<typeof rideView>> = null;

	const cardioState = await getCardioState(db);
	const zones = zonesFor(profile);

	if (block) {
		weekStart = await currentWeekStart(db, block);
		const sessions = await db
			.select()
			.from(schema.plannedSessions)
			.where(eq(schema.plannedSessions.blockId, block.id))
			.orderBy(asc(schema.plannedSessions.date));
		const cardioRows = sessions.length
			? await db.select().from(schema.plannedCardio).where(inArray(schema.plannedCardio.sessionId, sessions.map((s) => s.id)))
			: [];
		const kindBy = new Map(cardioRows.map((c) => [c.sessionId, c.kind]));
		const rideLabel = (k?: string) =>
			k === 'intervals' ? 'Intervals' : k === 'shift' ? 'Shift intervals' : k === 'lthr_test' ? 'Zone test' : 'Zone 2 ride';
		week = sessions.map((s) => ({
			id: s.id,
			date: s.date,
			phase: s.phase,
			status: s.status,
			kind: s.kind,
			label: s.kind === 'lift' ? (s.template ?? 'Lift') : rideLabel(kindBy.get(s.id)),
			checkin: s.checkin
		}));

		busy = await db
			.select({ date: schema.busyBlocks.date, label: schema.busyBlocks.label })
			.from(schema.busyBlocks)
			.where(and(gte(schema.busyBlocks.date, weekStart), lte(schema.busyBlocks.date, addDays(weekStart, 6))));

		session = sessions.find((s) => s.date === today && s.status !== 'skipped') ?? null;

		if (session?.kind === 'lift') {
			const rows = await db
				.select({
					id: schema.plannedExercises.id,
					name: schema.exercises.name,
					type: schema.plannedExercises.prescriptionType,
					topWeight: schema.plannedExercises.topWeight,
					repMin: schema.plannedExercises.repMin,
					repMax: schema.plannedExercises.repMax,
					sets: schema.plannedExercises.sets,
					perSetIncrement: schema.plannedExercises.perSetIncrement,
					increment: schema.exercises.defaultIncrement,
					isCompound: schema.exercises.isCompound
				})
				.from(schema.plannedExercises)
				.innerJoin(schema.exercises, eq(schema.exercises.id, schema.plannedExercises.exerciseId))
				.where(eq(schema.plannedExercises.sessionId, session.id))
				.orderBy(asc(schema.plannedExercises.orderIndex));
			const adj = adjustLiftSession(rows, session.phase as Phase, {
				tired: session.checkin === 'tired',
				timeCapMin: session.checkin === 'short' ? session.timeCapMin : null
			});
			exercises = adj.exercises;
			liftNotes = adj.notes;
		} else if (session?.kind === 'cardio') {
			ride = await rideView(db, session, profile, cardioState);
		}
	}

	const [sugg] = await db.select().from(schema.meta).where(eq(schema.meta.key, 'hrmax_suggestion'));

	return {
		profile,
		block: block ?? null,
		weekStart,
		session,
		exercises,
		liftNotes,
		ride: ride ? { rx: ride.rx, base: ride.base, kind: ride.cardio.kind, checkRide: ride.cardio.checkRide } : null,
		week,
		busy,
		today,
		games,
		fixedGameDays,
		zones,
		cardioState,
		hrmaxSuggestion: sugg ? Number(sugg.value) : null,
		calendar: {
			configured: Boolean(profile.gamesCalendar),
			lastSync: profile.lastCalendarSync,
			error: profile.lastCalendarError
		}
	};
};

const num = (v: FormDataEntryValue | null, min: number, max: number): number | null => {
	if (v === null || String(v).trim() === '') return null;
	const n = Number(v);
	return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

/** Shared form actions; redirects go back to whichever page posted. */
export const dashboardActions = {
	generate: async ({ url }) => {
		try {
			await generatePlan(db);
		} catch (e) {
			console.error('[action generate]', e);
			return fail(500, { error: 'Couldn’t generate your plan. Please try again.' });
		}
		throw redirect(303, url.pathname);
	},
	tweak: async ({ request }) => {
		const text = String((await request.formData()).get('tweak') ?? '').trim();
		if (!text) return fail(400, { tweak: { ok: false, summary: 'Type a request first.', changed: 0 } });
		try {
			const result = await applyTweak(db, text);
			return { tweak: result };
		} catch (e) {
			console.error('[action tweak]', e);
			return fail(500, { tweak: { ok: false, summary: 'Couldn’t apply that — please try again.', changed: 0 } });
		}
	},
	advance: async ({ url }) => {
		try {
			await advanceWeek(db);
		} catch (e) {
			console.error('[action advance]', e);
			return fail(500, { error: 'Couldn’t advance the week. Please try again.' });
		}
		throw redirect(303, url.pathname);
	},
	addGame: async ({ request }) => {
		const f = await request.formData();
		const date = String(f.get('date') ?? '').trim();
		const label = String(f.get('label') ?? 'Game').trim().slice(0, 60) || 'Game';
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(400, { gameError: 'Pick a date.' });
		try {
			await db.insert(schema.datedEvents).values({ label, date, type: 'game', source: 'manual' });
			const moves = await reflowWeek(db); // re-place this week around the game (keeps the block)
			return { gameNote: moves.length ? describeMoves(moves) + '.' : 'Game added.' };
		} catch (e) {
			console.error('[action addGame]', e);
			return fail(500, { gameError: 'Couldn’t add that game. Please try again.' });
		}
	},
	removeGame: async ({ request }) => {
		const id = Number((await request.formData()).get('id'));
		try {
			if (id) await db.delete(schema.datedEvents).where(and(eq(schema.datedEvents.id, id), eq(schema.datedEvents.source, 'manual')));
			const moves = await reflowWeek(db);
			return { gameNote: moves.length ? describeMoves(moves) + '.' : 'Game removed.' };
		} catch (e) {
			console.error('[action removeGame]', e);
			return fail(500, { gameError: 'Couldn’t remove that game. Please try again.' });
		}
	},
	checkin: async ({ request }) => {
		const f = await request.formData();
		const sessionId = Number(f.get('sessionId'));
		const level = String(f.get('level')) as CheckinLevel;
		if (!Number.isInteger(sessionId) || !CHECKIN_LEVELS.includes(level)) return fail(400, { checkinMsg: 'Bad check-in.' });
		try {
			const r = await applyCheckin(db, sessionId, level, { source: 'tap', timeCapMin: num(f.get('timeCapMin'), 10, 180) });
			return { checkinMsg: r.summary };
		} catch (e) {
			console.error('[action checkin]', e);
			return fail(500, { checkinMsg: 'Couldn’t save that — please try again.' });
		}
	},
	logRide: async ({ request }) => {
		const f = await request.formData();
		const sessionId = Number(f.get('sessionId'));
		const minutes = num(f.get('minutes'), 1, 600);
		if (!Number.isInteger(sessionId) || minutes === null) return fail(400, { rideMsg: 'Enter how many minutes you rode.' });
		try {
			const r = await logRide(db, {
				sessionId,
				durationS: minutes * 60,
				avgHr: num(f.get('avgHr'), 40, 230),
				maxHr: num(f.get('maxHr'), 40, 230),
				secondHalfAvgHr: num(f.get('secondHalfAvgHr'), 40, 230),
				testAvgHr: num(f.get('testAvgHr'), 40, 230),
				rpe: num(f.get('rpe'), 1, 10),
				completedAllReps: f.get('completedAllReps') === null ? null : f.get('completedAllReps') === 'on',
				source: 'manual'
			});
			return { rideMsg: r ? ['Ride saved.', ...r.notes].join(' ') : 'Couldn’t save that ride.' };
		} catch (e) {
			console.error('[action logRide]', e);
			return fail(500, { rideMsg: 'Couldn’t save that ride — please try again.' });
		}
	},
	hrmax: async ({ request, url }) => {
		const f = await request.formData();
		const accept = f.get('accept') === '1';
		const value = num(f.get('value'), 120, 220);
		try {
			if (accept && value) await db.update(schema.profile).set({ hrmaxObserved: value, updatedAt: Date.now() }).where(eq(schema.profile.id, 1));
			await db.delete(schema.meta).where(eq(schema.meta.key, 'hrmax_suggestion'));
		} catch (e) {
			console.error('[action hrmax]', e);
			return fail(500, { error: 'Couldn’t update your max heart rate.' });
		}
		throw redirect(303, url.pathname);
	},
	zoneTest: async ({ request, url }) => {
		// Swap today's ride for the 30-min zone test (owner's choice).
		const sessionId = Number((await request.formData()).get('sessionId'));
		if (!Number.isInteger(sessionId)) return fail(400, { rideMsg: 'Bad request.' });
		await db
			.update(schema.plannedCardio)
			.set({ kind: 'lthr_test', prescription: null })
			.where(eq(schema.plannedCardio.sessionId, sessionId));
		throw redirect(303, url.pathname);
	}
} satisfies Actions;
