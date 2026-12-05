import type { HandleServerError, ServerInit } from '@sveltejs/kit/hooks';

/**
 * Server bootstrap.
 *
 * `init` runs once before the first request: it brings the database schema up to
 * date (taking a backup first whenever there's something to change), then starts
 * the background jobs (nightly backups, and the planner jobs added in Phase 9).
 */
import { building } from '$app/env';
import { DATABASE_URL, BACKUP_DIR, BACKUP_RETENTION, BACKUP_HOUR } from '$app/env/private';
import { createClient } from '@libsql/client';
import { startBackupScheduler, runBackup, databaseFilePath } from '#lib/server/backup.ts';
import { migrate, pendingChanges } from '#lib/server/db/migrate.ts';
import { APP_VERSION } from '#lib/version.ts';
import { startJobs } from '#lib/server/jobs.ts';

const databaseUrl = () => DATABASE_URL ?? 'file:./data/coach.db';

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
					const b = await runBackup({ databaseUrl: url, backupDir: BACKUP_DIR || undefined });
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
		backupDir: BACKUP_DIR || undefined,
		retention: BACKUP_RETENTION ? Number(BACKUP_RETENTION) : undefined,
		hour: BACKUP_HOUR ? Number(BACKUP_HOUR) : undefined
	});
	startJobs();
};

/**
 * Central error monitoring. SvelteKit calls this for every server error (not
 * redirects). Unexpected ones (5xx, or anything thrown by our code) are logged
 * with a short reference id + request context, and hand the client a safe message
 * plus that id — so a stack trace never leaks, but the user can quote the code.
 */
export const handleError: HandleServerError = (input) => {
	const { event } = input;
	const id = Math.random().toString(36).slice(2, 8);
	const where = `${event.request.method} ${event.url.pathname}`;
	// SvelteKit 3 sends every error here, including the app's own error(4xx) and
	// 404s: those are expected, so a warning line and their message as is.
	if (input.kind !== 'unknown' && input.error.status < 500) {
		console.warn(`[${input.error.status}] ${where} ${input.error.message}`);
		return { id };
	}
	console.error(`[error ${id}] ${where}`, input.error);
	return { message: 'Something went wrong on our end.', id };
};
