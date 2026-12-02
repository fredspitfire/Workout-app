import { describe, it, expect } from 'vitest';
import { liftVerdict, gatedWeight, carryResult } from './progression.ts';

const t = { weight: 140, sets: 3, repMin: 5, repMax: 8 };
const s = (weight: number, reps: number) => ({ weight, reps });

describe('flat sets: judged on the whole workout', () => {
	it('progresses only when every set hits the top at the weight', () => {
		expect(liftVerdict([s(140, 8), s(140, 8), s(140, 8)], t)).toBe('progress');
		expect(liftVerdict([s(140, 8), s(140, 8), s(140, 7)], t)).toBe('hold');
		expect(liftVerdict([s(140, 8), s(140, 8)], t)).toBe('hold'); // a set missing
		expect(liftVerdict([s(140, 8), s(135, 8), s(135, 8)], t)).toBe('hold'); // eased down
		expect(liftVerdict([s(145, 8), s(145, 8), s(145, 8)], t)).toBe('progress'); // heavier counts
	});
	it('stalls when a set falls below the range', () => {
		expect(liftVerdict([s(140, 8), s(140, 6), s(140, 4)], t)).toBe('stall');
	});
});

describe('next weight', () => {
	it('climbs at least one increment after a full workout', () => {
		expect(gatedWeight(140, { weight: 140, verdict: 'progress' }, 5)).toBe(145);
		expect(gatedWeight(150, { weight: 140, verdict: 'progress' }, 5)).toBe(150); // phase already climbs more
	});
	it('does not climb until it is earned', () => {
		expect(gatedWeight(150, { weight: 140, verdict: 'hold' }, 5)).toBe(140);
		expect(gatedWeight(150, { weight: 140, verdict: 'stall' }, 5)).toBe(140);
		expect(gatedWeight(105, { weight: 140, verdict: 'hold' }, 5)).toBe(105); // deload / lighter schedule stands
	});
	it('backs off after two stalls in a row', () => {
		const one = carryResult(140, 'stall', 0);
		expect(one.last.verdict).toBe('stall');
		const two = carryResult(140, 'stall', one.stalls);
		expect(two.last.verdict).toBe('regress');
		expect(gatedWeight(150, two.last, 5)).toBe(125);
	});
	it('a new block or new lift follows the schedule', () => {
		expect(gatedWeight(150, null, 5)).toBe(150);
	});
});
