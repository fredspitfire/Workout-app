import { describe, it, expect } from 'vitest';
import { recoveryMap, rideLoad, checkinBoost, GAME_LOAD, type Load } from './recovery.ts';

const H = 3_600_000;
const now = Date.parse('2026-12-01T20:00:00');
const get = (loads: Load[], m: string, boost = 1) => recoveryMap(loads, now, boost).find((r) => r.muscle === m)!;

describe('recovery map', () => {
	it('is fully recovered with nothing recent', () => {
		expect(recoveryMap([], now).every((r) => r.pct === 100 && r.readyInH === 0)).toBe(true);
	});

	it('fades a hard session over the muscle window', () => {
		const legs: Load[] = [{ at: now, muscle: 'Quads', sets: 10 }];
		expect(get(legs, 'Quads')).toEqual({ muscle: 'Quads', pct: 0, readyInH: 58 }); // 80% at 0.8 × 72 h
		const yesterday: Load[] = [{ at: now - 36 * H, muscle: 'Quads', sets: 10 }];
		expect(get(yesterday, 'Quads').pct).toBe(50);
		// Small muscles recover faster (48 h window).
		expect(get([{ at: now - 24 * H, muscle: 'Biceps', sets: 10 }], 'Biceps').pct).toBe(50);
		// Old work no longer counts.
		expect(get([{ at: now - 80 * H, muscle: 'Quads', sets: 10 }], 'Quads').pct).toBe(100);
		// Future-dated loads don't count yet.
		expect(get([{ at: now + H, muscle: 'Quads', sets: 10 }], 'Quads').pct).toBe(100);
	});

	it('adds hockey, rides and a sore check-in', () => {
		expect(GAME_LOAD.Quads).toBeGreaterThan(GAME_LOAD.Calves!);
		expect(rideLoad(60, true)).toEqual({ Quads: 4, Glutes: 2 });
		const loads: Load[] = [{ at: now, muscle: 'Quads', sets: 5 }];
		expect(get(loads, 'Quads').pct).toBe(50);
		expect(get(loads, 'Quads', checkinBoost('sore')).pct).toBe(35);
		expect(checkinBoost('planned')).toBe(1);
	});
});
