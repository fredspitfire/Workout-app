import { redirect, fail } from '@sveltejs/kit';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { advanceWeek } from '#lib/server/plan/generatePlan.ts';
import { topAchieved, adjustLiftSession, liftVerdict, carryResult, estimateOn, updateEstimate, epley, rirFor, type WorkingSet, type Phase } from '#lib/engine/index.ts';
import { estimateBefore } from '#lib/server/plan/estimates.ts';
import { loadSetRows, liftForId } from '#lib/server/progress/data.ts';
import { loadContext } from '#lib/server/plan/generatePlan.ts';
import { alternativesFor, swapPlanned, blockedIds, setBlocked, replaceBlocked, addPreferred, refreshRepsOnly } from '#lib/server/plan/library.ts';
import { imageId } from '#lib/server/exerciseImages.ts';
import { orderByGroup } from '#lib/supersets.ts';
import { summarizeLifts, bestsOf, type Bests } from '#lib/progress.ts';
import type { PageServerLoad, Actions } from './$types';

const isoDate = (d: Date) =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const load: PageServerLoad = async ({ url }) => {
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	if (!profile) throw redirect(303, '/setup');

	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));
	if (!block) throw redirect(303, '/');

	// Default to today's session; ?session=<id> opens a specific one (start early).
	const sessionId = url.searchParams.get('session');
	const today = isoDate(new Date());
	const [session] = sessionId
		? await db
				.select()
				.from(schema.plannedSessions)
				.where(and(eq(schema.plannedSessions.blockId, block.id), eq(schema.plannedSessions.id, Number(sessionId))))
		: await db
				.select()
				.from(schema.plannedSessions)
				.where(
					and(
						eq(schema.plannedSessions.blockId, block.id),
						eq(schema.plannedSessions.date, today),
						eq(schema.plannedSessions.kind, 'lift')
					)
				);
	if (!session || session.kind !== 'lift') throw redirect(303, '/'); // nothing to log here

	const planned = await db
		.select({
			plannedId: schema.plannedExercises.id,
			supersetGroup: schema.plannedExercises.supersetGroup,
			exerciseId: schema.plannedExercises.exerciseId,
			name: schema.exercises.name,
			type: schema.plannedExercises.prescriptionType,
			topWeight: schema.plannedExercises.topWeight,
			repMin: schema.plannedExercises.repMin,
			repMax: schema.plannedExercises.repMax,
			sets: schema.plannedExercises.sets,
			perSetIncrement: schema.plannedExercises.perSetIncrement,
			restSeconds: schema.plannedExercises.restSeconds,
			increment: schema.exercises.defaultIncrement,
			equipmentType: schema.exercises.equipmentType,
			isCompound: schema.exercises.isCompound,
			group: schema.exercises.substitutionGroup,
			muscle: schema.exercises.primaryMuscle
		})
		.from(schema.plannedExercises)
		.innerJoin(schema.exercises, eq(schema.exercises.id, schema.plannedExercises.exerciseId))
		.where(eq(schema.plannedExercises.sessionId, session.id))
		.orderBy(asc(schema.plannedExercises.orderIndex));

	// Apply today's check-in (tired / short on time) to what's shown and logged.
	// Superset members sit next to each other.
	const { exercises, notes } = adjustLiftSession(orderByGroup(planned), session.phase as Phase, {
		tired: session.checkin === 'tired',
		timeCapMin: session.checkin === 'short' ? session.timeCapMin : null
	});

	const history: Record<number, HistoryDay[]> = {};
	for (const ex of exercises) history[ex.exerciseId] = await recentHistory(ex.exerciseId);

	// All-time bests per lift (spelling variants folded), for the live PR badge.
	// Only sets logged before this session count.
	const lifts = summarizeLifts((await loadSetRows(db)).filter((r) => r.date < session.date));
	const bests: Record<number, Bests | null> = {};
	for (const ex of exercises) bests[ex.exerciseId] = bestsOf(liftForId(lifts, ex.exerciseId));

	// Reference pictures, and what each exercise can be swapped for.
	const ctx = await loadContext(db);
	const images: Record<number, string | null> = {};
	const swaps: Record<number, SwapOption[]> = {};
	for (const ex of exercises) {
		images[ex.exerciseId] = imageId(ex.name);
		swaps[ex.exerciseId] = swapOptions(ctx, { id: ex.exerciseId, group: ex.group, muscle: ex.muscle, compound: ex.isCompound }, exercises.map((e) => e.exerciseId));
	}

	return { profile, block, session, exercises, history, notes, bests, images, swaps };
};

type HistoryDay = { date: string; sets: { weight: number; reps: number }[] };
export type SwapOption = { id: number; name: string; equipment: string; mine: boolean };

/** Recent history of one lift: its last 3 sessions (app + imported). */
async function recentHistory(exerciseId: number): Promise<HistoryDay[]> {
	const rows = await db
		.select({ date: schema.loggedSets.date, weight: schema.loggedSets.weight, reps: schema.loggedSets.reps })
		.from(schema.loggedSets)
		.where(eq(schema.loggedSets.exerciseId, exerciseId))
		.orderBy(desc(schema.loggedSets.date), asc(schema.loggedSets.setIndex))
		.limit(50);
	const byDate = new Map<string, { weight: number; reps: number }[]>();
	for (const r of rows) {
		if (!byDate.has(r.date)) byDate.set(r.date, []);
		byDate.get(r.date)!.push({ weight: r.weight, reps: r.reps });
	}
	return [...byDate.entries()].slice(0, 3).map(([date, sets]) => ({ date, sets }));
}

function swapOptions(
	ctx: Awaited<ReturnType<typeof loadContext>>,
	ex: { id: number; group: string | null; muscle: string; compound: boolean },
	inSession: number[]
): SwapOption[] {
	return alternativesFor(ex, ctx, 12)
		.filter((e) => !inSession.includes(e.id))
		.slice(0, 8)
		.map((e) => ({ id: e.id, name: e.name, equipment: e.equipmentType, mine: e.hasHistory }));
}

interface FinishPayload {
	sessionId: number;
	date: string;
	exercises: Array<{ exerciseId: number; repTarget: number; sets: Array<{ weight: number; reps: number }> }>;
}

export const actions: Actions = {
	/**
	 * Swap one exercise of this session for another (quick swap). With `block`,
	 * the old one also goes on the can't-do list: it's swapped out of the rest of
	 * the week and never planned again.
	 */
	swap: async ({ request }) => {
		const f = await request.formData();
		const plannedId = Number(f.get('plannedId'));
		const newId = Number(f.get('exerciseId'));
		const block = f.get('block') === 'on';
		if (!Number.isInteger(plannedId) || !Number.isInteger(newId)) return fail(400, { error: 'Unknown exercise.' });
		const [row] = await db.select().from(schema.plannedExercises).where(eq(schema.plannedExercises.id, plannedId));
		if (!row) return fail(400, { error: 'Unknown exercise.' });
		const oldId = row.exerciseId;
		const res = await swapPlanned(db, plannedId, newId);
		if (!res) return fail(400, { error: 'Can’t swap to that one.' });
		await addPreferred(db, newId); // your pick comes first in this slot from now on
		if (block) {
			await setBlocked(db, [...(await blockedIds(db)), oldId]);
			await replaceBlocked(db);
		}

		const [ex] = await db.select().from(schema.exercises).where(eq(schema.exercises.id, newId));
		const [session] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.id, row.sessionId));
		const inSession = (await db.select({ id: schema.plannedExercises.exerciseId }).from(schema.plannedExercises).where(eq(schema.plannedExercises.sessionId, row.sessionId))).map((r) => r.id);
		const lifts = summarizeLifts((await loadSetRows(db)).filter((r) => r.date < (session?.date ?? '9999')));
		return {
			swapped: {
				exerciseId: ex.id,
				name: ex.name,
				topWeight: res.topWeight,
				repMin: res.repMin,
				repMax: res.repMax,
				increment: ex.defaultIncrement,
				equipmentType: ex.equipmentType,
				isCompound: ex.isCompound,
				image: imageId(ex.name),
				history: await recentHistory(ex.id),
				bests: bestsOf(liftForId(lifts, ex.id)),
				swaps: swapOptions(await loadContext(db), { id: ex.id, group: ex.substitutionGroup, muscle: ex.primaryMuscle, compound: ex.isCompound }, inSession)
			}
		};
	},
	finish: async ({ request }) => {
		const form = await request.formData();
		let payload: FinishPayload;
		try {
			payload = JSON.parse(String(form.get('payload') ?? ''));
		} catch {
			return fail(400, { error: 'bad payload' });
		}

		// Validate the client-supplied payload before it touches the DB. Everything is
		// parameterized (no injection risk), but this keeps out NaN/negative/garbage
		// rows and bad ids that would corrupt history or wedge the follow-up steps.
		if (
			!Number.isInteger(payload.sessionId) ||
			payload.sessionId <= 0 ||
			!/^\d{4}-\d{2}-\d{2}$/.test(String(payload.date)) ||
			!Array.isArray(payload.exercises)
		) {
			return fail(400, { error: 'bad payload' });
		}
		const cleanExercises = payload.exercises
			.filter((ex) => Number.isInteger(ex.exerciseId) && ex.exerciseId > 0)
			.map((ex) => ({
				exerciseId: ex.exerciseId,
				repTarget: Number.isFinite(ex.repTarget) ? ex.repTarget : 0,
				sets: (Array.isArray(ex.sets) ? ex.sets : [])
					.filter((s) => Number.isFinite(s.weight) && s.weight >= 0 && Number.isFinite(s.reps) && s.reps >= 0)
					.map((s) => ({ weight: s.weight, reps: Math.round(s.reps) }))
			}));

		// 1. Persist the essential result atomically: every logged set + the session
		//    marked done. In one transaction so a mid-write failure can't leave the
		//    session "done" with no sets, or half-inserted sets that a retry doubles.
		const rows = cleanExercises.flatMap((ex) =>
			ex.sets.map((s, i) => ({
				sessionId: payload.sessionId,
				exerciseId: ex.exerciseId,
				date: payload.date,
				setIndex: i,
				weight: s.weight,
				reps: s.reps,
				source: 'app' as const
			}))
		);
		try {
			await db.transaction(async (tx) => {
				if (rows.length > 0) await tx.insert(schema.loggedSets).values(rows);
				await tx
					.update(schema.plannedSessions)
					.set({ status: 'completed' })
					.where(eq(schema.plannedSessions.id, payload.sessionId));
			});
		} catch (e) {
			console.error('[workout finish] failed to persist session', payload.sessionId, e);
			return fail(500, { error: 'Couldn’t save your workout. Please try again.' });
		}

		// 2. Derived follow-ups (below) are best-effort: the workout is already saved,
		//    so a failure here must NOT 500 the user or tempt a re-submit. Log and move
		//    on — these self-heal on the next finish / plan generation.
		try {
			// What each lift earned. Flat sets: the weight goes up next time only when
			// every set reached the top of the range (engine liftVerdict/gatedWeight).
			const [session] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.id, payload.sessionId));
			const planned = session
				? await db
						.select({
							exerciseId: schema.plannedExercises.exerciseId,
							type: schema.plannedExercises.prescriptionType,
							topWeight: schema.plannedExercises.topWeight,
							repMin: schema.plannedExercises.repMin,
							repMax: schema.plannedExercises.repMax,
							sets: schema.plannedExercises.sets,
							increment: schema.exercises.defaultIncrement,
							isCompound: schema.exercises.isCompound
						})
						.from(schema.plannedExercises)
						.innerJoin(schema.exercises, eq(schema.exercises.id, schema.plannedExercises.exerciseId))
						.where(eq(schema.plannedExercises.sessionId, session.id))
				: [];
			// The targets as shown that day (a tired check-in lowers them).
			const tired = session?.checkin === 'tired';
			const shown = session ? adjustLiftSession(planned, session.phase as Phase, { tired }).exercises : [];
			const loading = session && session.phase !== 'deload';

			for (const ex of cleanExercises) {
				if (!ex.sets.length) continue;
				const [existing] = await db
					.select()
					.from(schema.exerciseState)
					.where(eq(schema.exerciseState.exerciseId, ex.exerciseId));
				const target = shown.find((p) => p.exerciseId === ex.exerciseId);
				let earned: Partial<typeof schema.exerciseState.$inferInsert> = {};
				if (target && loading) {
					let verdict = liftVerdict(ex.sets, { weight: target.topWeight, sets: target.sets, repMin: target.repMin, repMax: target.repMax });
					if (tired && verdict === 'progress') verdict = 'hold'; // a tired day never moves the weight up
					const r = carryResult(target.topWeight, verdict, existing?.consecutiveMisses ?? 0);
					earned = { blockId: session!.blockId, lastWeight: r.last.weight, lastVerdict: r.last.verdict, consecutiveMisses: r.stalls };
				}
				// The strength estimate: from before today (time off taken off), then
				// what today showed (engine/strength.ts).
				const prior = await estimateBefore(db, ex.exerciseId, payload.date);
				const base = prior ? estimateOn(prior, payload.date) : 0;
				const est = target
					? updateEstimate(base, ex.sets, { weight: target.topWeight, repMin: target.repMin, repMax: target.repMax, rir: rirFor(session!.phase as Phase) })
					: Math.max(base, ...ex.sets.map((s) => epley(s.weight, s.reps)));
				if (est > 0) earned = { ...earned, estimate: est, estimateAt: payload.date };
				// The working max only ever RISES: a light On-Ramp day mustn't drag it down.
				const achieved = topAchieved(ex.sets as WorkingSet[], ex.repTarget);
				if (!existing) {
					if (achieved > 0 || Object.keys(earned).length)
						await db.insert(schema.exerciseState).values({
							exerciseId: ex.exerciseId,
							currentTop: achieved > 0 ? achieved : (target?.topWeight ?? 0),
							lastRepTarget: ex.repTarget,
							...earned
						});
				} else {
					const raise = achieved > existing.currentTop ? { currentTop: achieved, lastRepTarget: ex.repTarget } : {};
					if (Object.keys(raise).length || Object.keys(earned).length)
						await db
							.update(schema.exerciseState)
							.set({ ...raise, ...earned, updatedAt: Date.now() })
							.where(eq(schema.exerciseState.id, existing.id));
				}
			}
			// Reps-only lifts later this week build on today's reps.
			await refreshRepsOnly(db);
			// If that was the last session of the week, advance the block (progress the
			// weights; the engine extends the phase instead if sessions were missed).
			const [sess] = await db
				.select({ blockId: schema.plannedSessions.blockId })
				.from(schema.plannedSessions)
				.where(eq(schema.plannedSessions.id, payload.sessionId));
			if (sess) {
				const remaining = await db
					.select({ id: schema.plannedSessions.id })
					.from(schema.plannedSessions)
					.where(and(eq(schema.plannedSessions.blockId, sess.blockId), ne(schema.plannedSessions.status, 'completed')));
				if (remaining.length === 0) await advanceWeek(db);
			}

		} catch (e) {
			console.error('[workout finish] post-save follow-up failed (workout was saved)', e);
		}

		throw redirect(303, '/');
	}
};
