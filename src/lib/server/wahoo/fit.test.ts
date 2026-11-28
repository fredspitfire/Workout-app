import { describe, it, expect } from 'vitest';
import { Encoder, Profile } from '@garmin/fitsdk';
import { parseFitHr } from './fit.ts';

/** Build a small FIT activity: 10 min at 1 Hz, HR rising 120 → 149. */
function makeFit(): Uint8Array {
	const enc = new Encoder();
	const start = new Date('2026-12-02T01:00:00Z');
	enc.onMesg(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'development', product: 0, timeCreated: start, serialNumber: 1234 } as never);
	for (let i = 0; i <= 600; i++) {
		enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(start.getTime() + i * 1000), heartRate: 120 + Math.floor(i / 20) } as never);
	}
	return enc.close();
}

describe('parseFitHr', () => {
	it('reads the heart-rate stream from a FIT activity', () => {
		const r = parseFitHr(makeFit());
		expect(r.start?.toISOString()).toBe('2026-12-02T01:00:00.000Z');
		expect(r.durationS).toBe(600);
		expect(r.samples).toHaveLength(601);
		expect(r.samples[0]).toEqual({ t: 0, bpm: 120 });
		expect(r.samples.at(-1)).toEqual({ t: 600, bpm: 150 });
	});

	it('rejects a file that isn’t FIT', () => {
		expect(() => parseFitHr(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]))).toThrow();
	});
});
