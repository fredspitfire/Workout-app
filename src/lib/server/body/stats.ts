/**
 * Body stats (owner-requested 2026-11-29): log weight, body fat and tape
 * measurements by day, and summarise them for the Body page.
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { and, asc, eq, inArray } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { BODY_METRICS, METRIC, type BodyMetric } from '../../body.ts';
import { addDays } from '../../engine/dates.ts';

type DB = LibSQLDatabase<typeof schema>;
export type BodyValues = Partial<Record<BodyMetric, number>>;

/** Check form input: numbers in range, blanks skipped. Returns the values or an error message. */
export function parseBodyForm(form: FormData): { values: BodyValues } | { error: string } {
	const values: BodyValues = {};
	for (const m of BODY_METRICS) {
		const raw = String(form.get(m.id) ?? '')
			.trim()
			.replace(',', '.');
		if (!raw) continue;
		const v = Number(raw);
		if (!Number.isFinite(v) || v < m.min || v > m.max) return { error: `${m.label} should be between ${m.min} and ${m.max} ${m.unit}.` };
		values[m.id] = v;
	}
	if (Object.keys(values).length === 0) return { error: 'Enter at least one number.' };
	return { values };
}

/** Save the day's values; a metric logged again the same day replaces the earlier one. */
export async function logBodyStats(
	db: DB,
	date: string,
	values: BodyValues,
	source: 'manual' | 'jefit_import' = 'manual'
): Promise<number> {
	const metrics = Object.keys(values) as BodyMetric[];
	if (metrics.length === 0) return 0;
	await db.delete(schema.bodyStats).where(and(eq(schema.bodyStats.date, date), inArray(schema.bodyStats.metric, metrics)));
	await db.insert(schema.bodyStats).values(metrics.map((metric) => ({ date, metric, value: values[metric]!, source })));
	return metrics.length;
}

export async function deleteBodyDay(db: DB, date: string): Promise<void> {
	await db.delete(schema.bodyStats).where(eq(schema.bodyStats.date, date));
}

export interface MetricSummary {
	metric: BodyMetric;
	latest: { date: string; value: number };
	first: { date: string; value: number };
	/** change vs the last value logged 30+ days before the latest one, and that value's date */
	change30: { change: number; from: string } | null;
	/** change vs the first value ever */
	changeAll: number | null;
	count: number;
}

export interface BodySummary {
	metrics: MetricSummary[];
	/** weight points, oldest first, for the chart */
	weight: { date: string; value: number }[];
	/** logged days, newest first */
	days: { date: string; values: BodyValues; source: string }[];
}

export async function bodySummary(db: DB): Promise<BodySummary> {
	const rows = await db.select().from(schema.bodyStats).orderBy(asc(schema.bodyStats.date), asc(schema.bodyStats.id));
	const by = new Map<BodyMetric, { date: string; value: number }[]>();
	const days = new Map<string, { date: string; values: BodyValues; source: string }>();
	for (const r of rows) {
		if (!(r.metric in METRIC)) continue;
		const m = r.metric as BodyMetric;
		if (!by.has(m)) by.set(m, []);
		by.get(m)!.push({ date: r.date, value: r.value });
		if (!days.has(r.date)) days.set(r.date, { date: r.date, values: {}, source: r.source });
		days.get(r.date)!.values[m] = r.value;
	}
	const round = (v: number) => Math.round(v * 100) / 100;
	const metrics: MetricSummary[] = [];
	for (const def of BODY_METRICS) {
		const pts = by.get(def.id);
		if (!pts?.length) continue;
		const latest = pts[pts.length - 1];
		const cutoff = addDays(latest.date, -30);
		const before = [...pts].reverse().find((p) => p.date <= cutoff);
		metrics.push({
			metric: def.id,
			latest,
			first: pts[0],
			change30: before ? { change: round(latest.value - before.value), from: before.date } : null,
			changeAll: pts.length > 1 ? round(latest.value - pts[0].value) : null,
			count: pts.length
		});
	}
	return { metrics, weight: by.get('weight') ?? [], days: [...days.values()].reverse() };
}

/** Latest body weight, for the History card. */
export async function latestWeight(db: DB): Promise<{ date: string; value: number } | null> {
	const rows = await db
		.select({ date: schema.bodyStats.date, value: schema.bodyStats.value })
		.from(schema.bodyStats)
		.where(eq(schema.bodyStats.metric, 'weight'));
	if (!rows.length) return null;
	return rows.reduce((a, b) => (b.date > a.date ? b : a));
}
