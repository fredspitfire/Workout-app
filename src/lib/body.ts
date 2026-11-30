/**
 * Body-stat metrics (shared by the server and the Body page). Units are fixed
 * per metric: the app is imperial (lb, inches), like the JEFIT data it came from.
 */
export const BODY_METRICS = [
	{ id: 'weight', label: 'Body weight', unit: 'lb', min: 50, max: 600, step: 0.1 },
	{ id: 'body_fat', label: 'Body fat', unit: '%', min: 2, max: 70, step: 0.1 },
	{ id: 'waist', label: 'Waist', unit: 'in', min: 10, max: 80, step: 0.25 },
	{ id: 'chest', label: 'Chest', unit: 'in', min: 10, max: 80, step: 0.25 },
	{ id: 'shoulders', label: 'Shoulders', unit: 'in', min: 10, max: 90, step: 0.25 },
	{ id: 'arms', label: 'Arms', unit: 'in', min: 5, max: 40, step: 0.125 },
	{ id: 'forearms', label: 'Forearms', unit: 'in', min: 5, max: 30, step: 0.125 },
	{ id: 'thighs', label: 'Thighs', unit: 'in', min: 5, max: 50, step: 0.25 },
	{ id: 'calves', label: 'Calves', unit: 'in', min: 5, max: 30, step: 0.25 },
	{ id: 'neck', label: 'Neck', unit: 'in', min: 5, max: 30, step: 0.25 },
	{ id: 'hips', label: 'Hips', unit: 'in', min: 10, max: 80, step: 0.25 }
] as const;

export type BodyMetric = (typeof BODY_METRICS)[number]['id'];
export type BodyMetricDef = (typeof BODY_METRICS)[number];
export const METRIC = Object.fromEntries(BODY_METRICS.map((m) => [m.id, m])) as Record<BodyMetric, BodyMetricDef>;

/** 195.2, 16.5, 12.13: trimmed, 2 decimals at most for tape, 1 for the rest. */
export function fmtBody(metric: BodyMetric, v: number): string {
	const d = METRIC[metric].unit === 'in' ? 2 : 1;
	return String(Number(v.toFixed(d)));
}
