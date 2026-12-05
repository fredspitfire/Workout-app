import { db } from '#lib/server/db/index.ts';
import { localIso } from '#lib/engine/dates.ts';
import { latestWeight } from '#lib/server/body/stats.ts';
import { loadSetRows, activityDays, muscleWeek, prDays, liftList, recoveryNow } from '#lib/server/progress/data.ts';
import { summarizeLifts, monthGrid, periodRange, weekStreak } from '#lib/progress.ts';
import type { PageServerLoad } from './$types';

/**
 * Progress hub: training calendar and streak, sets per muscle this week,
 * recent records, every lift (links to its chart), reviews, body.
 * `?m=YYYY-MM` pages the calendar.
 */
export const load: PageServerLoad = async ({ url }) => {
	const today = localIso();
	const thisMonth = today.slice(0, 7);
	const asked = url.searchParams.get('m') ?? '';
	const month = /^\d{4}-\d{2}$/.test(asked) && periodRange(asked) && asked <= thisMonth ? asked : thisMonth;
	const range = periodRange(month)!;

	const rows = await loadSetRows(db);
	const lifts = summarizeLifts(rows);
	const act = await activityDays(db, rows);

	const calendar = monthGrid(month).map((week) =>
		week.map((date) => (date ? { date, lift: act.lift.has(date), ride: act.ride.has(date), game: act.game.has(date) } : null))
	);
	const trained = new Set([...act.lift, ...act.ride]);
	const inMonth = [...trained].filter((d) => d >= range.from && d <= range.to).length;
	const inYear = [...trained].filter((d) => d.startsWith(today.slice(0, 4)) && d <= today).length;

	const [year, mon] = thisMonth.split('-').map(Number);
	const lastMonth = mon === 1 ? `${year - 1}-12` : `${year}-${String(mon - 1).padStart(2, '0')}`;

	return {
		today,
		month,
		prevMonth: range.prev,
		nextMonth: range.next <= thisMonth ? range.next : null,
		calendar,
		inMonth,
		inYear,
		streak: weekStreak(trained, today),
		week: await muscleWeek(db, rows, today),
		recovery: await recoveryNow(db),
		prs: prDays(lifts).slice(0, 6),
		lifts: liftList(lifts),
		reviews: { thisMonth, lastMonth, thisYear: today.slice(0, 4), lastYear: String(year - 1) },
		body: await latestWeight(db)
	};
};
