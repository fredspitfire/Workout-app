/**
 * Plan generator. Turns your profile (goal, split, days, time, hockey schedule)
 * + seeded working weights into a mesocycle block and generates ONE week at a
 * time. `advanceWeek` moves the block forward (progressing weights by phase) or
 * EXTENDS the current phase when sessions were missed, banking the work first.
 *
 * Which DAY each session lands on is decided by the pure week planner
 * (engine/week.ts) from games, busy evenings and check-ins. `reflowWeek` re-runs
 * it mid-week — moving sessions that haven't happened yet, never touching
 * completed ones — whenever the calendar or a check-in changes.
 *
 * Exercise SELECTION is AI-assisted (Claude picks from an equipment-matched pool,
 * preferring your real lifts); the deterministic engine owns every number.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { and, eq, gte, lte, desc, inArray, sql } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import {
	GOALS,
	PHASE_INTENSITY,
	buildBlock,
	roundToIncrement,
	gatedWeight,
	restSeconds,
	planWeek,
	weekDates,
	addDays,
	localIso,
	weekdayOf,
	isWeekend,
	qualityKind,
	lthrTestDue,
	type Goal,
	type Phase,
	type LockedSession
} from '../../engine/index.ts';
import { weekTemplates, type Slot, type DayTemplate } from './splitTemplates.ts';
import { selectExercises, type DayPlan } from '../ai/selectExercises.ts';
import { rememberedGroups } from './supersets.ts';
import { assignGroups } from '../../supersets.ts';
import { loadEstimates } from './estimates.ts';
import { estimateOn, loadPct, daysBetween, isRepsOnly, repsOnlyRange } from '../../engine/index.ts';

type DB = LibSQLDatabase<typeof schema>;
type Profile = typeof schema.profile.$inferSelect;
type Session = typeof schema.plannedSessions.$inferSelect;

const iso = localIso;

export const DEFAULT_TOP: Record<string, number> = { barbell: 95, dumbbell: 40, cable: 80, machine: 100, bodyweight: 0, unknown: 45 };
export const DEFAULT_ACC: Record<string, number> = { barbell: 45, dumbbell: 25, cable: 40, machine: 70, bodyweight: 0, unknown: 25 };

/** Days without lifting after which the next week starts a fresh block. */
const REENTRY_DAYS = 28;

const PHASE_ORDER: Phase[] = ['onramp', 'accumulation', 'intensification', 'deload'];

// Slot movement group → catalog primary muscles (for pulling in alternatives).
const SLOT_MUSCLES: Record<string, string[]> = {
	squat: ['quadriceps', 'glutes'],
	hinge: ['hamstrings', 'glutes', 'lower back'],
	horiz_press: ['chest'],
	incline_press: ['chest', 'shoulders'],
	vert_press: ['shoulders'],
	horiz_pull: ['middle back', 'lats', 'traps'],
	vert_pull: ['lats', 'middle back'],
	lateral_raise: ['shoulders'],
	biceps_curl: ['biceps'],
	triceps_ext: ['triceps'],
	leg_ext: ['quadriceps'],
	leg_curl: ['hamstrings'],
	calf: ['calves'],
	chest_fly: ['chest'],
	rear_delt: ['shoulders', 'traps'],
	hinge_accessory: ['hamstrings', 'glutes'],
	core: ['abdominals']
};

export interface ExCtx {
	id: number;
	name: string;
	muscle: string;
	equipmentType: string;
	compound: boolean;
	increment: number;
	source: string;
	group: string | null;
	top?: number;
	hasHistory: boolean;
	/** How many sets of it you've logged, ever: your usual lifts rank first. */
	logged: number;
	/** Picked with Swap at some point: planned first in its slot. */
	preferred: boolean;
	/** Estimated one-rep max on the planning day (time off already taken off). */
	estimate?: number;
	/** Last workout of this lift (flat sets) and the block it was in. */
	last?: { weight: number; verdict: 'progress' | 'hold' | 'stall' | 'regress'; blockId: number | null };
	/** Bodyweight with no load to add (pull-ups, knee raises): reps only, no weight. */
	repsOnly?: boolean;
	/** Reps-only lifts: the reps of each set last time. */
	lastReps?: number[];
}

/** A slot's usual rep range for the goal and phase (accessories sit higher). */
export function slotRange(goal: Goal, phase: Phase, role: 'compound' | 'accessory') {
	const r = GOALS[goal].repRange[phase];
	return role === 'compound' ? r : { min: Math.max(8, r.min + 3), max: Math.max(12, r.max + 4) };
}

/** The rep range to plan: the slot's, or for a reps-only lift, one past last time. */
export function rangeFor(e: ExCtx, role: 'compound' | 'accessory', base: { min: number; max: number }, phase: Phase) {
	return e.repsOnly ? repsOnlyRange(e.lastReps, base, role, phase) : base;
}

/**
 * The weight to prescribe. From the lift's strength estimate: the share you can
 * lift for the top of the rep range with the phase's reps in reserve
 * (engine/strength.ts), so it moves with the phase and the reps. Without an
 * estimate (a lift never done), a starting weight for the equipment.
 * Then gated by what the last workout of this lift (in this block) earned.
 * Deload weeks just follow the schedule.
 */
export function workingWeight(e: ExCtx, role: 'compound' | 'accessory', phase: Phase, blockId: number, repMax: number): number {
	if (e.repsOnly) return 0;
	const inc = e.increment || 5;
	const fallback = e.top ?? (role === 'compound' ? DEFAULT_TOP : DEFAULT_ACC)[e.equipmentType] ?? (role === 'compound' ? 45 : 25);
	const scheduled = e.estimate
		? roundToIncrement(e.estimate * loadPct(phase, repMax), inc)
		: roundToIncrement(fallback * PHASE_INTENSITY[phase], inc);
	const last = phase !== 'deload' && e.last && e.last.blockId === blockId ? e.last : null;
	return gatedWeight(scheduled, last, inc);
}

/** meta key: exercises the owner picked with Swap (JSON id list). */
export const PREFERRED_KEY = 'preferred_exercises';

function blockedFrom(raw: string | null | undefined): Set<number> {
	try {
		const v = JSON.parse(raw ?? '[]');
		return new Set(Array.isArray(v) ? v.map(Number) : []);
	} catch {
		return new Set();
	}
}

/** Load the equipment-matched library with history flags + seeded working weights. */
export async function loadContext(db: DB, asOf: string = localIso()): Promise<ExCtx[]> {
	const estimates = await loadEstimates(db);
	const exs = await db.select().from(schema.exercises);
	const states = await db.select().from(schema.exerciseState);
	const topById = new Map(states.map((s) => [s.exerciseId, s.currentTop]));
	const lastById = new Map(
		states
			.filter((s) => s.lastWeight != null && s.lastVerdict)
			.map((s) => [s.exerciseId, { weight: s.lastWeight!, verdict: s.lastVerdict!, blockId: s.blockId }])
	);
	const [profile] = await db.select({ blocked: schema.profile.blockedExercises }).from(schema.profile).where(eq(schema.profile.id, 1));
	const blocked = blockedFrom(profile?.blocked);
	const [pref] = await db.select().from(schema.meta).where(eq(schema.meta.key, PREFERRED_KEY));
	const preferred = blockedFrom(pref?.value); // same JSON id-list format
	const hist = await db
		.select({ id: schema.loggedSets.exerciseId, n: sql<number>`count(*)` })
		.from(schema.loggedSets)
		.groupBy(schema.loggedSets.exerciseId);
	const loggedById = new Map(hist.map((h) => [h.id, Number(h.n)]));

	// Reps-only lifts: the reps of their last session.
	const repsOnlyIds = exs.filter((e) => isRepsOnly({ equipmentType: e.equipmentType, increment: e.defaultIncrement }) && loggedById.has(e.id)).map((e) => e.id);
	const lastReps = new Map<number, number[]>();
	if (repsOnlyIds.length) {
		const rows = await db
			.select({ id: schema.loggedSets.exerciseId, date: schema.loggedSets.date, reps: schema.loggedSets.reps })
			.from(schema.loggedSets)
			.where(inArray(schema.loggedSets.exerciseId, repsOnlyIds))
			.orderBy(desc(schema.loggedSets.date), schema.loggedSets.setIndex);
		const lastDate = new Map<number, string>();
		for (const r of rows) {
			if (!lastDate.has(r.id)) lastDate.set(r.id, r.date);
			if (lastDate.get(r.id) === r.date && r.date <= asOf) lastReps.set(r.id, [...(lastReps.get(r.id) ?? []), r.reps]);
		}
	}

	const available = new Set<string>(
		(await db.select().from(schema.equipment)).filter((e) => e.available).map((e) => e.type)
	);
	available.add('bodyweight');
	available.add('unknown'); // never exclude the user's own lifts

	return exs
		.filter((e) => available.has(e.equipmentType) && !blocked.has(e.id))
		.map((e) => ({
			id: e.id,
			name: e.name,
			muscle: e.primaryMuscle,
			equipmentType: e.equipmentType,
			compound: e.isCompound,
			increment: e.defaultIncrement || 5,
			source: e.source,
			group: e.substitutionGroup,
			top: topById.get(e.id),
			estimate: estimates.has(e.id) ? estimateOn(estimates.get(e.id)!, asOf) : undefined,
			last: lastById.get(e.id),
			hasHistory: loggedById.has(e.id),
			logged: loggedById.get(e.id) ?? 0,
			preferred: preferred.has(e.id),
			repsOnly: isRepsOnly({ equipmentType: e.equipmentType, increment: e.defaultIncrement }),
			lastReps: lastReps.get(e.id)
		}));
}

/** Candidate exercises for a slot: curated movement + catalog by muscle, ranked. */
function candidatesFor(slot: Slot, ctx: ExCtx[]): ExCtx[] {
	const muscles = SLOT_MUSCLES[slot.group] ?? [];
	const roleCompound = slot.role === 'compound';
	const seen = new Set<number>();
	const out: ExCtx[] = [];
	for (const e of ctx) {
		const match = e.group === slot.group || (e.source === 'catalog' && muscles.includes(e.muscle));
		if (!match || seen.has(e.id)) continue;
		seen.add(e.id);
		out.push(e);
	}
	// A mixed pool, so the pick is about fit, not habit (owner, 2026-12-01: "don't
	// just push my usual lifts if another one I can do fits the plan better").
	// Up to 4 of your own lifts (Swap picks first, then most done) plus the best
	// other options: curated for this slot first, then the right role.
	const fit = (e: ExCtx) => (e.group === slot.group ? 2 : 0) + (e.compound === roleCompound ? 1 : 0);
	const own = out
		.filter((e) => e.preferred || e.hasHistory)
		.sort((a, b) => Number(b.preferred) - Number(a.preferred) || fit(b) - fit(a) || b.logged - a.logged)
		.slice(0, 4);
	const others = out
		.filter((e) => !own.includes(e))
		.sort((a, b) => fit(b) - fit(a) || Number(b.hasHistory) - Number(a.hasHistory) || a.name.localeCompare(b.name));
	// Without the AI, the first one is used: your Swap pick, else the best fit.
	return [...own, ...others]
		.sort((a, b) => Number(b.preferred) - Number(a.preferred) || fit(b) - fit(a) || b.logged - a.logged)
		.slice(0, 10);
}

// ---------------------------------------------------------------- week context

export interface WeekContext {
	dates: string[];
	/** Game dates, including the day just outside the window on each side. */
	games: string[];
	unavailable: string[];
	noLower: string[];
}

/** Games, busy evenings and check-ins for a 7-day window starting at `start`. */
export async function weekContext(db: DB, start: string): Promise<WeekContext> {
	const dates = weekDates(start);
	const from = addDays(start, -1);
	const to = addDays(start, 7);
	const span = [from, ...dates, to];

	const commitments = await db.select().from(schema.recurringCommitments);
	const recurring = new Set(commitments.map((c) => c.weekday));
	const dated = await db
		.select()
		.from(schema.datedEvents)
		.where(and(gte(schema.datedEvents.date, from), lte(schema.datedEvents.date, to)));
	const games = [
		...new Set([
			...span.filter((d) => recurring.has(weekdayOf(d))),
			...dated.filter((e) => e.type === 'game').map((e) => e.date)
		])
	].sort();

	const busy = await db
		.select({ date: schema.busyBlocks.date })
		.from(schema.busyBlocks)
		.where(and(gte(schema.busyBlocks.date, start), lte(schema.busyBlocks.date, dates[6])));

	// Latest check-in per date decides that day.
	const cks = await db
		.select()
		.from(schema.checkins)
		.where(and(gte(schema.checkins.date, start), lte(schema.checkins.date, dates[6])))
		.orderBy(desc(schema.checkins.createdAt));
	const latest = new Map<string, string>();
	for (const c of cks) if (!latest.has(c.date)) latest.set(c.date, c.level);

	const unavailable = new Set(busy.map((b) => b.date));
	const noLower: string[] = [];
	for (const [d, level] of latest) {
		if (level === 'skip') unavailable.add(d);
		if (level === 'sore') noLower.push(d);
	}
	return { dates, games, unavailable: [...unavailable].sort(), noLower: noLower.sort() };
}

async function getProfile(db: DB): Promise<Profile | undefined> {
	const [p] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	return p;
}

async function hardRideKind(db: DB, profile: Profile, phase: Phase, today: string) {
	const rides = await db.select({ id: schema.loggedCardio.id }).from(schema.loggedCardio);
	return lthrTestDue(profile, rides.length, today) && phase !== 'deload' ? ('lthr_test' as const) : qualityKind(phase);
}

// ---------------------------------------------------------------- generate

const gamesIn = (week: WeekContext) => week.games.filter((g) => week.dates.includes(g)).length;

/**
 * How many lift days this week (owner, 2026-12-01: "recommend the best option all
 * the time based around my available days and workload including hockey").
 * The most that all fit around games, busy evenings and recovery rules, capped
 * at 2 in a week with 3+ games (games are hard sessions too). At least 1.
 */
export function autoLiftDays(most: number, week: WeekContext, fits: (n: number) => boolean): number {
	const cap = gamesIn(week) >= 3 ? Math.min(most, 2) : most;
	for (let n = Math.max(1, cap); n > 1; n--) if (fits(n)) return n;
	return 1;
}

export interface GenerateResult {
	blockId: number;
	sessions: number;
	exercises: number;
}

/** Build (or rebuild) the active week for a phase, starting at `start`. Deletes the
 *  block's existing planned sessions first, so only the current week exists. */
async function generateWeek(db: DB, blockId: number, phase: Phase, profile: Profile, start: string): Promise<number> {
	const goal = profile.currentGoal as Goal;
	const cfg = GOALS[goal];
	const sessionsPerWeek = profile.sessionsPerWeek;

	await db.delete(schema.plannedSessions).where(eq(schema.plannedSessions.blockId, blockId));
	await db.update(schema.blocks).set({ weekStartDate: start }).where(eq(schema.blocks.id, blockId));

	const ctx = await loadContext(db, start);
	const week = await weekContext(db, start);
	const planFor = (n: number) => {
		const templates = weekTemplates(profile.splitType, n);
		const plan = planWeek({
			dates: week.dates,
			games: week.games,
			unavailable: week.unavailable,
			noLower: week.noLower,
			lifts: templates.map((t, i) => ({ id: i, legLoad: t.legLoad })),
			rides: Math.max(0, profile.ridesPerWeek ?? 0),
			intervalsAllowed: true
		});
		return { templates, plan };
	};

	// Auto: as many lift days as fit this week (up to the profile's most), and
	// the split that suits that number. A fixed split keeps its day count.
	let liftDaysThisWeek = sessionsPerWeek;
	if (profile.splitType === 'auto') {
		liftDaysThisWeek = autoLiftDays(sessionsPerWeek, week, (n) => planFor(n).plan.unplacedLifts.length === 0);
		console.log(`[plan] auto: ${liftDaysThisWeek} lift day(s) this week (most ${sessionsPerWeek}, ${gamesIn(week)} game(s))`);
	}
	const { templates, plan } = planFor(liftDaysThisWeek);

	// The phase's target follows the week's plan, so a smaller week isn't "missed".
	const [cur] = await db
		.select()
		.from(schema.blockPhases)
		.where(and(eq(schema.blockPhases.blockId, blockId), eq(schema.blockPhases.phase, phase)));
	if (cur && profile.splitType === 'auto')
		await db
			.update(schema.blockPhases)
			.set({ targetSessions: cur.bankedSessions + (phase === 'deload' ? Math.max(1, Math.round(liftDaysThisWeek / 2)) : liftDaysThisWeek) })
			.where(eq(schema.blockPhases.id, cur.id));

	// Lift days: placed ones on their date, unplaced ones kept as 'skipped' (the
	// phase-extension logic counts them as missed unless a reflow finds room).
	const liftDays: { template: DayTemplate; date: string; placed: boolean }[] = templates.map((template, i) => {
		const p = plan.placements.find((x) => x.kind === 'lift' && x.liftId === i);
		return { template, date: p?.date ?? week.dates[6], placed: Boolean(p) };
	});
	liftDays.sort((a, b) => a.date.localeCompare(b.date));

	const range = cfg.repRange[phase];
	const setCount = cfg.sets[phase];
	const maxExercises = Math.max(3, Math.floor(profile.timeBudgetMin / 9));

	const dayCandidates = liftDays.map(({ template }) =>
		template.slots.slice(0, maxExercises).map((slot) => ({ slot, options: candidatesFor(slot, ctx) }))
	);
	const aiInput: DayPlan[] = liftDays.map(({ template }, d) => ({
		label: template.name,
		slots: dayCandidates[d].map(({ slot, options }) => ({
			role: slot.role,
			target: slot.group,
			options: options.map((o) => ({ id: o.id, name: o.name, history: o.hasHistory, logged: o.logged, preferred: o.preferred, compound: o.compound }))
		}))
	}));

	const picks = liftDays.length ? await selectExercises(goal, phase, aiInput) : null;
	console.log(`[ai] exercise selection ${picks !== null ? 'USED (Claude)' : 'fell back (deterministic)'}`);

	let exercises = 0;
	const supersets = await rememberedGroups(db); // the owner's supersets carry over week to week
	for (let d = 0; d < liftDays.length; d++) {
		const [session] = await db
			.insert(schema.plannedSessions)
			.values({
				blockId,
				date: liftDays[d].date,
				phase,
				orderIndex: d,
				kind: 'lift',
				template: liftDays[d].template.name,
				legLoad: liftDays[d].template.legLoad,
				status: liftDays[d].placed ? 'planned' : 'skipped'
			})
			.returning({ id: schema.plannedSessions.id });
		const rows = [];
		for (let i = 0; i < dayCandidates[d].length; i++) {
			const { slot, options } = dayCandidates[d][i];
			if (options.length === 0) continue;
			const pickedId = picks?.[d]?.[i];
			const chosen = options.find((o) => o.id === pickedId) ?? options[0];
			rows.push(buildPrescription(chosen, slot.role, range, setCount, session.id, i, phase, blockId));
		}
		if (rows.length > 0) {
			const groups = assignGroups(rows.map((r) => r.exerciseId), supersets);
			await db.insert(schema.plannedExercises).values(rows.map((r, i) => ({ ...r, supersetGroup: groups[i] })));
			exercises += rows.length;
		}
	}

	// Rides.
	const hardKind = await hardRideKind(db, profile, phase, start);
	const rides = plan.placements.filter((p): p is Extract<typeof p, { kind: 'ride' }> => p.kind === 'ride');
	let checkRideGiven = false;
	for (const r of rides) {
		const kind = r.hard ? hardKind : 'z2';
		const checkRide = phase === 'onramp' && kind === 'z2' && !isWeekend(r.date) && !checkRideGiven;
		if (checkRide) checkRideGiven = true;
		const [session] = await db
			.insert(schema.plannedSessions)
			.values({ blockId, date: r.date, phase, kind: 'cardio', template: null, legLoad: 0 })
			.returning({ id: schema.plannedSessions.id });
		await db.insert(schema.plannedCardio).values({ sessionId: session.id, kind, checkRide });
	}
	return exercises;
}

/** Start a fresh block (On-Ramp week 1) from the current profile + working maxes. */
export async function generatePlan(db: DB, today = new Date()): Promise<GenerateResult> {
	const profile = await getProfile(db);
	if (!profile) throw new Error('No profile — run setup first.');
	const sessionsPerWeek = profile.sessionsPerWeek;

	await db.delete(schema.blocks);
	const [block] = await db
		.insert(schema.blocks)
		.values({ goal: profile.currentGoal as Goal, loadingWeeks: 3, startDate: iso(today), currentPhase: 'onramp', currentWeekIndex: 0 })
		.returning({ id: schema.blocks.id });

	const plan = buildBlock(3);
	await db.insert(schema.blockPhases).values(
		plan.weeks.map((phase, i) => ({
			blockId: block.id,
			phase,
			orderIndex: i,
			plannedWeeks: 1,
			targetSessions: phase === 'deload' ? Math.max(1, Math.round(sessionsPerWeek / 2)) : sessionsPerWeek
		}))
	);

	const exercises = await generateWeek(db, block.id, 'onramp', profile, iso(today));
	return { blockId: block.id, sessions: sessionsPerWeek, exercises };
}

export interface AdvanceResult {
	kind: 'advanced' | 'extended' | 'newblock';
	phase: Phase;
}

/**
 * Move the active block forward. If the current phase's target lift sessions are
 * banked → advance to the next phase (weights climb; after Deload, start a new
 * block). If lift sessions were missed (banked < target) → EXTEND the phase with
 * another week so the intended work still gets banked. Rides don't count toward
 * the phase target — cardio progresses on its own (engine/cardio.ts).
 */
export async function advanceWeek(db: DB, today = new Date()): Promise<AdvanceResult | null> {
	const profile = await getProfile(db);
	if (!profile) return null;
	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));
	if (!block) return null;

	const sessions = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.blockId, block.id));
	const completed = sessions.filter((s) => s.status === 'completed' && s.kind === 'lift').length;

	// If something was already done today, the new week starts tomorrow (no double day).
	const todayIso = iso(today);
	const start = sessions.some((s) => s.status === 'completed' && s.date === todayIso) ? addDays(todayIso, 1) : todayIso;

	// Back after a long break (no lifting for over 4 weeks): start a fresh block
	// at On-Ramp, with weights from the time-off-adjusted estimates.
	const [lastLift] = await db.select({ date: schema.loggedSets.date }).from(schema.loggedSets).orderBy(desc(schema.loggedSets.date)).limit(1);
	if (lastLift && daysBetween(lastLift.date, start) > REENTRY_DAYS) {
		console.log(`[plan] no lifting since ${lastLift.date}: fresh block from On-Ramp`);
		await generatePlan(db, new Date(start + 'T12:00:00'));
		return { kind: 'newblock', phase: 'onramp' };
	}

	const phases = await db.select().from(schema.blockPhases).where(eq(schema.blockPhases.blockId, block.id));
	const cur = phases.find((p) => p.phase === block.currentPhase);
	const banked = (cur?.bankedSessions ?? 0) + completed;
	const target = cur?.targetSessions ?? profile.sessionsPerWeek;

	// Missed work → extend the current phase (bank progress, run another week).
	if (banked < target) {
		if (cur)
			await db
				.update(schema.blockPhases)
				.set({ bankedSessions: banked, actualWeeks: cur.actualWeeks + 1 })
				.where(eq(schema.blockPhases.id, cur.id));
		await db.update(schema.blocks).set({ currentWeekIndex: block.currentWeekIndex + 1 }).where(eq(schema.blocks.id, block.id));
		await generateWeek(db, block.id, block.currentPhase as Phase, profile, start);
		return { kind: 'extended', phase: block.currentPhase as Phase };
	}

	// Phase complete.
	if (cur) await db.update(schema.blockPhases).set({ bankedSessions: banked }).where(eq(schema.blockPhases.id, cur.id));

	if (block.currentPhase === 'deload') {
		await generatePlan(db, new Date(start + 'T12:00:00')); // block finished → fresh block from climbed maxes
		return { kind: 'newblock', phase: 'onramp' };
	}
	const next = PHASE_ORDER[PHASE_ORDER.indexOf(block.currentPhase as Phase) + 1];
	await db
		.update(schema.blocks)
		.set({ currentPhase: next, currentWeekIndex: block.currentWeekIndex + 1 })
		.where(eq(schema.blocks.id, block.id));
	await generateWeek(db, block.id, next, profile, start);
	return { kind: 'advanced', phase: next };
}

/** The current week's first date (falls back to the earliest session date). */
export async function currentWeekStart(db: DB, block: typeof schema.blocks.$inferSelect): Promise<string> {
	if (block.weekStartDate) return block.weekStartDate;
	const sessions = await db.select({ date: schema.plannedSessions.date }).from(schema.plannedSessions).where(eq(schema.plannedSessions.blockId, block.id));
	return sessions.map((s) => s.date).sort()[0] ?? iso();
}

/** Auto-advance once the planning week is over (so missed weeks extend on their own). */
export async function ensureCurrentWeek(db: DB, today = new Date()): Promise<AdvanceResult | null> {
	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));
	if (!block) return null;
	const start = await currentWeekStart(db, block);
	if (iso(today) > addDays(start, 6)) {
		console.log(`[plan] week of ${start} is over — advancing`);
		return advanceWeek(db, today);
	}
	return null;
}

// ---------------------------------------------------------------- reflow

export interface Move {
	sessionId: number;
	label: string;
	from: string;
	to: string | null; // null = couldn't fit this week
}

const sessionLabel = (s: Session, cardioKind?: string) =>
	s.kind === 'lift' ? (s.template ?? 'Lift') : cardioKind === 'z2' || !cardioKind ? 'Zone 2 ride' : cardioKind === 'lthr_test' ? 'Zone test' : 'Intervals';

/**
 * Re-place this week's not-yet-done sessions from `today` on, around the latest
 * games, busy evenings and check-ins. Completed sessions never move. Returns what
 * moved, for the Today screen / notification.
 */
export async function reflowWeek(db: DB, today = new Date()): Promise<Move[]> {
	const profile = await getProfile(db);
	const [block] = await db.select().from(schema.blocks).where(eq(schema.blocks.status, 'active'));
	if (!profile || !block) return [];
	const start = await currentWeekStart(db, block);
	const todayIso = iso(today);
	const week = await weekContext(db, start);

	const sessions = await db.select().from(schema.plannedSessions).where(eq(schema.plannedSessions.blockId, block.id));
	const cardioRows = sessions.length
		? await db
				.select()
				.from(schema.plannedCardio)
				.where(inArray(schema.plannedCardio.sessionId, sessions.map((s) => s.id)))
		: [];
	const cardioBySession = new Map(cardioRows.map((c) => [c.sessionId, c]));

	const done = sessions.filter((s) => s.status === 'completed');
	// A session already started today stays put too.
	const pinned = sessions.filter((s) => s.status !== 'completed' && s.startedAt && s.date === todayIso);
	const movable = sessions.filter((s) => s.status !== 'completed' && !pinned.includes(s));

	const locked: LockedSession[] = [...done, ...pinned].map((s) => {
		const ck = cardioBySession.get(s.id);
		return { date: s.date, kind: s.kind, legLoad: s.legLoad, hard: Boolean(ck && ck.kind !== 'z2') };
	});

	const movableLifts = movable.filter((s) => s.kind === 'lift');
	const movableRides = movable.filter((s) => s.kind === 'cardio');
	const hardDone = locked.some((l) => l.hard);

	const plan = planWeek({
		dates: week.dates,
		openFrom: todayIso > start ? todayIso : start,
		games: week.games,
		unavailable: week.unavailable,
		noLower: week.noLower,
		locked,
		lifts: movableLifts.map((s) => ({ id: s.id, legLoad: (s.legLoad >= 2 ? 2 : s.legLoad) as 0 | 1 | 2 })),
		rides: movableRides.length,
		intervalsAllowed: !hardDone
	});

	const moves: Move[] = [];
	const phase = block.currentPhase as Phase;
	const hardKind = await hardRideKind(db, profile, phase, start);

	for (const s of movableLifts) {
		const p = plan.placements.find((x) => x.kind === 'lift' && x.liftId === s.id);
		const to = p?.date ?? null;
		const status = to ? 'planned' : 'skipped';
		if (to !== s.date || status !== s.status) {
			await db
				.update(schema.plannedSessions)
				.set({ date: to ?? s.date, status, checkin: s.checkin === 'skip' ? null : s.checkin })
				.where(eq(schema.plannedSessions.id, s.id));
			if (to !== s.date || status === 'skipped') moves.push({ sessionId: s.id, label: sessionLabel(s), from: s.date, to });
		}
	}

	// Rides are interchangeable: keep each on its day if that day is still a ride
	// day, otherwise hand it the next free ride placement.
	const ridePlacements = plan.placements.filter((p): p is Extract<typeof p, { kind: 'ride' }> => p.kind === 'ride');
	const unclaimed = [...ridePlacements];
	const assignment = new Map<number, (typeof ridePlacements)[number] | null>();
	for (const s of movableRides) {
		const i = unclaimed.findIndex((p) => p.date === s.date);
		if (i >= 0) assignment.set(s.id, unclaimed.splice(i, 1)[0]);
	}
	for (const s of movableRides) if (!assignment.has(s.id)) assignment.set(s.id, unclaimed.shift() ?? null);

	for (const s of movableRides) {
		const p = assignment.get(s.id) ?? null;
		const ck = cardioBySession.get(s.id);
		const oldKind = ck?.kind ?? 'z2';
		const newKind = p ? (p.hard ? hardKind : 'z2') : oldKind;
		const to = p?.date ?? null;
		const status = to ? 'planned' : 'skipped';
		if (to !== s.date || status !== s.status) {
			await db
				.update(schema.plannedSessions)
				.set({ date: to ?? s.date, status, checkin: s.checkin === 'skip' ? null : s.checkin })
				.where(eq(schema.plannedSessions.id, s.id));
			moves.push({ sessionId: s.id, label: sessionLabel(s, newKind), from: s.date, to });
		}
		if (ck && newKind !== oldKind) {
			await db.update(schema.plannedCardio).set({ kind: newKind, prescription: null }).where(eq(schema.plannedCardio.id, ck.id));
			if (to === s.date) moves.push({ sessionId: s.id, label: `${sessionLabel(s, oldKind)} → ${sessionLabel(s, newKind)}`, from: s.date, to });
		}
	}
	if (moves.length) console.log(`[plan] reflow: ${moves.map((m) => `${m.label} ${m.from}→${m.to ?? 'unplaced'}`).join(', ')}`);
	return moves;
}

/**
 * One planned exercise. Every lift is flat sets at one weight (owner-requested
 * 2026-12-01): the warm-ups do the building up, and the weight goes up next time
 * only when every set reached the top of the range (see workingWeight).
 * Main lifts get up to 3 working sets (2 on a deload), accessories 3.
 */
function buildPrescription(
	chosen: ExCtx,
	role: 'compound' | 'accessory',
	range: { min: number; max: number },
	setCount: number,
	sessionId: number,
	orderIndex: number,
	phase: Phase,
	blockId: number
) {
	const accRepMax = Math.max(12, range.max + 4);
	const topWeight = workingWeight(chosen, role, phase, blockId, role === 'compound' ? range.max : accRepMax);
	if (chosen.repsOnly) {
		const base = role === 'compound' ? range : { min: Math.max(8, range.min + 3), max: accRepMax };
		const r = rangeFor(chosen, role, base, phase);
		return {
			sessionId,
			exerciseId: chosen.id,
			orderIndex,
			prescriptionType: 'straight' as const,
			topWeight,
			repMin: r.min,
			repMax: r.max,
			sets: role === 'compound' ? Math.min(setCount, phase === 'deload' ? 2 : 3) : phase === 'deload' ? 2 : 3,
			perSetIncrement: null,
			restSeconds: restSeconds({ compound: role === 'compound', repMax: r.max, phase })
		};
	}
	if (role === 'compound') {
		return {
			sessionId,
			exerciseId: chosen.id,
			orderIndex,
			prescriptionType: 'straight' as const,
			topWeight,
			repMin: range.min,
			repMax: range.max,
			sets: Math.min(setCount, phase === 'deload' ? 2 : 3),
			perSetIncrement: null,
			restSeconds: restSeconds({ compound: true, repMax: range.max, phase })
		};
	}
	const repMax = accRepMax;
	return {
		sessionId,
		exerciseId: chosen.id,
		orderIndex,
		prescriptionType: 'straight' as const,
		topWeight,
		repMin: Math.max(8, range.min + 3),
		repMax,
		sets: phase === 'deload' ? 2 : 3, // deload cuts volume (Bell 2023)
		perSetIncrement: null,
		restSeconds: restSeconds({ compound: false, repMax, phase })
	};
}
