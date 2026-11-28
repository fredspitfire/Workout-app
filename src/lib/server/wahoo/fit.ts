/**
 * Read heart rate out of a FIT activity file (what Wahoo exports per workout),
 * using Garmin's official FIT SDK.
 */
import { Decoder, Stream } from '@garmin/fitsdk';
import type { HrSample } from '../../engine/cardio.ts';

export interface FitHr {
	/** Timestamp of the first record (ride start). */
	start: Date | null;
	/** Seconds since `start`, one sample per record that has a heart rate. */
	samples: HrSample[];
	/** Last record time − first record time, seconds. */
	durationS: number;
}

export function parseFitHr(bytes: Uint8Array): FitHr {
	const stream = Stream.fromByteArray(Array.from(bytes));
	const decoder = new Decoder(stream);
	if (!decoder.isFIT()) throw new Error('not a FIT file');
	const { messages, errors } = decoder.read({ convertDateTimesToDates: true });
	if (errors.length) console.warn('[fit] decode warnings:', errors.map((e) => String(e)).slice(0, 3));
	const records = ((messages as Record<string, unknown[]>).recordMesgs ?? []) as { timestamp?: Date; heartRate?: number }[];
	const timed = records.filter((r) => r.timestamp instanceof Date);
	if (timed.length === 0) return { start: null, samples: [], durationS: 0 };
	const t0 = timed[0].timestamp!.getTime();
	const samples = timed
		.filter((r) => typeof r.heartRate === 'number' && r.heartRate > 0 && r.heartRate < 250)
		.map((r) => ({ t: Math.round((r.timestamp!.getTime() - t0) / 1000), bpm: r.heartRate! }));
	return {
		start: new Date(t0),
		samples,
		durationS: Math.round((timed[timed.length - 1].timestamp!.getTime() - t0) / 1000)
	};
}
