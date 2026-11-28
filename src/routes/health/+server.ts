/**
 * Liveness + version probe. `GET /health` →
 * { status, version, db, tz, localTime, haApi }.
 * Used to confirm which build is running after an add-on rebuild, that the
 * container's clock is in the right timezone (notifications fire at local times),
 * and that the HA API token is present (presence only, never its value).
 */
import { json } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { APP_VERSION } from '$lib/version';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	let dbOk = false;
	try {
		await db.run(sql`select 1`);
		dbOk = true;
	} catch (e) {
		console.error('[health] db check failed', e);
	}
	const now = new Date();
	return json(
		{
			status: dbOk ? 'ok' : 'degraded',
			version: APP_VERSION,
			db: dbOk,
			tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
			localTime: now.toLocaleString('sv-SE'), // yyyy-mm-dd hh:mm:ss in server-local time
			haApi: Boolean(process.env.SUPERVISOR_TOKEN || process.env.HASSIO_TOKEN || process.env.HA_TOKEN)
		},
		{ status: dbOk ? 200 : 503 }
	);
};
