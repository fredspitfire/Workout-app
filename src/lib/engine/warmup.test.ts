import { describe, it, expect } from 'vitest';
import { warmupSets, planWarmups, firstWorkWeight } from './warmup.ts';
import { generateRamp } from './ramp.ts';

describe('warmupSets', () => {
	it('builds bar → 40/60/80% for a heavy first work set', () => {
		expect(warmupSets(225)).toEqual([
			{ weight: 45, reps: 10 },
			{ weight: 90, reps: 8 },
			{ weight: 135, reps: 5 },
			{ weight: 180, reps: 3 }
		]);
	});

	it('drops steps that round onto the bar or each other for a light first set', () => {
		// 40% of 100 = 40 → under the bar, skipped
		expect(warmupSets(100)).toEqual([
			{ weight: 45, reps: 10 },
			{ weight: 60, reps: 5 },
			{ weight: 80, reps: 3 }
		]);
		expect(warmupSets(70)).toEqual([
			{ weight: 45, reps: 10 },
			{ weight: 55, reps: 3 }
		]);
	});

	it('never reaches the work weight and stays on the plate increment', () => {
		for (const w of [50, 65, 95, 135, 185, 315]) {
			for (const s of warmupSets(w)) {
				expect(s.weight).toBeLessThan(w);
				expect(s.weight % 5).toBe(0);
			}
		}
	});

	it('gives nothing when the work set is the empty bar (or lighter)', () => {
		expect(warmupSets(45)).toEqual([]);
		expect(warmupSets(30)).toEqual([]);
	});

	it('a primer is one set at ~60%', () => {
		expect(warmupSets(185, { full: false })).toEqual([{ weight: 110, reps: 5 }]);
		expect(warmupSets(60, { full: false })).toEqual([]); // 60% lands on the bar
	});
});

describe('planWarmups', () => {
	const squat = { type: 'ramp' as const, topWeight: 140, sets: 5, perSetIncrement: 10, increment: 5, equipmentType: 'barbell', isCompound: true };
	const dead = { ...squat, topWeight: 150, perSetIncrement: 20 };
	const curl = { type: 'straight' as const, topWeight: 60, sets: 3, perSetIncrement: null, increment: 5, equipmentType: 'machine', isCompound: false };

	it('first work weight is the bottom of the ramp, matching the ramp engine', () => {
		expect(firstWorkWeight(squat)).toBe(generateRamp(140, 8, 5, 10, 5).sets[0].weight);
		expect(firstWorkWeight(curl)).toBe(60);
	});

	it('full build-up on the first barbell lift, a primer on later ones, none on machines', () => {
		const w = planWarmups([curl, squat, dead]);
		expect(w[0]).toEqual([]);
		expect(w[1]).toEqual([
			{ weight: 45, reps: 10 },
			{ weight: 60, reps: 5 },
			{ weight: 80, reps: 3 }
		]);
		expect(w[2].length).toBeLessThanOrEqual(1); // deadlift starts at 70 → primer at most
	});
});
