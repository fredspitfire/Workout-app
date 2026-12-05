/** Wahoo redirects here with ?code=…&state=…; exchange the code and go back to setup. */
import { redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import { exchangeCode } from '#lib/server/wahoo/client.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const [row] = await db.select().from(schema.meta).where(eq(schema.meta.key, 'wahoo_oauth_state'));
	await db.delete(schema.meta).where(eq(schema.meta.key, 'wahoo_oauth_state'));

	let ok = false;
	try {
		const saved = row ? (JSON.parse(row.value) as { state: string; at: number }) : null;
		const fresh = saved && Date.now() - saved.at < 15 * 60_000;
		if (code && saved && fresh && saved.state === state) {
			await exchangeCode(code);
			ok = true;
		}
	} catch (e) {
		console.error('[wahoo] callback failed', e);
	}
	throw redirect(303, `/setup?wahoo=${ok ? 'connected' : 'failed'}`);
};
