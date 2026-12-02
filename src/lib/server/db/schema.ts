/**
 * Database schema — the single source of truth for what the app stores.
 *
 * One user (you). SQLite via libsql. Plain-language notes on each table so the
 * whole data model reads top to bottom. Engine types (Goal/Phase) are reused as
 * column types so the DB and engine never drift.
 */
import { sqliteTable, integer, text, real } from 'drizzle-orm/sqlite-core';
import type { Goal, Phase } from '../../engine/types.ts';
import { DEFAULT_PLATES } from '../../plates.ts';

const now = () => Date.now();

/** Your single profile + global training preferences. One row (id = 1). */
export const profile = sqliteTable('profile', {
	id: integer('id').primaryKey({ autoIncrement: false }).default(1),
	units: text('units').$type<'lb' | 'kg'>().notNull().default('lb'),
	experience: text('experience')
		.$type<'beginner' | 'intermediate' | 'advanced'>()
		.notNull()
		.default('intermediate'),
	currentGoal: text('current_goal').$type<Goal>().notNull().default('strength'),
	splitType: text('split_type')
		.$type<'auto' | 'fullbody' | 'upper_lower' | 'ppl'>()
		.notNull()
		.default('auto'),
	sessionsPerWeek: integer('sessions_per_week').notNull().default(3),
	timeBudgetMin: integer('time_budget_min').notNull().default(60),
	updatedAt: integer('updated_at').notNull().$defaultFn(now),

	// --- Phase 9: cardio + heart-rate zones ---
	age: integer('age'),
	restingHr: integer('resting_hr'),
	/** Highest sustained HR seen, once the owner confirms it. */
	hrmaxObserved: integer('hrmax_observed'),
	/** Lactate-threshold HR from the 30-min field test (null = estimate from age). */
	lthr: integer('lthr'),
	lthrTestedAt: text('lthr_tested_at'),
	ridesPerWeek: integer('rides_per_week').notNull().default(2),

	// --- Phase 9: calendar sync (HA) ---
	gamesCalendar: text('games_calendar'),
	/** Case-insensitive regex matched against event titles. */
	gameMatch: text('game_match').notNull().default('^hockey'),
	/** JSON array of calendar entity ids whose events block an evening. */
	busyCalendars: text('busy_calendars').notNull().default('[]'),
	/** Training windows, minutes from midnight. */
	weekdayWindowStart: integer('weekday_window_start').notNull().default(1200),
	weekdayWindowEnd: integer('weekday_window_end').notNull().default(1320),
	weekendWindowStart: integer('weekend_window_start').notNull().default(780),
	weekendWindowEnd: integer('weekend_window_end').notNull().default(1080),
	minBusyMinutes: integer('min_busy_minutes').notNull().default(30),
	lastCalendarSync: integer('last_calendar_sync'),
	lastCalendarError: text('last_calendar_error'),

	// --- Phase 9: notifications (HA Companion) ---
	/** e.g. "mobile_app_pixel_10" (the part after "notify."). */
	notifyTarget: text('notify_target'),
	notifyWeekday: text('notify_weekday').notNull().default('20:00'),
	notifyWeekend: text('notify_weekend').notNull().default('12:30'),
	shortCapMin: integer('short_cap_min').notNull().default(30),

	// --- Phase 9: rides ---
	/** Android package of the Wahoo app, for the "Start ride in Wahoo" link. */
	wahooPackage: text('wahoo_package').notNull().default('com.wahoofitness.fitness'),
	lastWahooSync: integer('last_wahoo_sync'),
	lastWahooError: text('last_wahoo_error'),

	// --- plate calculator ---
	barWeight: real('bar_weight').notNull().default(45),
	/** JSON { "45": 2, "25": 2, ... }: plate weight → pairs owned. */
	plates: text('plates').notNull().default(DEFAULT_PLATES),

	/** JSON list of exercise ids the owner can't do at home: never planned. */
	blockedExercises: text('blocked_exercises').notNull().default('[]')
});

/** What you own. Drives which exercises are possible and the smallest weight jump. */
export const equipment = sqliteTable('equipment', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	name: text('name').notNull(),
	type: text('type')
		.$type<'barbell' | 'dumbbell' | 'cable' | 'machine' | 'bodyweight' | 'band'>()
		.notNull(),
	smallestIncrement: real('smallest_increment').notNull().default(5),
	available: integer('available', { mode: 'boolean' }).notNull().default(true)
});

/** The exercise library. Exercises sharing a substitutionGroup can swap for each other. */
export const exercises = sqliteTable('exercises', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	name: text('name').notNull(),
	primaryMuscle: text('primary_muscle').notNull(),
	equipmentType: text('equipment_type').notNull(),
	isCompound: integer('is_compound', { mode: 'boolean' }).notNull().default(false),
	defaultIncrement: real('default_increment').notNull().default(5),
	substitutionGroup: text('substitution_group'),
	source: text('source').$type<'builtin' | 'jefit' | 'custom' | 'catalog'>().notNull().default('builtin'),
	jefitId: text('jefit_id') // maps to JEFIT eid for import
});

/** Recurring fixed commitments — e.g. hockey practice every Tue/Thu. */
export const recurringCommitments = sqliteTable('recurring_commitments', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	label: text('label').notNull(),
	weekday: integer('weekday').notNull(), // 0 = Sunday .. 6 = Saturday
	startMinute: integer('start_minute'), // minutes from midnight, nullable
	endMinute: integer('end_minute')
});

/** Specific dated events the plan must work around — first-class so games matter. */
export const datedEvents = sqliteTable('dated_events', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	label: text('label').notNull(),
	date: text('date').notNull(), // yyyy-mm-dd
	type: text('type').$type<'game' | 'travel' | 'other'>().notNull().default('game'),
	notes: text('notes'),
	/** 'manual' (typed in the app) or 'calendar' (synced from HA). */
	source: text('source').$type<'manual' | 'calendar'>().notNull().default('manual'),
	/** Calendar event uid (+ recurrence id) for dedupe on re-sync. */
	externalUid: text('external_uid'),
	startMinute: integer('start_minute')
});

/** Busy blocks synced from the calendars — an evening with one gets no session. */
export const busyBlocks = sqliteTable('busy_blocks', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	date: text('date').notNull(), // yyyy-mm-dd
	startMinute: integer('start_minute').notNull(),
	endMinute: integer('end_minute').notNull(),
	label: text('label').notNull(),
	calendar: text('calendar').notNull(),
	externalUid: text('external_uid')
});

/** A mesocycle block. Ends in a Deload phase by design. Length = loadingWeeks : 1. */
export const blocks = sqliteTable('blocks', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	goal: text('goal').$type<Goal>().notNull(),
	loadingWeeks: integer('loading_weeks').notNull().default(3), // 3:1 default
	startDate: text('start_date').notNull(),
	status: text('status').$type<'active' | 'completed'>().notNull().default('active'),
	currentPhase: text('current_phase').$type<Phase>().notNull().default('onramp'),
	currentWeekIndex: integer('current_week_index').notNull().default(0),
	createdAt: integer('created_at').notNull().$defaultFn(now),
	/** First date of the current planning week (weeks start the day they're generated). */
	weekStartDate: text('week_start_date')
});

/**
 * Per-block phase plan. Tracks target vs banked work so a missed week can EXTEND
 * a phase (actualWeeks grows past plannedWeeks) instead of skipping its work.
 */
export const blockPhases = sqliteTable('block_phases', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	blockId: integer('block_id')
		.notNull()
		.references(() => blocks.id, { onDelete: 'cascade' }),
	phase: text('phase').$type<Phase>().notNull(),
	orderIndex: integer('order_index').notNull(),
	plannedWeeks: integer('planned_weeks').notNull().default(1),
	actualWeeks: integer('actual_weeks').notNull().default(0),
	targetSessions: integer('target_sessions').notNull().default(0),
	bankedSessions: integer('banked_sessions').notNull().default(0)
});

/** A planned training day within a block. */
export const plannedSessions = sqliteTable('planned_sessions', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	blockId: integer('block_id')
		.notNull()
		.references(() => blocks.id, { onDelete: 'cascade' }),
	date: text('date').notNull(), // yyyy-mm-dd
	phase: text('phase').$type<Phase>().notNull(),
	orderIndex: integer('order_index').notNull().default(0),
	status: text('status').$type<'planned' | 'completed' | 'skipped'>().notNull().default('planned'),
	/** 'lift' or 'cardio'. Cardio details live in planned_cardio. */
	kind: text('kind').$type<'lift' | 'cardio'>().notNull().default('lift'),
	/** Lift day template name (Upper, Lower, Full body…). */
	template: text('template'),
	/** 0 = no legs, 2 = leg-focused. Drives where the planner puts it. */
	legLoad: integer('leg_load').notNull().default(0),
	/** Owner's check-in for this session. */
	checkin: text('checkin').$type<'tired' | 'short' | 'skip' | 'sore'>(),
	timeCapMin: integer('time_cap_min'),
	notifiedAt: integer('notified_at'),
	/** Ride: effort 1–10 tapped at the end. */
	rpe: integer('rpe'),
	/** Ride timer: JSON [{type, label, startedAt(ms), seconds}] of what was actually done. */
	phaseLog: text('phase_log'),
	startedAt: integer('started_at')
});

/** What kind of ride a cardio session is. The numbers are computed by the engine. */
export const plannedCardio = sqliteTable('planned_cardio', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	sessionId: integer('session_id')
		.notNull()
		.references(() => plannedSessions.id, { onDelete: 'cascade' }),
	kind: text('kind').$type<'z2' | 'intervals' | 'shift' | 'lthr_test'>().notNull().default('z2'),
	checkRide: integer('check_ride', { mode: 'boolean' }).notNull().default(false),
	/** JSON snapshot of the prescription, frozen once the ride starts or is logged. */
	prescription: text('prescription')
});

/** The engine's prescription for one exercise in one planned session. */
export const plannedExercises = sqliteTable('planned_exercises', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	sessionId: integer('session_id')
		.notNull()
		.references(() => plannedSessions.id, { onDelete: 'cascade' }),
	exerciseId: integer('exercise_id')
		.notNull()
		.references(() => exercises.id),
	orderIndex: integer('order_index').notNull().default(0),
	prescriptionType: text('prescription_type').$type<'ramp' | 'straight'>().notNull().default('ramp'),
	topWeight: real('top_weight').notNull(), // ramp top set, or straight-set weight
	repMin: integer('rep_min').notNull(),
	repMax: integer('rep_max').notNull(),
	sets: integer('sets').notNull().default(3),
	perSetIncrement: real('per_set_increment'), // ramp step between sets, nullable
	restSeconds: integer('rest_seconds').notNull().default(90), // engine-prescribed rest
	/** Exercises in the same session sharing a number are done as a superset/circuit. */
	supersetGroup: integer('superset_group')
});

/**
 * Every set you actually log. Also where imported JEFIT history lands (source =
 * 'jefit_import', sessionId null). date is denormalized so history queries are easy.
 */
export const loggedSets = sqliteTable('logged_sets', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	sessionId: integer('session_id').references(() => plannedSessions.id, { onDelete: 'set null' }),
	exerciseId: integer('exercise_id')
		.notNull()
		.references(() => exercises.id),
	date: text('date').notNull(), // yyyy-mm-dd
	setIndex: integer('set_index').notNull(),
	weight: real('weight').notNull(),
	reps: integer('reps').notNull(),
	intraAdjusted: integer('intra_adjusted', { mode: 'boolean' }).notNull().default(false),
	swappedFromExerciseId: integer('swapped_from_exercise_id'),
	effortTag: text('effort_tag').$type<'easy' | 'hard'>(),
	source: text('source').$type<'app' | 'jefit_import'>().notNull().default('app'),
	loggedAt: integer('logged_at').notNull().$defaultFn(now)
});

/** Carry-forward engine state per exercise (so progression survives between sessions). */
export const exerciseState = sqliteTable('exercise_state', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	exerciseId: integer('exercise_id')
		.notNull()
		.references(() => exercises.id),
	blockId: integer('block_id').references(() => blocks.id, { onDelete: 'cascade' }),
	currentTop: real('current_top').notNull(),
	consecutiveMisses: integer('consecutive_misses').notNull().default(0),
	lastRepTarget: integer('last_rep_target'),
	/** Weight of the last workout of this lift, and what it earned (flat sets). */
	lastWeight: real('last_weight'),
	lastVerdict: text('last_verdict').$type<'progress' | 'hold' | 'stall' | 'regress'>(),
	/** Estimated one-rep max (engine/strength.ts) and the date it's from. */
	estimate: real('estimate'),
	estimateAt: text('estimate_at'),
	updatedAt: integer('updated_at').notNull().$defaultFn(now)
});

/** A ride that happened — logged by hand or synced from Wahoo. */
export const loggedCardio = sqliteTable('logged_cardio', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	sessionId: integer('session_id').references(() => plannedSessions.id, { onDelete: 'set null' }),
	date: text('date').notNull(), // yyyy-mm-dd (local)
	startedAt: integer('started_at'), // epoch ms
	durationS: integer('duration_s').notNull(),
	avgHr: integer('avg_hr'),
	maxHr: integer('max_hr'),
	/** HR drift %, 2nd half vs 1st half. */
	drift: real('drift'),
	hrr1: integer('hrr1'),
	/** JSON { z1..z5: seconds }. */
	timeInZones: text('time_in_zones'),
	checkRideHr: integer('check_ride_hr'),
	rpe: integer('rpe'),
	kind: text('kind').$type<'z2' | 'intervals' | 'shift' | 'lthr_test' | 'other'>().notNull().default('other'),
	source: text('source').$type<'manual' | 'wahoo'>().notNull().default('manual'),
	/** Wahoo workout id — so a re-sync never imports a ride twice. */
	externalId: text('external_id'),
	/** JSON [[t, bpm], ...] (seconds from start), when a stream is available. */
	hrStream: text('hr_stream'),
	note: text('note'),
	/** JSON CardioState from just before this ride's progression ran (lets a merge redo it). */
	stateBefore: text('state_before'),
	createdAt: integer('created_at').notNull().$defaultFn(now)
});

/**
 * Heart rate recorded during a lifting session — e.g. a Wahoo "Strength"
 * workout from the TICKR strap. Linked to that day's lifts by date and shown in
 * History. Display only: the engine never reads it.
 */
export const liftHr = sqliteTable('lift_hr', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	date: text('date').notNull(), // yyyy-mm-dd (local)
	startedAt: integer('started_at'), // epoch ms
	durationS: integer('duration_s').notNull(),
	avgHr: integer('avg_hr'),
	maxHr: integer('max_hr'),
	source: text('source').$type<'wahoo'>().notNull().default('wahoo'),
	/** Wahoo workout id — so a re-sync never imports it twice. */
	externalId: text('external_id'),
	note: text('note'),
	createdAt: integer('created_at').notNull().$defaultFn(now)
});

/**
 * Body stats: one row per metric per day (weight, body fat, tape measurements).
 * Units are fixed per metric (lb, %, in), see src/lib/body.ts. Display only;
 * the engine never reads it.
 */
export const bodyStats = sqliteTable('body_stats', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	date: text('date').notNull(), // yyyy-mm-dd (local)
	metric: text('metric').notNull(),
	value: real('value').notNull(),
	source: text('source').$type<'manual' | 'jefit_import'>().notNull().default('manual'),
	createdAt: integer('created_at').notNull().$defaultFn(now)
});

/** Cardio progression state. One row (id = 1). */
export const cardioState = sqliteTable('cardio_state', {
	id: integer('id').primaryKey({ autoIncrement: false }).default(1),
	z2ShortMin: integer('z2_short_min').notNull().default(30),
	z2LongMin: integer('z2_long_min').notNull().default(40),
	z2Streak: integer('z2_streak').notNull().default(0),
	z2LastStepWeek: text('z2_last_step_week'),
	intervalLevel: integer('interval_level').notNull().default(0),
	shiftLevel: integer('shift_level').notNull().default(0),
	hardLastStepWeek: text('hard_last_step_week'),
	updatedAt: integer('updated_at').notNull().$defaultFn(now)
});

/** Every check-in (tap, notification button, or Adjust text) — the trend feeds Phase 10. */
export const checkins = sqliteTable('checkins', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	date: text('date').notNull(),
	sessionId: integer('session_id').references(() => plannedSessions.id, { onDelete: 'set null' }),
	level: text('level').$type<'planned' | 'tired' | 'short' | 'skip' | 'sore'>().notNull(),
	timeCapMin: integer('time_cap_min'),
	note: text('note'),
	source: text('source').$type<'tap' | 'notification' | 'ai'>().notNull().default('tap'),
	createdAt: integer('created_at').notNull().$defaultFn(now)
});

/** Small key/value store for background-job state. */
export const meta = sqliteTable('meta', {
	key: text('key').primaryKey(),
	value: text('value').notNull()
});
