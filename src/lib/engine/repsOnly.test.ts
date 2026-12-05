import { describe, it, expect } from 'vitest';
import { isRepsOnly, repsOnlyRange } from './repsOnly.ts';

describe('reps-only lifts', () => {
	it('is bodyweight with no load increment', () => {
		expect(isRepsOnly({ equipmentType: 'bodyweight', increment: 0 })).toBe(true);
		expect(isRepsOnly({ equipmentType: 'bodyweight', increment: 5 })).toBe(false); // weighted pull-up
		expect(isRepsOnly({ equipmentType: 'barbell', increment: 0 })).toBe(false);
	});

	it('aims one rep past the lowest set last time', () => {
		const base = { min: 4, max: 6 };
		expect(repsOnlyRange([3, 3, 3], base, 'compound', 'accumulation')).toEqual({ min: 2, max: 4 });
		expect(repsOnlyRange([4, 4, 3], base, 'compound', 'accumulation')).toEqual({ min: 2, max: 4 });
		expect(repsOnlyRange([4, 4, 4], base, 'compound', 'accumulation')).toEqual({ min: 3, max: 5 });
		expect(repsOnlyRange([1], base, 'compound', 'onramp')).toEqual({ min: 1, max: 2 });
	});

	it('keeps last reps on deload, caps high, and falls back without history', () => {
		const base = { min: 8, max: 12 };
		expect(repsOnlyRange([10, 10], base, 'accessory', 'deload')).toEqual({ min: 8, max: 10 });
		expect(repsOnlyRange([25, 25], base, 'accessory', 'accumulation')).toEqual({ min: 18, max: 20 });
		expect(repsOnlyRange([], base, 'accessory', 'accumulation')).toEqual(base);
		expect(repsOnlyRange(null, base, 'compound', 'accumulation')).toEqual(base);
	});
});
