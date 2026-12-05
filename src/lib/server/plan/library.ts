/**
 * What can actually be done at home (owner feedback 2026-12-01, after the first
 * workout: no leg extension, lying leg curl or calf machine; barbell calf raises
 * instead; knee raises, not leg raises, because of the rack height).
 *
 *  - The owner's own lifts imported from JEFIT arrived with no equipment or
 *    movement, so the planner never offered them and fell back to machines.
 *    `classifyLifts` tags the ones that fit a plan slot (idempotent, at boot).
 *  - A "can't do" list (profile.blocked_exercises) keeps exercises out of every
 *    plan, swap and suggestion. `replaceBlocked` swaps them out of the week.
 *  - `swapPlanned` swaps one planned exercise for another, with the engine
 *    computing the new weight. Reps, sets and rest stay with the slot.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { and, eq, inArray, ne } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { loadContext, workingWeight, rangeFor, slotRange, PREFERRED_KEY, type ExCtx } from './generatePlan.ts';
import { isRepsOnly, type Goal, type Phase } from '../../engine/index.ts';

type DB = LibSQLDatabase<typeof schema>;

interface Tag {
	equipment: string;
	muscle: string;
	compound: boolean;
	group: string;
	increment?: number;
}

const c = (equipment: string, muscle: string, group: string, increment?: number): Tag => ({ equipment, muscle, compound: true, group, increment });
const a = (equipment: string, muscle: string, group: string, increment?: number): Tag => ({ equipment, muscle, compound: false, group, increment });

/** The owner's JEFIT lifts → equipment + plan slot. Keyed by lower-case name. */
export const HOME_LIFTS: Record<string, Tag> = {
	'cable lat pulldown (wide grip)': c('cable', 'lats', 'vert_pull', 10),
	'weighted pull-up': c('bodyweight', 'lats', 'vert_pull', 5),
	'dumbbell incline bench press': c('dumbbell', 'chest', 'incline_press'),
	'dumbbell incline bench row': c('dumbbell', 'middle back', 'horiz_pull'),
	'dumbbell bent-over row': c('dumbbell', 'middle back', 'horiz_pull'),
	'barbell row': c('barbell', 'middle back', 'horiz_pull'),
	'pendlay row': c('barbell', 'middle back', 'horiz_pull'),
	'barbell seated press': c('barbell', 'shoulders', 'vert_press'),
	'dumbbell seated shoulder press': c('dumbbell', 'shoulders', 'vert_press'),
	'barbell front squat': c('barbell', 'quadriceps', 'squat'),
	'barbell stiff-leg deadlift': c('barbell', 'hamstrings', 'hinge'),
	'barbell hip thrust': c('barbell', 'glutes', 'hinge_accessory'),
	'cable pull through': a('cable', 'glutes', 'hinge_accessory', 10),
	// Quads without a leg-extension machine.
	'dumbbell bulgarian split squat': a('dumbbell', 'quadriceps', 'leg_ext'),
	'dumbbell lunge': a('dumbbell', 'quadriceps', 'leg_ext'),
	// Hamstrings without a leg-curl machine.
	'cable standing leg curl': a('cable', 'hamstrings', 'leg_curl', 10),
	// Calves without a calf machine.
	'barbell standing calf raise': a('barbell', 'calves', 'calf'),
	'barbell calf raise': a('barbell', 'calves', 'calf'),
	'dumbbell calf raise': a('dumbbell', 'calves', 'calf'),
	// Core within the rack's height.
	'hanging knee raise': a('bodyweight', 'abdominals', 'core', 0),
	'reverse crunch': a('bodyweight', 'abdominals', 'core', 0),
	'crunch': a('bodyweight', 'abdominals', 'core', 0),
	'cable tricep pushdown (rope)': a('cable', 'triceps', 'triceps_ext', 10),
	'dumbbell overhead tricep press': a('dumbbell', 'triceps', 'triceps_ext'),
	'dumbbell one-arm tricep kickback': a('dumbbell', 'triceps', 'triceps_ext'),
	'dumbbell seated one-arm tricep extension': a('dumbbell', 'triceps', 'triceps_ext'),
	'dumbbell alternating bicep curl': a('dumbbell', 'biceps', 'biceps_curl'),
	'dumbbell concentration curl': a('dumbbell', 'biceps', 'biceps_curl'),
	'cable bicep curl': a('cable', 'biceps', 'biceps_curl', 10),
	'dumbbell reverse fly': a('dumbbell', 'shoulders', 'rear_delt'),
	'dumbbell bent-over reverse fly': a('dumbbell', 'shoulders', 'rear_delt'),
	'dumbbell rear delt row': a('dumbbell', 'shoulders', 'rear_delt')
};

/** Tag the owner's untagged JEFIT lifts. Idempotent; returns how many changed. */
export async function classifyLifts(db: DB): Promise<number> {
	const rows = await db.select().from(schema.exercises);
	let n = 0;
	for (const r of rows) {
		const tag = HOME_LIFTS[r.name.trim().toLowerCase()];
		if (!tag || r.substitutionGroup) continue;
		await db
			.update(schema.exercises)
			.set({
				equipmentType: tag.equipment,
				primaryMuscle: tag.muscle,
				isCompound: tag.compound,
				substitutionGroup: tag.group,
				defaultIncrement: tag.increment ?? 5
			})
			.where(eq(schema.exercises.id, r.id));
		n++;
	}
	if (n) console.log(`[library] tagged ${n} of your lifts for planning`);
	return n;
}

// ---------------------------------------------------------------- can't do

export function parseIds(raw: string | null | undefined): number[] {
	try {
		const v = JSON.parse(raw ?? '[]');
		return Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];
	} catch {
		return [];
	}
}

export async function blockedIds(db: DB): Promise<Set<number>> {
	const [p] = await db.select({ b: schema.profile.blockedExercises }).from(schema.profile).where(eq(schema.profile.id, 1));
	return new Set(parseIds(p?.b));
}

export async function setBlocked(db: DB, ids: Iterable<number>): Promise<void> {
	await db
		.update(schema.profile)
		.set({ blockedExercises: JSON.stringify([...new Set(ids)].sort((x, y) => x - y)) })
		.where(eq(schema.profile.id, 1));
}

// ---------------------------------------------------------------- swaps

/** Remember an exercise the owner chose with Swap: it's planned first in its slot from now on. */
export async function addPreferred(db: DB, id: number): Promise<void> {
	const [row] = await db.select().from(schema.meta).where(eq(schema.meta.key, PREFERRED_KEY));
	const value = JSON.stringify([...new Set([...parseIds(row?.value), id])]);
	await db.insert(schema.meta).values({ key: PREFERRED_KEY, value }).onConflictDoUpdate({ target: schema.meta.key, set: { value } });
}

/** Alternatives for one exercise: same plan slot first, then same muscle. Own lifts first. */
export function alternativesFor(current: Pick<ExCtx, 'id' | 'group' | 'muscle' | 'compound'>, ctx: ExCtx[], limit = 8): ExCtx[] {
	const out: ExCtx[] = [];
	for (const e of ctx) {
		if (e.id === current.id) continue;
		const sameGroup = Boolean(current.group) && e.group === current.group;
		const sameMuscle = current.muscle !== 'unknown' && e.muscle === current.muscle;
		if (sameGroup || sameMuscle) out.push(e);
	}
	const rank = (e: ExCtx) =>
		(e.group === current.group ? 8 : 0) + (e.preferred ? 4 : 0) + (e.hasHistory ? 2 : 0) + (e.compound === current.compound ? 1 : 0);
	out.sort((x, y) => rank(y) - rank(x) || y.logged - x.logged || x.name.localeCompare(y.name));
	return out.slice(0, limit);
}

interface PlannedRow {
	id: number;
	sessionId: number;
	exerciseId: number;
}

async function rowContext(db: DB, row: PlannedRow) {
	const [s] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.id, row.sessionId));
	const [ex] = await db.select().from(schema.exercises).where(eq(schema.exercises.id, row.exerciseId));
	return { session: s, exercise: ex };
}

async function goalOf(db: DB): Promise<Goal> {
	const [p] = await db.select({ goal: schema.profile.currentGoal }).from(schema.profile).where(eq(schema.profile.id, 1));
	return (p?.goal ?? 'hockey') as Goal;
}

/** Swap one planned exercise. Returns the new weight and reps, or null when not allowed. */
export async function swapPlanned(
	db: DB,
	plannedId: number,
	newId: number,
	ctx?: ExCtx[]
): Promise<{ topWeight: number; repMin: number; repMax: number } | null> {
	const [row] = await db.select().from(schema.plannedExercises).where(eq(schema.plannedExercises.id, plannedId));
	if (!row) return null;
	const { session } = await rowContext(db, row);
	if (!session || session.status === 'completed') return null;
	const all = ctx ?? (await loadContext(db, session.date));
	const next = all.find((e) => e.id === newId);
	if (!next) return null; // unknown, not your equipment, or on the can't-do list
	const role = next.compound ? 'compound' : 'accessory';
	const phase = session.phase as Phase;
	// Reps: a reps-only lift aims past its last time; swapping back to a loaded
	// lift restores the slot's usual range; otherwise the row's range stays.
	const [old] = await db.select().from(schema.exercises).where(eq(schema.exercises.id, row.exerciseId));
	const wasRepsOnly = old ? isRepsOnly({ equipmentType: old.equipmentType, increment: old.defaultIncrement }) : false;
	const reps = next.repsOnly
		? rangeFor(next, role, slotRange(await goalOf(db), phase, role), phase)
		: wasRepsOnly
			? slotRange(await goalOf(db), phase, role)
			: { min: row.repMin, max: row.repMax };
	const topWeight = workingWeight(next, role, phase, session.blockId, reps.max);
	await db
		.update(schema.plannedExercises)
		.set({ exerciseId: next.id, topWeight, repMin: reps.min, repMax: reps.max })
		.where(eq(schema.plannedExercises.id, plannedId));
	return { topWeight, repMin: reps.min, repMax: reps.max };
}

/**
 * Swap every can't-do exercise out of the active block's sessions that aren't
 * done yet, for the best alternative not already in that session. Returns the
 * swaps made, as "Old → New".
 */
export async function replaceBlocked(db: DB): Promise<string[]> {
	const blocked = await blockedIds(db);
	if (!blocked.size) return [];
	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));
	if (!block) return [];
	const rows = await db
		.select({ id: schema.plannedExercises.id, sessionId: schema.plannedExercises.sessionId, exerciseId: schema.plannedExercises.exerciseId })
		.from(schema.plannedExercises)
		.innerJoin(schema.plannedSessions, eq(schema.plannedSessions.id, schema.plannedExercises.sessionId))
		.where(and(eq(schema.plannedSessions.blockId, block.id), ne(schema.plannedSessions.status, 'completed')));
	const todo = rows.filter((r) => blocked.has(r.exerciseId));
	if (!todo.length) return [];

	const ctx = await loadContext(db);
	const names = new Map(
		(await db.select({ id: schema.exercises.id, name: schema.exercises.name, group: schema.exercises.substitutionGroup, muscle: schema.exercises.primaryMuscle, compound: schema.exercises.isCompound }).from(schema.exercises).where(inArray(schema.exercises.id, todo.map((r) => r.exerciseId)))).map((e) => [e.id, e])
	);
	const out: string[] = [];
	for (const r of todo) {
		const old = names.get(r.exerciseId);
		if (!old) continue;
		const inSession = new Set(rows.filter((x) => x.sessionId === r.sessionId).map((x) => x.exerciseId));
		const pick = alternativesFor({ id: old.id, group: old.group, muscle: old.muscle, compound: old.compound }, ctx, 50).find((e) => !inSession.has(e.id));
		if (!pick) {
			await db.delete(schema.plannedExercises).where(eq(schema.plannedExercises.id, r.id));
			out.push(`${old.name} → dropped`);
			continue;
		}
		await swapPlanned(db, r.id, pick.id, ctx);
		const mine = rows.find((x) => x.id === r.id);
		if (mine) mine.exerciseId = pick.id;
		out.push(`${old.name} → ${pick.name}`);
	}
	if (out.length) console.log(`[library] replaced can't-do exercises: ${out.join(', ')}`);
	return out;
}

/**
 * Plans made before v1.14 ramped main lifts up to a top set. Turn any left in
 * unfinished sessions into flat sets at that top weight (up to 3 sets, the warm-
 * ups now do the building up). Idempotent.
 */
export async function flattenRamps(db: DB): Promise<number> {
	const rows = await db
		.select({ id: schema.plannedExercises.id, sets: schema.plannedExercises.sets, status: schema.plannedSessions.status })
		.from(schema.plannedExercises)
		.innerJoin(schema.plannedSessions, eq(schema.plannedSessions.id, schema.plannedExercises.sessionId))
		.where(eq(schema.plannedExercises.prescriptionType, 'ramp'));
	const todo = rows.filter((r) => r.status !== 'completed');
	for (const r of todo)
		await db
			.update(schema.plannedExercises)
			.set({ prescriptionType: 'straight', sets: Math.min(r.sets, 3), perSetIncrement: null })
			.where(eq(schema.plannedExercises.id, r.id));
	if (todo.length) console.log(`[library] ${todo.length} ramped lifts turned into flat sets`);
	return todo.length;
}

/**
 * Reps-only lifts (bodyweight, nothing to add) in sessions not done yet: no
 * weight, and the rep target from the last time you did them. Run at boot and
 * after each workout, so a second pull-up day in the week builds on the first.
 */
export async function refreshRepsOnly(db: DB): Promise<number> {
	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));
	if (!block) return 0;
	const rows = await db
		.select({
			id: schema.plannedExercises.id,
			exerciseId: schema.plannedExercises.exerciseId,
			topWeight: schema.plannedExercises.topWeight,
			repMin: schema.plannedExercises.repMin,
			repMax: schema.plannedExercises.repMax,
			equipmentType: schema.exercises.equipmentType,
			increment: schema.exercises.defaultIncrement,
			compound: schema.exercises.isCompound,
			phase: schema.plannedSessions.phase,
			status: schema.plannedSessions.status
		})
		.from(schema.plannedExercises)
		.innerJoin(schema.plannedSessions, eq(schema.plannedSessions.id, schema.plannedExercises.sessionId))
		.innerJoin(schema.exercises, eq(schema.exercises.id, schema.plannedExercises.exerciseId))
		.where(and(eq(schema.plannedSessions.blockId, block.id), eq(schema.plannedSessions.status, 'planned')));
	const todo = rows.filter((r) => isRepsOnly(r));
	if (!todo.length) return 0;
	const ctx = new Map((await loadContext(db)).map((e) => [e.id, e]));
	const goal = await goalOf(db);
	let changed = 0;
	for (const r of todo) {
		const role = r.compound ? 'compound' : 'accessory';
		const phase = r.phase as Phase;
		const e = ctx.get(r.exerciseId);
		const reps = e ? rangeFor(e, role, slotRange(goal, phase, role), phase) : { min: r.repMin, max: r.repMax };
		if (r.topWeight === 0 && reps.min === r.repMin && reps.max === r.repMax) continue;
		await db.update(schema.plannedExercises).set({ topWeight: 0, repMin: reps.min, repMax: reps.max }).where(eq(schema.plannedExercises.id, r.id));
		changed++;
	}
	if (changed) console.log(`[library] ${changed} reps-only lifts set to reps, no weight`);
	return changed;
}

/** Boot-time tidy-up, in order. */
export async function tidyLibrary(db: DB): Promise<void> {
	await classifyLifts(db);
	await flattenRamps(db);
	await replaceBlocked(db);
	await refreshRepsOnly(db);
}
