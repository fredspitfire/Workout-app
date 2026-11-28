/**
 * Server bootstrap.
 *
 * `init` runs once before the first request: it brings the database schema up to
 * date (taking a backup first whenever there's something to change), then starts
 * the background jobs (nightly backups, and the planner jobs added in Phase 9).
 */
import { building } from '$app/environment';
import { env } from '$env/dynamic/private';
import { createClient } from '@libsql/client';
import { startBackupScheduler, runBackup, databaseFilePath } from '$lib/server/backup';
import { migrate, pendingChanges } from '$lib/server/db/migrate';
import { APP_VERSION } from '$lib/version';
import { startJobs } from '$lib/server/jobs';
import type { HandleServerError, ServerInit } from '@sveltejs/kit';

const databaseUrl = () => env.DATABASE_URL ?? 'file:./data/coach.db';

export const init: ServerInit = async () => {
	if (building) return;
	console.log(`[coach] v${APP_VERSION} starting`);

	const url = databaseUrl();
	const client = createClient({ url });
	try {
		const pending = await pendingChanges(client);
		if (pending.length > 0) {
			// Protect the training history before touching the schema.
			if (databaseFilePath(url)) {
				try {
					const b = await runBackup({ databaseUrl: url, backupDir: env.BACKUP_DIR || undefined });
					console.log(`[migrate] pre-migration backup: ${b.file}`);
				} catch (e) {
					console.error('[migrate] pre-migration backup failed (continuing):', e);
				}
			}
			const applied = await migrate(client);
			console.log(`[migrate] applied: ${applied.join(', ')}`);
		}
	} finally {
		client.close();
	}

	startBackupScheduler({
		databaseUrl: url,
		backupDir: env.BACKUP_DIR || undefined,
		retention: env.BACKUP_RETENTION ? Number(env.BACKUP_RETENTION) : undefined,
		hour: env.BACKUP_HOUR ? Number(env.BACKUP_HOUR) : undefined
	});
	startJobs();
};

/**
 * Central error monitoring. SvelteKit calls this for any unexpected server error
 * (thrown in a load/action, not an explicit `error()`/`fail()`/`redirect()`). We log
 * it with a short reference id + request context, and hand the client a safe message
 * plus that id — so a stack trace never leaks, but the user can quote the code.
 */
export const handleError: HandleServerError = ({ error, event, status, message }) => {
	const id = Math.random().toString(36).slice(2, 8);
	if (status === 404) {
		console.warn(`[404] ${event.request.method} ${event.url.pathname}`);
		return { message, id };
	}
	console.error(
		`[error ${id}] ${event.request.method} ${event.url.pathname} (${status}) ${message}`,
		error
	);
	return {
		message: status >= 500 ? 'Something went wrong on our end.' : message,
		id
	};
};
