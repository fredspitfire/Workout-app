/** Start the Wahoo OAuth flow: remember a one-time state value, then redirect to Wahoo. */
import { redirect, error } from '@sveltejs/kit';
import { db, schema } from '$lib/server/db';
import { authorizeUrl, wahooConfigured } from '$lib/server/wahoo/client';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	if (!wahooConfigured()) throw error(400, 'Add the Wahoo client id and secret in the add-on options first.');
	const state = crypto.randomUUID();
	const value = JSON.stringify({ state, at: Date.now() });
	await db
		.insert(schema.meta)
		.values({ key: 'wahoo_oauth_state', value })
		.onConflictDoUpdate({ target: schema.meta.key, set: { value } });
	throw redirect(302, authorizeUrl(state));
};
