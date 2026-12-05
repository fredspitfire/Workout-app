import { db } from '#lib/server/db/index.ts';
import { localIso } from '#lib/engine/dates.ts';
import { loadSetRows, review } from '#lib/server/progress/data.ts';
import { summarizeLifts, periodRange } from '#lib/progress.ts';
import type { PageServerLoad } from './$types';

/** Month or year in review. `?p=YYYY-MM` or `?p=YYYY`; defaults to this month. */
export const load: PageServerLoad = async ({ url }) => {
	const today = localIso();
	const asked = url.searchParams.get('p') ?? '';
	const ok = periodRange(asked) && asked.slice(0, 4) >= '2000' && asked <= (asked.length === 4 ? today.slice(0, 4) : today.slice(0, 7));
	const p = ok ? asked : today.slice(0, 7);
	const rows = await loadSetRows(db);
	return { today, ...(await review(db, rows, summarizeLifts(rows), p, today)) };
};
