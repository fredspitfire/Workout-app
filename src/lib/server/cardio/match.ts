/**
 * Which planned ride an imported ride counts as (owner-requested 2026-11-30:
 * "why not make it count toward progression?").
 *
 *  1. A ride planned that day, not done yet: that one (as before).
 *  2. Otherwise a Zone 2 ride planned for another day of the same plan week, not
 *     done or started: the ride was just done on a different day. It's judged
 *     against what was planned, and moves to the day it was ridden. Hard rides
 *     (intervals, shifts, tests) are never swapped for an unplanned ride.
 *  3. Otherwise, if the week has fewer rides than the profile asks for (one
 *     didn't fit around games and busy days), the ride fills that slot as a
 *     weekday-length Zone 2 ride.
 *  4. Otherwise it's an extra ride: kept as "other", no progression.
 *
 * Only the current plan week: an older week has already been closed out.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { and, eq, gte, lte } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { addDays, daysBetween } from '../../engine/dates.ts';
import { prescribeRide, type Phase } from '../../engine/index.ts';
import { currentWeekStart } from '../plan/generatePlan.ts';
import { getCardioState, rideView, zonesFor } from './rides.ts';

type DB = LibSQLDatabase<typeof schema>;
type Session = typeof schema.plannedSessions.$inferSelect;

export interface RideMatch {
	session: Session;
	how: 'planned' | 'moved' | 'added';
}

export async function sessionForRide(db: DB, date: string): Promise<RideMatch | null> {
	const [sameDay] = await db
		.select()
		.from(schema.plannedSessions)
		.where(and(eq(schema.plannedSessions.date, date), eq(schema.plannedSessions.kind, 'cardio'), eq(schema.plannedSessions.status, 'planned')));
	if (sameDay) return { session: sameDay, how: 'planned' };

	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	if (!block || !profile) return null;
	const start = await currentWeekStart(db, block);
	const end = addDays(start, 6);
	if (date < start || date > end) return null;

	const rides = await db
		.select({ session: schema.plannedSessions, cardio: schema.plannedCardio })
		.from(schema.plannedSessions)
		.innerJoin(schema.plannedCardio, eq(schema.plannedCardio.sessionId, schema.plannedSessions.id))
		.where(and(eq(schema.plannedSessions.blockId, block.id), gte(schema.plannedSessions.date, start), lte(schema.plannedSessions.date, end)));

	// 2. A Zone 2 ride planned for another day this week.
	const open = rides
		.filter((r) => r.session.status === 'planned' && !r.session.startedAt && r.cardio.kind === 'z2')
		.sort((a, b) => Math.abs(daysBetween(a.session.date, date)) - Math.abs(daysBetween(b.session.date, date)) || a.session.date.localeCompare(b.session.date));
	if (open.length) {
		const { session, cardio } = open[0];
		// Judge it against the ride as planned (its own day's length), then move it.
		const view = await rideView(db, session, profile);
		await db
			.update(schema.plannedCardio)
			.set({ checkRide: false, prescription: view ? JSON.stringify(view.rx) : cardio.prescription })
			.where(eq(schema.plannedCardio.id, cardio.id));
		await db.update(schema.plannedSessions).set({ date }).where(eq(schema.plannedSessions.id, session.id));
		return { session: { ...session, date }, how: 'moved' };
	}

	// 3. A ride that didn't fit this week.
	if (rides.length < (profile.ridesPerWeek ?? 0)) {
		const phase = block.currentPhase as Phase;
		const [session] = await db
			.insert(schema.plannedSessions)
			.values({ blockId: block.id, date, phase, kind: 'cardio', template: null, legLoad: 0, status: 'planned' })
			.returning();
		const rx = prescribeRide({ kind: 'z2', phase, weekend: false, state: await getCardioState(db), zones: zonesFor(profile), checkRide: false });
		await db.insert(schema.plannedCardio).values({ sessionId: session.id, kind: 'z2', checkRide: false, prescription: JSON.stringify(rx) });
		return { session, how: 'added' };
	}
	return null;
}

export const MATCH_NOTE: Record<Exclude<RideMatch['how'], 'planned'>, string> = {
	moved: 'Counted as this week’s Zone 2 ride, done on a different day.',
	added: 'Counted as the ride that didn’t fit this week.'
};
