/**
 * Check-ins (PLAN.md §9.2): As planned / Tired / Short on time / Can't today /
 * Sore legs. One code path for the Today buttons, the phone-notification buttons
 * and the free-text Adjust box. The stored prescription is never edited — the
 * session carries its check-in and the view applies it — except "Can't today"
 * and "Sore legs", which reflow the week.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { eq } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { reflowWeek, type Move } from './generatePlan.ts';

type DB = LibSQLDatabase<typeof schema>;

export type CheckinLevel = 'planned' | 'tired' | 'short' | 'skip' | 'sore';
export const CHECKIN_LEVELS: CheckinLevel[] = ['planned', 'tired', 'short', 'skip', 'sore'];

export interface CheckinResult {
	ok: boolean;
	summary: string;
	moves: Move[];
}

const dayName = (d: string) =>
	new Date(d + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'long' });

export function describeMoves(moves: Move[]): string {
	return moves
		.map((m) => (m.to ? `${m.label} moved to ${dayName(m.to)}` : `${m.label} doesn't fit this week (the phase extends)`))
		.join('; ');
}

export async function applyCheckin(
	db: DB,
	sessionId: number,
	level: CheckinLevel,
	opts: { source?: 'tap' | 'notification' | 'ai'; timeCapMin?: number | null; note?: string; now?: Date } = {}
): Promise<CheckinResult> {
	const [session] = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.id, sessionId));
	if (!session) return { ok: false, summary: 'That session no longer exists.', moves: [] };
	if (session.status === 'completed') return { ok: false, summary: 'That session is already done.', moves: [] };
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	const cap = level === 'short' ? (opts.timeCapMin ?? profile?.shortCapMin ?? 30) : null;

	await db.insert(schema.checkins).values({
		date: session.date,
		sessionId,
		level,
		timeCapMin: cap,
		note: opts.note ?? null,
		source: opts.source ?? 'tap'
	});
	await db
		.update(schema.plannedSessions)
		.set({ checkin: level === 'planned' ? null : level, timeCapMin: cap })
		.where(eq(schema.plannedSessions.id, sessionId));

	let moves: Move[] = [];
	// Days freed or blocked change the week; re-plan what hasn't happened yet.
	if (level === 'skip' || level === 'sore' || session.checkin === 'skip' || session.checkin === 'sore') {
		moves = await reflowWeek(db, opts.now);
	}

	const what = session.kind === 'lift' ? (session.template ?? 'Lift') : 'Ride';
	const summary =
		level === 'planned'
			? `${what}: back to the plan.`
			: level === 'tired'
				? `${what}: lighter today — no weight increase, less volume.`
				: level === 'short'
					? `${what}: ${cap}-minute version.`
					: level === 'sore'
						? `Sore legs noted.${moves.length ? ' ' + describeMoves(moves) + '.' : ''}`
						: moves.length
							? describeMoves(moves) + '.'
							: `${what} skipped today.`;
	return { ok: true, summary, moves };
}
