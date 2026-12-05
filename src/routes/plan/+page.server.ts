import { fail } from '@sveltejs/kit';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { loadDashboard, dashboardActions } from '#lib/server/views/dashboard.ts';
import { groupExercises, ungroup } from '#lib/server/plan/supersets.ts';
import { orderByGroup } from '#lib/supersets.ts';
import type { PageServerLoad, Actions } from './$types';

/**
 * Plan: the week, games, zones, block, and the lift sessions still to come with
 * their exercises, where supersets and circuits are built (owner-requested
 * 2026-12-01: "the superset setting ... is for when you build one", not mid-workout).
 */
export const load: PageServerLoad = async () => {
	const dash = await loadDashboard();
	const upcoming = dash.block
		? await db
				.select()
				.from(schema.plannedSessions)
				.where(and(eq(schema.plannedSessions.blockId, dash.block.id), eq(schema.plannedSessions.kind, 'lift'), ne(schema.plannedSessions.status, 'completed')))
				.orderBy(asc(schema.plannedSessions.date))
		: [];
	const rows = upcoming.length
		? await db
				.select({
					sessionId: schema.plannedExercises.sessionId,
					plannedId: schema.plannedExercises.id,
					name: schema.exercises.name,
					supersetGroup: schema.plannedExercises.supersetGroup,
					orderIndex: schema.plannedExercises.orderIndex
				})
				.from(schema.plannedExercises)
				.innerJoin(schema.exercises, eq(schema.exercises.id, schema.plannedExercises.exerciseId))
				.where(inArray(schema.plannedExercises.sessionId, upcoming.map((s) => s.id)))
				.orderBy(asc(schema.plannedExercises.orderIndex))
		: [];
	const workouts = upcoming.map((s) => ({
		id: s.id,
		date: s.date,
		label: s.template ?? 'Lift',
		exercises: orderByGroup(rows.filter((r) => r.sessionId === s.id))
	}));
	return { ...dash, workouts };
};

export const actions: Actions = {
	...dashboardActions,
	/** Make a superset/circuit of these planned exercises (remembered for next week). */
	group: async ({ request }) => {
		const f = await request.formData();
		const sessionId = Number(f.get('sessionId'));
		const ids = f.getAll('plannedId').map(Number).filter((n) => Number.isInteger(n) && n > 0);
		if (!Number.isInteger(sessionId) || sessionId <= 0) return fail(400, { groupError: 'Unknown workout.' });
		const group = await groupExercises(db, sessionId, ids);
		if (group === null) return fail(400, { groupError: 'Pick at least two exercises.' });
		return { grouped: group };
	},
	ungroup: async ({ request }) => {
		const f = await request.formData();
		const sessionId = Number(f.get('sessionId'));
		const group = Number(f.get('group'));
		if (!Number.isInteger(sessionId) || !Number.isInteger(group)) return fail(400, { groupError: 'Unknown superset.' });
		await ungroup(db, sessionId, group);
		return { ungrouped: true };
	}
};
