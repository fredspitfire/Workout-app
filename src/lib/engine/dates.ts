/**
 * Calendar-date helpers on ISO `yyyy-mm-dd` strings. All arithmetic is done in
 * UTC so daylight-saving changes can never shift a date by one.
 */

export function addDays(iso: string, n: number): string {
	const d = new Date(iso + 'T00:00:00Z');
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
	return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(iso: string): number {
	return new Date(iso + 'T00:00:00Z').getUTCDay();
}

export function isWeekend(iso: string): boolean {
	const w = weekdayOf(iso);
	return w === 0 || w === 6;
}

/** Local calendar date of a JS Date (server-local timezone). */
export function localIso(d: Date = new Date()): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The 7 consecutive dates starting at `start`. */
export function weekDates(start: string): string[] {
	return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
