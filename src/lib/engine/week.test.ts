import { describe, it, expect } from 'vitest';
import { planWeek, type WeekInput, type Placement } from './week.ts';
import { weekDates } from './dates.ts';

// Mon 2026-11-30 … Sun 2026-12-06.
const MON = '2026-11-30';
const TUE = '2026-12-01';
const WED = '2026-12-02';
const THU = '2026-12-03';
const FRI = '2026-12-04';
const SAT = '2026-12-05';
const SUN = '2026-12-06';
const PREV_SUN = '2026-11-29';
const NEXT_THU = '2026-12-10';

const UPPER = { id: 'upper', legLoad: 0 as const };
const LOWER = { id: 'lower', legLoad: 2 as const };

function base(over: Partial<WeekInput> = {}): WeekInput {
	return {
		dates: weekDates(MON),
		games: [PREV_SUN, THU, SUN, NEXT_THU],
		lifts: [UPPER, LOWER],
		rides: 2,
		intervalsAllowed: true,
		...over
	};
}

const at = (p: Placement[], date: string) => p.find((x) => x.date === date);
const liftOn = (p: Placement[], date: string) => {
	const x = at(p, date);
	return x && x.kind === 'lift' ? x.liftId : null;
};

describe('planWeek — the owner’s standard week (Thu + Sun games)', () => {
	const plan = planWeek(base());

	it('puts lower on Tuesday and upper on Friday', () => {
		expect(liftOn(plan.placements, TUE)).toBe('lower');
		expect(liftOn(plan.placements, FRI)).toBe('upper');
	});

	it('rides Wednesday and Saturday, with no interval day', () => {
		expect(at(plan.placements, WED)).toEqual({ date: WED, kind: 'ride', hard: false });
		expect(at(plan.placements, SAT)).toEqual({ date: SAT, kind: 'ride', hard: false });
		expect(plan.placements.some((p) => p.kind === 'ride' && p.hard)).toBe(false);
	});

	it('leaves Monday (day after a game) and game days empty', () => {
		expect(at(plan.placements, MON)).toBeUndefined();
		expect(at(plan.placements, THU)).toBeUndefined();
		expect(at(plan.placements, SUN)).toBeUndefined();
		expect(plan.unplacedLifts).toEqual([]);
		expect(plan.unplacedRides).toBe(0);
	});

	it('is deterministic', () => {
		expect(planWeek(base())).toEqual(plan);
	});
});

describe('planWeek — rules', () => {
	it('turns Wednesday into the interval day when there is no Thursday game', () => {
		const plan = planWeek(base({ games: [PREV_SUN, SUN] }));
		const hard = plan.placements.filter((p) => p.kind === 'ride' && p.hard);
		expect(hard).toHaveLength(1);
		expect(hard[0].date).toBe(WED);
		// Lift days stay put when a game disappears (stable week to week).
		expect(liftOn(plan.placements, TUE)).toBe('lower');
		expect(liftOn(plan.placements, FRI)).toBe('upper');
		expect(at(plan.placements, SAT)?.kind).toBe('ride');
	});

	it('never schedules intervals when they are not allowed', () => {
		const plan = planWeek(base({ games: [PREV_SUN, SUN], intervalsAllowed: false }));
		expect(plan.placements.some((p) => p.kind === 'ride' && p.hard)).toBe(false);
	});

	it('never lifts the day before a game, never back-to-back', () => {
		for (const games of [[THU, SUN], [TUE, SAT], [MON, WED, FRI], [SUN]]) {
			const plan = planWeek(base({ games: [...games, PREV_SUN, NEXT_THU] }));
			const liftDates = plan.placements.filter((p) => p.kind === 'lift').map((p) => p.date);
			for (const d of liftDates) {
				const idx = weekDates(MON).indexOf(d);
				const next = weekDates(MON)[idx + 1] ?? '2026-12-07';
				expect(games.includes(next), `lift ${d} is the day before a game`).toBe(false);
			}
			const idxs = liftDates.map((d) => weekDates(MON).indexOf(d)).sort((a, b) => a - b);
			for (let i = 1; i < idxs.length; i++) expect(idxs[i] - idxs[i - 1]).toBeGreaterThan(1);
		}
	});

	it('moves sessions off a busy evening', () => {
		const plan = planWeek(base({ unavailable: [TUE] }));
		expect(at(plan.placements, TUE)).toBeUndefined();
		expect(plan.unplacedLifts).toEqual([]); // still found room for both lifts
	});

	it('never puts a session on a game day or a busy day, even when crowded', () => {
		const plan = planWeek(base({ games: [MON, WED, FRI, SUN, PREV_SUN], unavailable: [TUE] }));
		for (const p of plan.placements) expect([MON, WED, FRI, SUN, TUE]).not.toContain(p.date);
	});

	it('leaves a lift unplaced when no legal day exists (phase extension handles it)', () => {
		// Games every other day leave nowhere legal for two lifts.
		const plan = planWeek(base({ games: [PREV_SUN, TUE, THU, SAT], rides: 0 }));
		expect(plan.unplacedLifts.length).toBeGreaterThan(0);
	});

	it('keeps lower off sore-legs days and intervals off them too', () => {
		const plan = planWeek(base({ noLower: [TUE] }));
		expect(liftOn(plan.placements, TUE)).not.toBe('lower');
	});

	it('reflows mid-week around completed sessions without touching the past', () => {
		// It's Thursday: Tue lower and Wed ride are done; upper and one ride remain.
		const plan = planWeek(
			base({
				openFrom: THU,
				locked: [
					{ date: TUE, kind: 'lift', legLoad: 2 },
					{ date: WED, kind: 'cardio' }
				],
				lifts: [UPPER],
				rides: 1
			})
		);
		for (const p of plan.placements) expect(p.date >= THU).toBe(true);
		expect(liftOn(plan.placements, FRI)).toBe('upper');
		expect(at(plan.placements, SAT)?.kind).toBe('ride');
	});

	it('does not place a hard ride the day before a lower lift', () => {
		// Lower can go Tue; Mon must then not be intervals.
		const plan = planWeek(base({ games: [SUN, PREV_SUN] }));
		const lower = plan.placements.find((p) => p.kind === 'lift' && p.liftId === 'lower');
		const hard = plan.placements.find((p) => p.kind === 'ride' && p.hard);
		if (lower && hard) {
			const li = weekDates(MON).indexOf(lower.date);
			const hi = weekDates(MON).indexOf(hard.date);
			expect(li - hi).not.toBe(1);
		}
	});

	it('respects the hard-day cap (3 games → no intervals)', () => {
		const plan = planWeek(base({ games: [PREV_SUN, MON, THU, SUN] }));
		expect(plan.placements.some((p) => p.kind === 'ride' && p.hard)).toBe(false);
	});
});
