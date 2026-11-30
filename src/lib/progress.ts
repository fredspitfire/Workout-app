/**
 * Progress maths (owner-requested 2026-11-30): estimated 1RM, personal records,
 * per-lift history, sets per muscle, streaks and the month calendar.
 *
 * Pure functions over logged sets, so they are tested and shared by the server
 * (Progress pages) and the client (the live PR badge while lifting).
 * Display only: the engine never reads any of this.
 */
import { addDays, weekdayOf } from './engine/dates.ts';

export interface SetRow {
	date: string;
	exerciseId: number;
	name: string;
	/** exercises.primary_muscle as stored (may be 'unknown' for JEFIT imports) */
	primary: string;
	weight: number;
	reps: number;
}

// ---- estimated 1RM -------------------------------------------------------

/** Epley estimate. Only for 1–12 reps with a load: past 12 reps the estimate is noise. */
export function e1rm(weight: number, reps: number): number {
	if (!(weight > 0) || reps < 1 || reps > 12) return 0;
	return reps === 1 ? weight : weight * (1 + reps / 30);
}

// ---- which exercise is which ---------------------------------------------

/** JEFIT stored cardio as "exercises" (weight 0, seconds in reps). Not lifts. */
const CARDIO_NAME = /cycl|bike|treadmill|ellip|stair|swim|skat|walk|jog|\brun\b|\bride\b/i;
export const isCardioName = (name: string): boolean => !name.trim() || CARDIO_NAME.test(name);

/** Holds logged as seconds in the reps field. */
const TIMED = /plank|wall ?chair|wall ?sit|\bhold\b/i;
export const isTimed = (name: string): boolean => TIMED.test(name);

/**
 * Name key that folds the same lift logged under slightly different names
 * ("Pull Ups" / "Pull-Up", "Tricep" / "Triceps", "Dumbell" / "Dumbbell").
 */
export function exerciseKey(name: string): string {
	return name
		.toLowerCase()
		.replace(/dumbell/g, 'dumbbell')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
		.split(' ')
		.map((w) => (w.length > 3 && w.endsWith('ches') ? w.slice(0, -2) : w.length >= 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
		.join(' ');
}

// ---- muscle groups -------------------------------------------------------

export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs', 'Traps', 'Forearms'] as const;
export type Muscle = (typeof MUSCLES)[number];

const FROM_PRIMARY: Record<string, Muscle> = {
	chest: 'Chest',
	back: 'Back',
	lats: 'Back',
	'middle back': 'Back',
	'lower back': 'Back',
	shoulders: 'Shoulders',
	'rear delts': 'Shoulders',
	biceps: 'Biceps',
	triceps: 'Triceps',
	quadriceps: 'Quads',
	quads: 'Quads',
	legs: 'Quads',
	hamstrings: 'Hamstrings',
	glutes: 'Glutes',
	abductors: 'Glutes',
	adductors: 'Glutes',
	calves: 'Calves',
	abdominals: 'Abs',
	core: 'Abs',
	traps: 'Traps',
	neck: 'Traps',
	forearms: 'Forearms'
};

/** Most JEFIT imports have no muscle stored, so it's read from the name. Order matters. */
const NAME_RULES: [RegExp, Muscle][] = [
	[/calf/, 'Calves'],
	[/leg raise|knee raise|crunch|sit ?up|plank|russian twist|wood ?chop|oblique|ab wheel|hollow/, 'Abs'],
	[/shrug/, 'Traps'],
	[/wrist|reverse curl|forearm/, 'Forearms'],
	[/leg curl|hamstring|good morning|romanian|stiff|\brdl\b|nordic/, 'Hamstrings'],
	[/hip thrust|glute|pull ?through|abduct|adduct/, 'Glutes'],
	[/squat|lunge|leg press|leg extension|wall chair|wall sit|step ?up|\bhack\b/, 'Quads'],
	[/deadlift|rack pull/, 'Back'],
	[/rear delt|reverse fly|back fly|delt raise|face pull|upright row|up right row|lateral|front raise|rotation|arnold|military|shoulder press|overhead press|seated press|behind the head/, 'Shoulders'],
	[/curl/, 'Biceps'],
	[/tricep|pushdown|kickback|skull|close (grip|hand)|bench dip/, 'Triceps'],
	[/\brow\b|pull ?up|chin|pull ?down|pulldown|pullover|shoulder extension|\blat\b/, 'Back'],
	[/dip|bench|fly|flye|cross ?over|push ?up|pushup|chest|incline|decline/, 'Chest'],
	[/press|raise|delt/, 'Shoulders']
];

export function muscleOf(primary: string, name: string): Muscle | null {
	const known = FROM_PRIMARY[primary.trim().toLowerCase()];
	if (known) return known;
	const n = name.toLowerCase().replace(/-/g, ' ');
	for (const [re, m] of NAME_RULES) if (re.test(n)) return m;
	return null;
}

// ---- lifts, sessions, records --------------------------------------------

export type PrKind = 'weight' | 'e1rm' | 'reps';
export const PR_LABEL: Record<PrKind, string> = { weight: 'Heaviest', e1rm: 'Est. 1RM', reps: 'Most reps' };

export interface Session {
	date: string;
	sets: { weight: number; reps: number }[];
	/** heaviest set (most reps on a tie) */
	top: { weight: number; reps: number };
	e1rm: number;
	/** the set the estimated 1RM comes from */
	e1rmSet: { weight: number; reps: number };
	volume: number;
	/** most reps in one set with no load (bodyweight lifts) */
	bwReps: number;
	/** records this session beat (empty on a lift's first session) */
	prs: PrKind[];
}

export interface Records {
	weight: { value: number; reps: number; date: string } | null;
	e1rm: { value: number; weight: number; reps: number; date: string } | null;
	reps: { value: number; date: string } | null;
	volume: { value: number; date: string } | null;
}

export interface Lift {
	key: string;
	/** every exercise id folded into this lift */
	ids: number[];
	/** the id used in links (most recently logged) */
	id: number;
	name: string;
	muscle: Muscle | null;
	timed: boolean;
	sessions: Session[]; // oldest first
	records: Records;
	setCount: number;
}

/** Running bests for the live PR check: what a new set must beat. */
export interface Bests {
	weight: number;
	e1rm: number;
	reps: number;
}

const EPS = 0.01;

/** Which records a set beats. Nothing counts as a PR on a lift with no history. */
export function beats(best: Bests | null | undefined, set: { weight: number; reps: number }): PrKind[] {
	if (!best || (best.weight <= 0 && best.e1rm <= 0 && best.reps <= 0)) return [];
	const out: PrKind[] = [];
	if (set.weight > 0) {
		if (best.weight > 0 && set.weight > best.weight + EPS) out.push('weight');
		const e = e1rm(set.weight, set.reps);
		if (best.e1rm > 0 && e > best.e1rm + EPS) out.push('e1rm');
	} else if (best.reps > 0 && set.reps > best.reps) out.push('reps');
	return out;
}

/** Fold a set into running bests. */
export function addToBests(best: Bests, set: { weight: number; reps: number }): Bests {
	return {
		weight: Math.max(best.weight, set.weight > 0 ? set.weight : 0),
		e1rm: Math.max(best.e1rm, e1rm(set.weight, set.reps)),
		reps: Math.max(best.reps, set.weight > 0 ? 0 : set.reps)
	};
}

export const NO_BESTS: Bests = { weight: 0, e1rm: 0, reps: 0 };

/**
 * Group sets into lifts (by name key) and sessions (by date), oldest first,
 * with all-time records and the PRs each session set. Cardio rows are dropped.
 */
export function summarizeLifts(rows: SetRow[]): Map<string, Lift> {
	const sorted = rows.filter((r) => !isCardioName(r.name)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
	const lifts = new Map<string, Lift>();
	const byDate = new Map<string, Map<string, { weight: number; reps: number }[]>>();
	for (const r of sorted) {
		const key = exerciseKey(r.name);
		let lift = lifts.get(key);
		if (!lift) {
			lift = { key, ids: [], id: r.exerciseId, name: r.name.trim(), muscle: null, timed: isTimed(r.name), sessions: [], records: { weight: null, e1rm: null, reps: null, volume: null }, setCount: 0 };
			lifts.set(key, lift);
			byDate.set(key, new Map());
		}
		if (!lift.ids.includes(r.exerciseId)) lift.ids.push(r.exerciseId);
		lift.id = r.exerciseId; // most recent wins
		lift.name = r.name.trim();
		lift.muscle = muscleOf(r.primary, r.name) ?? lift.muscle;
		lift.setCount++;
		const days = byDate.get(key)!;
		if (!days.has(r.date)) days.set(r.date, []);
		days.get(r.date)!.push({ weight: r.weight, reps: r.reps });
	}

	for (const lift of lifts.values()) {
		let best = { ...NO_BESTS };
		const rec = lift.records;
		for (const [date, sets] of byDate.get(lift.key)!) {
			const top = sets.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a));
			let e = 0;
			let eSet = sets[0];
			let bwReps = 0;
			let volume = 0;
			for (const s of sets) {
				const x = e1rm(s.weight, s.reps);
				if (x > e) {
					e = x;
					eSet = s;
				}
				if (!(s.weight > 0)) bwReps = Math.max(bwReps, s.reps);
				else volume += s.weight * s.reps;
			}
			// PRs against everything before this day.
			const prs = new Set<PrKind>();
			for (const s of sets) for (const k of beats(best, s)) prs.add(k);
			for (const s of sets) best = addToBests(best, s);
			lift.sessions.push({ date, sets, top, e1rm: e, e1rmSet: eSet, volume, bwReps, prs: [...prs] });

			if (top.weight > 0 && (!rec.weight || top.weight > rec.weight.value)) rec.weight = { value: top.weight, reps: top.reps, date };
			if (e > 0 && (!rec.e1rm || e > rec.e1rm.value)) rec.e1rm = { value: e, weight: eSet.weight, reps: eSet.reps, date };
			if (bwReps > 0 && (!rec.reps || bwReps > rec.reps.value)) rec.reps = { value: bwReps, date };
			if (volume > 0 && (!rec.volume || volume > rec.volume.value)) rec.volume = { value: volume, date };
		}
		// A loaded lift's odd no-load set (an empty-bar or typo row) isn't a rep record.
		if (rec.weight) {
			rec.reps = null;
			for (const s of lift.sessions) s.prs = s.prs.filter((k) => k !== 'reps');
		}
	}
	return lifts;
}

/** All-time bests from records (for the live PR check). */
export function bestsOf(lift: Lift | undefined): Bests | null {
	if (!lift) return null;
	return { weight: lift.records.weight?.value ?? 0, e1rm: lift.records.e1rm?.value ?? 0, reps: lift.records.reps?.value ?? 0 };
}

/** Estimated 1RM for display: whole pounds (it's an estimate). */
export function fmt1rm(v: number): string {
	return String(Math.round(v));
}

// ---- sets per muscle -----------------------------------------------------

/** Logged sets per muscle group for dates in [from, to]. */
export function setsByMuscle(rows: SetRow[], from: string, to: string): Partial<Record<Muscle, number>> {
	const out: Partial<Record<Muscle, number>> = {};
	for (const r of rows) {
		if (r.date < from || r.date > to || isCardioName(r.name)) continue;
		const m = muscleOf(r.primary, r.name);
		if (m) out[m] = (out[m] ?? 0) + 1;
	}
	return out;
}

// ---- weeks, streaks, calendar --------------------------------------------

/** Monday of the week containing `iso`. */
export const mondayOf = (iso: string): string => addDays(iso, -((weekdayOf(iso) + 6) % 7));

/**
 * Weeks in a row with at least one workout. The current week only adds to the
 * streak once it has a workout; until then the streak runs to last week.
 */
export function weekStreak(dates: Iterable<string>, today: string): { current: number; best: number } {
	const weeks = new Set<string>();
	for (const d of dates) if (d <= today) weeks.add(mondayOf(d));
	let w = mondayOf(today);
	if (!weeks.has(w)) w = addDays(w, -7);
	let current = 0;
	while (weeks.has(w)) {
		current++;
		w = addDays(w, -7);
	}
	let best = 0;
	let run = 0;
	let prev = '';
	for (const wk of [...weeks].sort()) {
		run = prev && addDays(prev, 7) === wk ? run + 1 : 1;
		best = Math.max(best, run);
		prev = wk;
	}
	return { current, best };
}

/** Month grid, Monday first: rows of 7 dates, null outside the month. */
export function monthGrid(ym: string): (string | null)[][] {
	const first = `${ym}-01`;
	const [y, m] = ym.split('-').map(Number);
	const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
	const lead = (weekdayOf(first) + 6) % 7;
	const cells: (string | null)[] = Array.from({ length: lead }, () => null);
	for (let i = 0; i < days; i++) cells.push(addDays(first, i));
	while (cells.length % 7) cells.push(null);
	return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** 'YYYY-MM' or 'YYYY' → first and last date, with the neighbouring periods. */
export function periodRange(p: string): { from: string; to: string; prev: string; next: string; kind: 'month' | 'year' } | null {
	if (/^\d{4}$/.test(p)) {
		const y = Number(p);
		return { from: `${y}-01-01`, to: `${y}-12-31`, prev: String(y - 1), next: String(y + 1), kind: 'year' };
	}
	const m = /^(\d{4})-(\d{2})$/.exec(p);
	if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
	const y = Number(m[1]);
	const mo = Number(m[2]);
	const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
	const ym = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, '0')}`;
	return {
		from: `${p}-01`,
		to: `${p}-${String(last).padStart(2, '0')}`,
		prev: mo === 1 ? ym(y - 1, 12) : ym(y, mo - 1),
		next: mo === 12 ? ym(y + 1, 1) : ym(y, mo + 1),
		kind: 'month'
	};
}

// ---- formatting ----------------------------------------------------------

/** Weights: whole numbers stay whole, otherwise one decimal. */
export const fmtLb = (v: number): string => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1));
export const fmtInt = (v: number): string => Math.round(v).toLocaleString('en-US');
/** Big totals for tiles: 167k, 12.4k, 950. */
export const fmtCompact = (v: number): string =>
	Math.abs(v) >= 100_000 ? `${Math.round(v / 1000)}k` : Math.abs(v) >= 10_000 ? `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k` : fmtInt(v);
