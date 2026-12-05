import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { localIso } from '#lib/engine/dates.ts';
import { loadSetRows, liftForId } from '#lib/server/progress/data.ts';
import { summarizeLifts } from '#lib/progress.ts';
import type { PageServerLoad } from './$types';

/** One lift's progress: records, the chart series, and every session (newest first). */
export const load: PageServerLoad = async ({ params }) => {
	const id = Number(params.id);
	if (!Number.isInteger(id) || id <= 0) throw error(404, 'No such lift');
	const lift = liftForId(summarizeLifts(await loadSetRows(db)), id);
	if (!lift) throw error(404, 'No logged sets for this lift yet');
	return {
		today: localIso(),
		name: lift.name,
		muscle: lift.muscle,
		timed: lift.timed,
		records: lift.records,
		sessions: lift.sessions.map((s) => ({ date: s.date, sets: s.sets, top: s.top, e1rm: s.e1rm, e1rmSet: s.e1rmSet, volume: s.volume, bwReps: s.bwReps, prs: s.prs }))
	};
};
