import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { localIso } from '#lib/engine/dates.ts';
import { bodySummary, logBodyStats, deleteBodyDay, parseBodyForm } from '#lib/server/body/stats.ts';
import type { Actions, PageServerLoad } from './$types';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const load: PageServerLoad = async () => {
	return { today: localIso(), ...(await bodySummary(db)) };
};

export const actions: Actions = {
	log: async ({ request }) => {
		const form = await request.formData();
		const date = String(form.get('date') ?? '') || localIso();
		if (!ISO.test(date) || date > localIso()) return fail(400, { error: 'Pick today or an earlier date.' });
		const parsed = parseBodyForm(form);
		if ('error' in parsed) return fail(400, { error: parsed.error });
		const n = await logBodyStats(db, date, parsed.values);
		return { savedMsg: n === 1 ? 'Logged.' : `Logged ${n} numbers.` };
	},
	remove: async ({ request }) => {
		const date = String((await request.formData()).get('date') ?? '');
		if (!ISO.test(date)) return fail(400, { error: 'Unknown day.' });
		await deleteBodyDay(db, date);
		return { savedMsg: 'Entry removed.' };
	}
};
