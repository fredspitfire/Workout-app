import { describe, it, expect } from 'vitest';
import { epley, loadPct, detrainFactor, estimateOn, estimateFromHistory, updateEstimate } from './strength.ts';

describe('load by phase', () => {
	it('gets heavier as reps and reserve drop', () => {
		const on = loadPct('onramp', 8); // 11 to failure
		const acc = loadPct('accumulation', 6); // 8
		const int = loadPct('intensification', 5); // 6
		expect(on).toBeCloseTo(0.732, 2);
		expect(acc).toBeCloseTo(0.789, 2);
		expect(int).toBeCloseTo(0.833, 2);
		expect(loadPct('deload', 6)).toBeCloseTo(0.75, 2); // 4 in reserve
	});
});

describe('time off', () => {
	it('keeps strength for ~3 weeks, then declines slowly', () => {
		expect(detrainFactor(10)).toBe(1);
		expect(detrainFactor(30)).toBe(0.97);
		expect(detrainFactor(226)).toBe(0.88);
		expect(detrainFactor(300)).toBe(0.88);
		expect(detrainFactor(1500)).toBe(0.85);
		expect(estimateOn({ value: 158, at: '2026-04-19' }, '2026-12-05')).toBeCloseTo(139.0, 1);
	});
});

describe('estimate from history', () => {
	it('uses the latest training period only', () => {
		const e = estimateFromHistory([
			{ date: '2026-01-12', sets: [{ weight: 165, reps: 5 }] },
			{ date: '2026-04-19', sets: [{ weight: 135, reps: 5 }] }
		]);
		expect(e).toEqual({ value: epley(135, 5), at: '2026-04-19' });
	});
	it('takes the best set within six weeks of the last session', () => {
		const e = estimateFromHistory([
			{ date: '2026-08-01', sets: [{ weight: 160, reps: 4 }] },
			{ date: '2026-08-30', sets: [{ weight: 140, reps: 5 }] }
		]);
		expect(e!.value).toBeCloseTo(epley(160, 4));
	});
});

describe('after a workout', () => {
	const t = { weight: 135, repMin: 4, repMax: 6, rir: 2 };
	it('stopping at the top never lowers it, and counts the planned reserve', () => {
		const after = updateEstimate(168, [{ weight: 135, reps: 6 }, { weight: 135, reps: 6 }, { weight: 135, reps: 6 }], t);
		expect(after).toBeCloseTo(Math.max(168, epley(135, 8)), 5);
		expect(updateEstimate(200, [{ weight: 135, reps: 6 }], t)).toBe(200);
	});
	it('rises on evidence of more', () => {
		expect(updateEstimate(150, [{ weight: 145, reps: 6 }], t)).toBeCloseTo(epley(145, 8));
	});
	it('drops to what a set below the range shows, at most 5% in one workout', () => {
		expect(updateEstimate(155, [{ weight: 135, reps: 6 }, { weight: 135, reps: 3 }], t)).toBeCloseTo(epley(135, 3)); // 148.5, within 5%
		expect(updateEstimate(180, [{ weight: 135, reps: 3 }], t)).toBeCloseTo(171); // capped
	});
});
