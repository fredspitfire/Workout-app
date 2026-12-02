/**
 * Apply a natural-language tweak to the active plan: gather each planned
 * exercise's alternatives (same movement/muscle, equipment-matched), ask Claude
 * what to swap, then apply the swaps — recomputing weight/increment for any new
 * exercise via the engine. Keeps the slot's reps/sets/rest unchanged.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { and, asc, eq } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { loadContext } from './generatePlan.ts';
import { alternativesFor, swapPlanned } from './library.ts';
import { tweakPlan, type TweakExercise } from '../ai/tweakPlan.ts';
import { applyCheckin } from './checkin.ts';
import { localIso } from '../../engine/dates.ts';

type DB = LibSQLDatabase<typeof schema>;

export interface TweakOutcome {
	ok: boolean;
	summary: string;
	changed: number;
}

export async function applyTweak(db: DB, request: string): Promise<TweakOutcome> {
	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));
	if (!block) return { ok: false, summary: 'No active plan to adjust.', changed: 0 };

	const rows = await db
		.select({
			plannedId: schema.plannedExercises.id,
			exerciseId: schema.plannedExercises.exerciseId,
			compound: schema.exercises.isCompound,
			status: schema.plannedSessions.status,
			date: schema.plannedSessions.date,
			name: schema.exercises.name
		})
		.from(schema.plannedExercises)
		.innerJoin(schema.plannedSessions, eq(schema.plannedSessions.id, schema.plannedExercises.sessionId))
		.innerJoin(schema.exercises, eq(schema.exercises.id, schema.plannedExercises.exerciseId))
		.where(eq(schema.plannedSessions.blockId, block.id))
		.orderBy(asc(schema.plannedSessions.date), asc(schema.plannedExercises.orderIndex));

	const ctx = await loadContext(db);
	const ctxById = new Map(ctx.map((c) => [c.id, c]));

	const exercises: TweakExercise[] = rows.map((r) => {
		const cur = ctxById.get(r.exerciseId);
		const options = cur ? [cur, ...alternativesFor(cur, ctx, 7)] : [];
		return {
			plannedId: r.plannedId,
			name: r.name,
			role: r.compound ? 'compound' : 'accessory',
			day: r.date,
			options: options.map((o) => ({ id: o.id, name: o.name }))
		};
	});

	const result = await tweakPlan(request, exercises);
	if (!result) return { ok: false, summary: "Couldn't apply that — try rephrasing.", changed: 0 };

	const rowByPlanned = new Map(rows.map((r) => [r.plannedId, r]));
	let changed = 0;
	for (const swap of result.swaps) {
		const row = rowByPlanned.get(swap.plannedId);
		const next = ctxById.get(swap.newId);
		if (!row || !next) continue;
		if (row.status === 'completed' || !(await swapPlanned(db, swap.plannedId, next.id, ctx))) continue;
		changed++;
	}

	// "Kid was up all night" → a check-in on today's session, through the same path as the buttons.
	let summary = result.summary;
	if (result.checkin) {
		const [today] = await db
			.select()
			.from(schema.plannedSessions)
			.where(and(eq(schema.plannedSessions.blockId, block.id), eq(schema.plannedSessions.date, localIso())));
		if (today && today.status !== 'completed') {
			const c = await applyCheckin(db, today.id, result.checkin.level, { source: 'ai', timeCapMin: result.checkin.timeCapMin, note: request.slice(0, 200) });
			summary = `${summary} ${c.summary}`.trim();
			changed++;
		} else {
			summary = `${summary} (No session today to adjust.)`;
		}
	}

	return { ok: true, summary, changed };
}
