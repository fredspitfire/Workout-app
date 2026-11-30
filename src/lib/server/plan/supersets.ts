/**
 * Supersets on the server: remembered groups (meta key `superset_groups`, a JSON
 * list of exercise-id groups) and grouping a session's exercises. See
 * $lib/supersets for the rules.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { and, eq, inArray } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { parseGroups, rememberGroup, forgetGroup } from '../../supersets.ts';

type DB = LibSQLDatabase<typeof schema>;
const KEY = 'superset_groups';

export async function rememberedGroups(db: DB): Promise<number[][]> {
	const [row] = await db.select().from(schema.meta).where(eq(schema.meta.key, KEY));
	return parseGroups(row?.value);
}

async function saveGroups(db: DB, groups: number[][]): Promise<void> {
	const value = JSON.stringify(groups);
	await db.insert(schema.meta).values({ key: KEY, value }).onConflictDoUpdate({ target: schema.meta.key, set: { value } });
}

/**
 * Group these planned exercises of one session (2+ = superset/circuit; any of
 * them already in a group leave it). Returns the group number, or null when
 * fewer than 2 were valid. Remembered for next week by exercise.
 */
export async function groupExercises(db: DB, sessionId: number, plannedIds: number[]): Promise<number | null> {
	const rows = await db.select().from(schema.plannedExercises).where(eq(schema.plannedExercises.sessionId, sessionId));
	const chosen = rows.filter((r) => plannedIds.includes(r.id));
	if (chosen.length < 2) return null;
	const group = Math.max(0, ...rows.map((r) => r.supersetGroup ?? 0)) + 1;
	await db
		.update(schema.plannedExercises)
		.set({ supersetGroup: group })
		.where(and(eq(schema.plannedExercises.sessionId, sessionId), inArray(schema.plannedExercises.id, chosen.map((r) => r.id))));
	await dropSingletons(db, sessionId);
	await saveGroups(db, rememberGroup(await rememberedGroups(db), chosen.map((r) => r.exerciseId)));
	return group;
}

/** Break up a group in one session and stop remembering it. */
export async function ungroup(db: DB, sessionId: number, group: number): Promise<void> {
	const rows = await db
		.select()
		.from(schema.plannedExercises)
		.where(and(eq(schema.plannedExercises.sessionId, sessionId), eq(schema.plannedExercises.supersetGroup, group)));
	if (!rows.length) return;
	await db
		.update(schema.plannedExercises)
		.set({ supersetGroup: null })
		.where(and(eq(schema.plannedExercises.sessionId, sessionId), eq(schema.plannedExercises.supersetGroup, group)));
	await saveGroups(db, forgetGroup(await rememberedGroups(db), rows.map((r) => r.exerciseId)));
}

/** A group left with one member (the others moved away) is no group. */
async function dropSingletons(db: DB, sessionId: number): Promise<void> {
	const rows = await db.select().from(schema.plannedExercises).where(eq(schema.plannedExercises.sessionId, sessionId));
	const count = new Map<number, number>();
	for (const r of rows) if (r.supersetGroup !== null) count.set(r.supersetGroup, (count.get(r.supersetGroup) ?? 0) + 1);
	for (const [g, n] of count)
		if (n < 2)
			await db
				.update(schema.plannedExercises)
				.set({ supersetGroup: null })
				.where(and(eq(schema.plannedExercises.sessionId, sessionId), eq(schema.plannedExercises.supersetGroup, g)));
}
