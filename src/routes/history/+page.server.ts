import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '$lib/server/db';
import { latestWeight } from '$lib/server/body/stats';
import type { PageServerLoad } from './$types';

const PAGE = 40;
const MAX_DAYS = 2000;

/**
 * Recent training days, each with its exercises and logged sets (app + imported),
 * rides, and any heart rate recorded while lifting. `?n=` loads more days
 * ("Show older days").
 */
export const load: PageServerLoad = async ({ url }) => {
	const n = Math.min(MAX_DAYS, Math.max(PAGE, Number(url.searchParams.get('n')) || PAGE));
	// Every training date, newest first: lifts, rides, or lift heart rate.
	const all = await db.all<{ date: string }>(sql`
		SELECT date FROM logged_sets UNION SELECT date FROM logged_cardio UNION SELECT date FROM lift_hr
		ORDER BY date DESC LIMIT ${n + 1}`);
	const hasMore = all.length > n;
	const dates = all.slice(0, n).map((r) => r.date);
	const body = await latestWeight(db);
	if (dates.length === 0) return { days: [], hasMore: false, n, body };
	const rides = await db.select().from(schema.loggedCardio).where(inArray(schema.loggedCardio.date, dates));
	const liftHr = await db.select().from(schema.liftHr).where(inArray(schema.liftHr.date, dates));
	const rideView = (r: (typeof rides)[number]) => ({
		kind: r.kind,
		minutes: Math.round(r.durationS / 60),
		avgHr: r.avgHr,
		maxHr: r.maxHr,
		drift: r.drift,
		rpe: r.rpe,
		source: r.source,
		zones: r.timeInZones ? (JSON.parse(r.timeInZones) as Record<string, number>) : null
	});

	const rows = await db
		.select({
			date: schema.loggedSets.date,
			exerciseId: schema.loggedSets.exerciseId,
			name: schema.exercises.name,
			weight: schema.loggedSets.weight,
			reps: schema.loggedSets.reps,
			source: schema.loggedSets.source
		})
		.from(schema.loggedSets)
		.innerJoin(schema.exercises, eq(schema.exercises.id, schema.loggedSets.exerciseId))
		.where(inArray(schema.loggedSets.date, dates))
		.orderBy(desc(schema.loggedSets.date), asc(schema.loggedSets.exerciseId), asc(schema.loggedSets.setIndex));

	// Group rows → date → exercise → sets.
	type Ex = { name: string; source: string; cardio: boolean; sets: { weight: number; reps: number }[] };
	// Imported JEFIT cardio is stored as weight 0 with the duration (seconds) in reps.
	const CARDIO = /cycl|bike|ride|run|row|walk|ellip|treadmill|cardio|stair|swim|skat/i;
	const byDate = new Map<string, Map<number, Ex>>();
	for (const r of rows) {
		if (!byDate.has(r.date)) byDate.set(r.date, new Map());
		const exMap = byDate.get(r.date)!;
		if (!exMap.has(r.exerciseId)) {
			const name = r.name.trim();
			exMap.set(r.exerciseId, { name: name || 'Cardio', source: r.source, cardio: !name || CARDIO.test(name), sets: [] });
		}
		exMap.get(r.exerciseId)!.sets.push({ weight: r.weight, reps: r.reps });
	}

	const days = dates.map((date) => {
		const all = byDate.has(date) ? [...byDate.get(date)!.values()] : [];
		// A "cardio" row only counts as cardio when no real load was logged.
		const isCardio = (e: Ex) => e.cardio && e.sets.every((s) => !s.weight);
		return {
			date,
			exercises: all.filter((e) => !isCardio(e)).map(({ name, source, sets }) => ({ name, source, sets })),
			importedCardio: all.filter(isCardio).map((e) => ({
				name: e.name,
				minutes: Math.round(e.sets.reduce((t, s) => t + (s.reps || 0), 0) / 60)
			})),
			rides: rides.filter((r) => r.date === date).map(rideView),
			liftHr: liftHr
				.filter((h) => h.date === date)
				.map((h) => ({ minutes: Math.round(h.durationS / 60), avgHr: h.avgHr, maxHr: h.maxHr, source: h.source }))
		};
	});

	return { days, hasMore, n, body };
};
