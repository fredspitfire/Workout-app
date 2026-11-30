import { describe, it, expect } from 'vitest';
import {
	e1rm,
	exerciseKey,
	muscleOf,
	summarizeLifts,
	beats,
	bestsOf,
	setsByMuscle,
	weekStreak,
	monthGrid,
	periodRange,
	type SetRow
} from './progress.ts';

const row = (date: string, name: string, weight: number, reps: number, exerciseId = 1, primary = 'unknown'): SetRow => ({
	date,
	exerciseId,
	name,
	primary,
	weight,
	reps
});

describe('estimated 1RM', () => {
	it('uses Epley for 1–12 reps and ignores high reps and no load', () => {
		expect(e1rm(200, 1)).toBe(200);
		expect(e1rm(150, 5)).toBe(175);
		expect(e1rm(100, 15)).toBe(0);
		expect(e1rm(0, 10)).toBe(0);
	});
});

describe('exercise names and muscles', () => {
	it('folds spelling variants of the same lift together', () => {
		expect(exerciseKey('Pull Ups')).toBe(exerciseKey('Pull-Up'));
		expect(exerciseKey('Cable Triceps Pushdown')).toBe(exerciseKey('Cable Tricep Pushdown'));
		expect(exerciseKey('Crunches')).toBe(exerciseKey('Crunch'));
		expect(exerciseKey('Barbell Bench Press')).toBe('barbell bench press');
	});

	it('uses the stored muscle, else reads it from the name', () => {
		expect(muscleOf('legs', 'Barbell Squat')).toBe('Quads');
		expect(muscleOf('unknown', 'Barbell Standing Military Press')).toBe('Shoulders');
		expect(muscleOf('unknown', 'Kneeling Leg Curl')).toBe('Hamstrings');
		expect(muscleOf('unknown', 'EZ Bar Seated Close Grip Concentration Curl')).toBe('Biceps');
		expect(muscleOf('unknown', 'Barbell Close Grip Bench Press')).toBe('Triceps');
		expect(muscleOf('unknown', 'Dumbbell Incline Bench Row')).toBe('Back');
		expect(muscleOf('unknown', 'Dumbbell Bent-Over Reverse Fly')).toBe('Shoulders');
		expect(muscleOf('unknown', 'Barbell Standing Calf Raise')).toBe('Calves');
		expect(muscleOf('unknown', 'Hanging Knee Raise')).toBe('Abs');
		expect(muscleOf('unknown', 'Dumbbell hang power clean')).toBeNull();
	});
});

describe('lift summaries and records', () => {
	const rows = [
		row('2026-01-05', 'Barbell Bench Press', 135, 8),
		row('2026-01-05', 'Barbell Bench Press', 155, 5),
		row('2026-01-12', 'Barbell Bench Press', 160, 3), // heavier, lower e1RM
		row('2026-01-19', 'Barbell Bench Press', 155, 8), // best e1RM
		row('2026-01-19', 'Barbell Bench Press', 155, 8),
		row('2026-01-05', 'Pull Ups', 0, 8, 2, 'back'),
		row('2026-01-12', 'Pull-Up', 0, 10, 3),
		row('2026-01-05', 'Indoor Cycling', 0, 1800, 4)
	];
	const lifts = summarizeLifts(rows);

	it('drops cardio and merges spelling variants', () => {
		expect([...lifts.keys()].sort()).toEqual(['barbell bench press', 'pull up']);
		const pull = lifts.get('pull up')!;
		expect(pull.ids).toEqual([2, 3]);
		expect(pull.id).toBe(3); // most recent
		expect(pull.muscle).toBe('Back');
	});

	it('marks PRs against earlier sessions only', () => {
		const bench = lifts.get('barbell bench press')!;
		expect(bench.sessions.map((s) => s.prs)).toEqual([[], ['weight'], ['e1rm']]);
		expect(lifts.get('pull up')!.sessions.map((s) => s.prs)).toEqual([[], ['reps']]);
	});

	it('keeps all-time records with their dates', () => {
		const r = lifts.get('barbell bench press')!.records;
		expect(r.weight).toEqual({ value: 160, reps: 3, date: '2026-01-12' });
		expect(r.e1rm?.date).toBe('2026-01-19');
		expect(r.e1rm?.value).toBeCloseTo(196.33, 1);
		expect(r.volume).toEqual({ value: 2480, date: '2026-01-19' });
		expect(lifts.get('pull up')!.records.reps).toEqual({ value: 10, date: '2026-01-12' });
	});

	it('ignores a stray no-load set on a loaded lift', () => {
		const l = summarizeLifts([row('2026-01-05', 'Barbell Squat', 135, 5), row('2026-01-12', 'Barbell Squat', 0, 8), row('2026-01-19', 'Barbell Squat', 0, 10)]).get('barbell squat')!;
		expect(l.records.reps).toBeNull();
		expect(l.sessions.flatMap((s) => s.prs)).toEqual([]);
	});

	it('flags a live set that beats the record, never on a first-ever lift', () => {
		const best = bestsOf(lifts.get('barbell bench press'));
		expect(beats(best, { weight: 165, reps: 1 })).toEqual(['weight']);
		expect(beats(best, { weight: 160, reps: 8 })).toEqual(['e1rm']);
		expect(beats(best, { weight: 135, reps: 5 })).toEqual([]);
		expect(beats(null, { weight: 300, reps: 5 })).toEqual([]);
		expect(beats(bestsOf(lifts.get('pull up')), { weight: 0, reps: 11 })).toEqual(['reps']);
	});
});

describe('sets per muscle', () => {
	it('counts sets in the date range by muscle group', () => {
		const rows = [
			row('2026-11-24', 'Barbell Squat', 135, 5, 1, 'legs'),
			row('2026-11-24', 'Barbell Squat', 155, 5, 1, 'legs'),
			row('2026-11-24', 'Leg Extension', 50, 12),
			row('2026-11-27', 'Barbell Bench Press', 135, 8, 2, 'chest'),
			row('2026-11-20', 'Barbell Bench Press', 135, 8, 2, 'chest'), // before the range
			row('2026-11-25', 'Indoor Cycling', 0, 1800)
		];
		expect(setsByMuscle(rows, '2026-11-23', '2026-11-29')).toEqual({ Quads: 3, Chest: 1 });
	});
});

describe('streaks and calendar', () => {
	it('counts weeks in a row, letting the current week stay open', () => {
		// Mondays: Nov 2, 9, 16, 23 (2026). Today Wed Nov 25, nothing this week yet.
		const dates = ['2026-11-03', '2026-11-12', '2026-11-20', '2026-10-01', '2026-10-08'];
		expect(weekStreak(dates, '2026-11-25')).toEqual({ current: 3, best: 3 });
		expect(weekStreak([...dates, '2026-11-24'], '2026-11-25').current).toBe(4);
		expect(weekStreak(['2026-11-03'], '2026-11-25').current).toBe(0);
	});

	it('lays out a month Monday first', () => {
		const g = monthGrid('2026-11'); // Nov 1 2026 is a Sunday
		expect(g[0]).toEqual([null, null, null, null, null, null, '2026-11-01']);
		expect(g[g.length - 1][0]).toBe('2026-11-30');
		expect(g.flat().filter(Boolean)).toHaveLength(30);
	});

	it('parses review periods', () => {
		expect(periodRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28', prev: '2026-01', next: '2026-03', kind: 'month' });
		expect(periodRange('2026-12')?.next).toBe('2027-01');
		expect(periodRange('2026')).toMatchObject({ from: '2026-01-01', to: '2026-12-31', kind: 'year' });
		expect(periodRange('2026-13')).toBeNull();
		expect(periodRange('junk')).toBeNull();
	});
});
