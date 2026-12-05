/** Download the Android app (see $lib/server/androidApp). */
import { error } from '@sveltejs/kit';
import { readFile, stat } from 'node:fs/promises';
import { androidApkPath } from '#lib/server/androidApp.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	const p = androidApkPath();
	if (!p) throw error(404, 'No Android app has been uploaded yet.');
	const [body, info] = await Promise.all([readFile(p), stat(p)]);
	return new Response(body, {
		headers: {
			'content-type': 'application/vnd.android.package-archive',
			'content-disposition': 'attachment; filename="coach.apk"',
			'content-length': String(info.size),
			'cache-control': 'no-store'
		}
	});
};
