import { describe, it, expect } from 'vitest';
import {
	CARDIO_DEFAULTS as C,
	estimateHrMax,
	resolveZones,
	zonesFromLthr,
	initialCardioState,
	prescribeRide,
	adjustRide,
	hrDrift,
	timeInZones,
	sustainedMax,
	hrr1,
	stepTimeline,
	intervalHits,
	lthrFromTest,
	progressRide,
	lthrTestDue,
	qualityKind,
	type HrSample,
	type CardioState
} from './cardio.ts';
import { adjustLiftSession } from './adjust.ts';

const flat = (bpm: number, from: number, to: number): HrSample[] =>
	Array.from({ length: to - from }, (_, i) => ({ t: from + i, bpm }));

describe('zones', () => {
	it('estimates the owner’s zones from age 36 (PLAN worked example)', () => {
		expect(estimateHrMax(36)).toBe(179);
		const z = resolveZones({ age: 36 })!;
		expect(z.estimated).toBe(true);
		expect(z.lthr).toBe(161);
		expect(z.z2).toEqual([130, 143]);
	});

	it('uses a tested LTHR over the estimate', () => {
		const z = resolveZones({ age: 36, lthr: 170 })!;
		expect(z.estimated).toBe(false);
		expect(z.lthr).toBe(170);
		expect(z.z2[0]).toBe(Math.round(170 * 0.81));
	});

	it('returns null with nothing to go on (rides fall back to RPE)', () => {
		expect(resolveZones({})).toBeNull();
	});

	it('zones are contiguous and ordered', () => {
		const z = zonesFromLthr(160, false);
		expect(z.z2[0]).toBe(z.z1[1] + 1);
		expect(z.z3[0]).toBe(z.z2[1] + 1);
		expect(z.z4[0]).toBe(z.z3[1] + 1);
		expect(z.z5[0]).toBe(z.z4[1] + 1);
	});
});

const zones = resolveZones({ age: 36 })!;
const st = initialCardioState();
const ctx = (over: Partial<Parameters<typeof prescribeRide>[0]> = {}) => ({
	kind: 'z2' as const,
	phase: 'accumulation' as const,
	weekend: false,
	state: st,
	zones,
	...over
});

describe('prescriptions', () => {
	it('weekday and weekend Zone 2 start at 30 / 40 min, in the Z2 band', () => {
		const wd = prescribeRide(ctx());
		expect(wd.minutes).toBe(30);
		expect(wd.targetLabel).toBe('HR 130–143');
		expect(wd.steps.at(-1)).toMatchObject({ type: 'steady', hrLow: 130, hrHigh: 143, label: 'Zone 2' });
		expect(prescribeRide(ctx({ weekend: true })).minutes).toBe(40);
	});

	it('deload shortens Zone 2 but never below the minimum ride', () => {
		expect(prescribeRide(ctx({ phase: 'deload' })).minutes).toBe(C.minRideMin);
	});

	it('the check ride is the first 6 min and the total is unchanged', () => {
		const rx = prescribeRide(ctx({ checkRide: true }));
		expect(rx.steps[0].seconds).toBe(C.checkRideS);
		expect(rx.steps.reduce((s, x) => s + x.seconds, 0)).toBe(30 * 60);
	});

	it('intervals start at 3×3 min with warm-up and cool-down, labels intact', () => {
		const rx = prescribeRide(ctx({ kind: 'intervals' }));
		const work = rx.steps.filter((s) => s.type === 'work');
		expect(work).toHaveLength(3);
		expect(work[0]).toMatchObject({ seconds: 180, hrLow: zones.lthr, label: 'Work 1/3' });
		expect(rx.steps[0]).toMatchObject({ type: 'warmup', label: 'Warm-up' });
		expect(rx.steps.filter((s) => s.type === 'recover')).toHaveLength(2);
		expect(rx.minutes).toBe(10 + 9 + 6 + 5);
	});

	it('intensification uses shift intervals; deload uses 2×4', () => {
		expect(qualityKind('intensification')).toBe('shift');
		expect(qualityKind('accumulation')).toBe('intervals');
		const shift = prescribeRide(ctx({ kind: 'shift', phase: 'intensification' }));
		expect(shift.steps.filter((s) => s.type === 'work')).toHaveLength(8);
		const dl = prescribeRide(ctx({ kind: 'intervals', phase: 'deload' }));
		expect(dl.steps.filter((s) => s.type === 'work').map((s) => s.seconds)).toEqual([240, 240]);
	});

	it('the zone test is warm-up + 30 min + cool-down', () => {
		const rx = prescribeRide(ctx({ kind: 'lthr_test' }));
		expect(rx.steps.map((s) => s.type)).toEqual(['warmup', 'test', 'cooldown']);
		expect(rx.minutes).toBe(50);
	});

	it('works without zones (RPE targets only)', () => {
		const rx = prescribeRide(ctx({ zones: null }));
		expect(rx.targetLabel).toMatch(/talk/);
		expect(rx.steps.every((s) => s.rpe)).toBe(true);
	});
});

describe('check-in adjustments (rides)', () => {
	const c = { phase: 'accumulation' as const, weekend: false, state: st, zones };

	it('tired shortens Zone 2 by a quarter', () => {
		const rx = adjustRide(prescribeRide(ctx()), { tired: true }, c);
		expect(rx.minutes).toBe(25);
		expect(rx.kind).toBe('z2');
	});

	it('tired turns intervals into an easy Zone 2 ride', () => {
		const rx = adjustRide(prescribeRide(ctx({ kind: 'intervals' })), { tired: true }, c);
		expect(rx.kind).toBe('z2');
		expect(rx.steps.some((s) => s.type === 'work')).toBe(false);
	});

	it('short on time caps Zone 2', () => {
		const rx = adjustRide(prescribeRide(ctx({ weekend: true })), { timeCapMin: 20 }, { ...c, weekend: true });
		expect(rx.minutes).toBe(20);
	});

	it('short on time drops interval reps to fit, then falls back to Zone 2', () => {
		const top: CardioState = { ...st, intervalLevel: 3 }; // 5×4, 3 min rest = 47 min
		const full = prescribeRide(ctx({ kind: 'intervals', state: top }));
		expect(full.minutes).toBe(47);
		const fit = adjustRide(full, { timeCapMin: 35 }, { ...c, state: top });
		expect(fit.steps.filter((s) => s.type === 'work')).toHaveLength(3);
		expect(fit.minutes).toBeLessThanOrEqual(35);
		const tiny = adjustRide(full, { timeCapMin: 20 }, { ...c, state: top });
		expect(tiny.kind).toBe('z2');
		expect(tiny.minutes).toBe(20);
	});
});

describe('ride analysis', () => {
	it('drift is ~0 for a steady ride and positive when HR creeps up', () => {
		expect(hrDrift(flat(140, 0, 2400))).toBe(0);
		const creeping: HrSample[] = Array.from({ length: 2400 }, (_, t) => ({ t, bpm: 135 + (t / 2400) * 15 }));
		expect(hrDrift(creeping)!).toBeGreaterThan(4);
		expect(hrDrift(flat(140, 0, 500))).toBeNull(); // too short to judge
	});

	it('time in zones adds up', () => {
		const t = timeInZones(flat(135, 0, 3601), zones);
		expect(t.z2).toBe(3600);
		expect(t.z1 + t.z3 + t.z4 + t.z5).toBe(0);
	});

	it('sustained max ignores one-sample strap spikes', () => {
		const s = flat(150, 0, 300);
		s[100] = { t: 100, bpm: 205 };
		expect(sustainedMax(s)).toBe(150);
		const held = [...flat(150, 0, 100), ...flat(178, 100, 110), ...flat(150, 110, 200)];
		expect(sustainedMax(held)).toBe(178);
	});

	it('1-min HR recovery', () => {
		// HR averaged ±3 s around each point: hold 170 through the end of the rep.
		const s = [...flat(170, 0, 605), ...flat(155, 605, 640), ...flat(140, 640, 700)];
		expect(hrr1(s, 600)).toBe(30);
	});

	it('interval hits read the last part of each rep', () => {
		const rx = prescribeRide(ctx({ kind: 'intervals' })); // 3×3
		const tl = stepTimeline(rx.steps);
		const samples: HrSample[] = [];
		for (const x of tl) {
			const bpm = x.step.type === 'work' ? zones.lthr + 5 : 125;
			for (let t = x.from; t < x.to; t++) samples.push({ t, bpm });
		}
		expect(intervalHits(samples, tl)).toEqual([true, true, true]);
		// Second rep never gets there.
		const w2 = tl.filter((x) => x.step.type === 'work')[1];
		for (const s of samples) if (s.t >= w2.from && s.t < w2.to) s.bpm = zones.lthr - 10;
		expect(intervalHits(samples, tl)).toEqual([true, false, true]);
	});

	it('LTHR is the average of the last 20 min of the test', () => {
		const s = [...flat(130, 0, 600), ...flat(150, 600, 1200), ...flat(165, 1200, 2400), ...flat(120, 2400, 3000)];
		expect(lthrFromTest(s, 600)).toBe(165);
	});
});

describe('progression', () => {
	const good = { kind: 'z2' as const, completion: 1, drift: 2, rpe: 3, inZone: 0.9 };

	it('two good Zone 2 rides in a loading week earn +5 min', () => {
		const a = progressRide(st, good, { phase: 'accumulation', weekKey: 'w1' });
		expect(a.state.z2ShortMin).toBe(30);
		expect(a.state.z2Streak).toBe(1);
		const b = progressRide(a.state, good, { phase: 'accumulation', weekKey: 'w1' });
		expect(b.state.z2ShortMin).toBe(35);
		expect(b.state.z2LongMin).toBe(45);
	});

	it('only one step per week', () => {
		let s = progressRide(st, good, { phase: 'onramp', weekKey: 'w1' }).state;
		s = progressRide(s, good, { phase: 'onramp', weekKey: 'w1' }).state;
		s = progressRide(s, good, { phase: 'onramp', weekKey: 'w1' }).state;
		s = progressRide(s, good, { phase: 'onramp', weekKey: 'w1' }).state;
		expect(s.z2ShortMin).toBe(35);
	});

	it('intensification and deload hold Zone 2', () => {
		let s = progressRide(st, good, { phase: 'intensification', weekKey: 'w3' }).state;
		s = progressRide(s, good, { phase: 'intensification', weekKey: 'w3' }).state;
		expect(s.z2ShortMin).toBe(30);
	});

	it('high drift or high RPE resets the streak; no data changes nothing', () => {
		const one = progressRide(st, good, { phase: 'accumulation', weekKey: 'w1' }).state;
		expect(progressRide(one, { ...good, drift: 7 }, { phase: 'accumulation', weekKey: 'w1' }).state.z2Streak).toBe(0);
		expect(progressRide(one, { ...good, rpe: 6 }, { phase: 'accumulation', weekKey: 'w1' }).state.z2Streak).toBe(0);
		const none = progressRide(one, { ...good, drift: null, rpe: null }, { phase: 'accumulation', weekKey: 'w1' });
		expect(none.state).toEqual(one);
	});

	it('caps Zone 2 duration', () => {
		const capped: CardioState = { ...st, z2ShortMin: 60, z2LongMin: 75, z2Streak: 1 };
		const r = progressRide(capped, good, { phase: 'accumulation', weekKey: 'w9' });
		expect(r.state.z2ShortMin).toBe(60);
		expect(r.state.z2LongMin).toBe(75);
	});

	it('intervals climb the ladder only when every rep hit the zone', () => {
		const hit = progressRide(st, { kind: 'intervals', completedAllReps: true, hits: [true, true, true], rpe: 8 }, { phase: 'accumulation', weekKey: 'w1' });
		expect(hit.state.intervalLevel).toBe(1);
		const miss = progressRide(st, { kind: 'intervals', completedAllReps: true, hits: [true, false, true], rpe: 8 }, { phase: 'accumulation', weekKey: 'w1' });
		expect(miss.state.intervalLevel).toBe(0);
		// No HR: falls back to RPE 7–9.
		const rpeOnly = progressRide(st, { kind: 'intervals', completedAllReps: true, hits: null, rpe: 8 }, { phase: 'accumulation', weekKey: 'w1' });
		expect(rpeOnly.state.intervalLevel).toBe(1);
		const dl = progressRide(st, { kind: 'intervals', completedAllReps: true, hits: [true, true], rpe: 8 }, { phase: 'deload', weekKey: 'w4' });
		expect(dl.state.intervalLevel).toBe(0);
	});

	it('the zone test returns the new LTHR', () => {
		expect(progressRide(st, { kind: 'lthr_test', lthr: 166 }, { phase: 'intensification', weekKey: 'w3' }).newLthr).toBe(166);
	});

	it('test is due after ~3 weeks of rides, then every 8 weeks', () => {
		expect(lthrTestDue({}, 5, '2026-12-01')).toBe(false);
		expect(lthrTestDue({}, 6, '2026-12-01')).toBe(true);
		expect(lthrTestDue({ lthr: 165, lthrTestedAt: '2026-11-01' }, 20, '2026-12-01')).toBe(false);
		expect(lthrTestDue({ lthr: 165, lthrTestedAt: '2026-10-01' }, 20, '2026-12-01')).toBe(true);
	});
});

describe('lift check-in adjustments', () => {
	const session = [
		{ type: 'ramp' as const, topWeight: 200, sets: 5, increment: 5 },
		{ type: 'ramp' as const, topWeight: 150, sets: 5, increment: 5 },
		{ type: 'straight' as const, topWeight: 40, sets: 3, increment: 5 },
		{ type: 'straight' as const, topWeight: 30, sets: 3, increment: 5 },
		{ type: 'straight' as const, topWeight: 20, sets: 3, increment: 5 }
	];

	it('tired holds the top set at last week’s level and trims accessories', () => {
		const r = adjustLiftSession(session, 'accumulation', { tired: true });
		expect(r.exercises[0].topWeight).toBe(185); // 200 × 0.90/0.97 → 185
		expect(r.exercises[2].sets).toBe(2);
		expect(session[0].topWeight).toBe(200); // input untouched
		expect(r.notes[0]).toMatch(/no weight increase/);
	});

	it('tired in On-Ramp keeps weights (nothing to hold back to)', () => {
		const r = adjustLiftSession(session, 'onramp', { tired: true });
		expect(r.exercises[0].topWeight).toBe(200);
	});

	it('short on time keeps compounds first', () => {
		const r = adjustLiftSession(session, 'accumulation', { timeCapMin: 30 });
		expect(r.exercises).toHaveLength(3);
		expect(r.exercises[0].type).toBe('ramp');
	});
});
