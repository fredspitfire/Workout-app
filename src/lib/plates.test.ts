import { describe, it, expect } from 'vitest';
import { loadBar, loadPin, parsePlates, DEFAULT_PLATES } from './plates.ts';

const home = parsePlates(DEFAULT_PLATES); // 45×2, 35×1, 25×2, 10×2, 5×2, 2.5×2 pairs

describe('plate calculator', () => {
	it('loads the fewest plates for an exact weight', () => {
		expect(loadBar(135, 45, home).below).toEqual({ perSide: [45], total: 135, exact: true });
		expect(loadBar(185, 45, home).below.perSide).toEqual([45, 25]);
		expect(loadBar(160, 45, home).below.perSide).toEqual([45, 10, 2.5]);
		expect(loadBar(115, 45, home).below.perSide).toEqual([35]);
	});

	it('respects how many pairs you own', () => {
		// 3 × 45 per side needs 3 pairs; only 2 owned.
		const r = loadBar(315, 45, home);
		expect(r.below.exact).toBe(true);
		expect(r.below.perSide.reduce((a, b) => a + b, 0)).toBe(135);
		expect(r.below.perSide.filter((p) => p === 45)).toHaveLength(2);
	});

	it('gives the closest loads either side when it cannot be made', () => {
		const r = loadBar(187, 45, home);
		expect(r.below.total).toBe(185);
		expect(r.above?.total).toBe(190);
		const max = loadBar(1000, 45, home);
		expect(max.below.total).toBe(45 + 2 * (90 + 35 + 50 + 20 + 10 + 5));
		expect(max.above).toBeNull();
	});

	it('handles an empty bar and bad inventory', () => {
		expect(loadBar(45, 45, home).below).toEqual({ perSide: [], total: 45, exact: true });
		expect(loadBar(30, 45, home).below.exact).toBe(false);
		expect(parsePlates('not json')).toEqual(home);
		expect(parsePlates('{"45":0,"25":"2","x":3}')).toEqual([{ weight: 25, pairs: 2 }]);
	});

	it('loads the cable pin with single plates', () => {
		const mine = parsePlates('{"45":2,"25":2,"10":2,"5":2,"2.5":2}');
		expect(loadPin(50, mine).below).toEqual({ perSide: [45, 5], total: 50, exact: true });
		// Two of the same plate can both go on the pin.
		expect(loadPin(20, mine).below.perSide).toEqual([10, 10]);
		expect(loadPin(37.5, mine).below.perSide).toEqual([25, 10, 2.5]);
		expect(loadPin(0, mine).below).toEqual({ perSide: [], total: 0, exact: true });
		const r = loadPin(1, mine);
		expect(r.below.total).toBe(0);
		expect(r.above?.total).toBe(2.5);
	});
});
