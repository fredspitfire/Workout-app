import { asc, desc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '$lib/server/db';
import type { PageServerLoad } from './$types';

/** Recent training days, each with its exercises and logged sets (app + imported). */
export const load: PageServerLoad = async () => {
	const dateRows = await db
		.selectDistinct({ date: schema.loggedSets.date })
		.from(schema.loggedSets)
		.orderBy(desc(schema.loggedSets.date))
		.limit(40);
	const rides = await db.select().from(schema.loggedCardio).orderBy(desc(schema.loggedCardio.date)).limit(40);
	const dates = [...new Set([...dateRows.map((r) => r.date), ...rides.map((r) => r.date)])].sort().reverse().slice(0, 40);
	if (dates.length === 0) return { days: [] };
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
			rides: rides.filter((r) => r.date === date).map(rideView)
		};
	});

	return { days };
};
