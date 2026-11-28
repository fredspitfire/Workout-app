/**
 * Throwaway migrated SQLite database for tests.
 *
 * A file, not `:memory:` — libsql opens a fresh connection for transactions, and
 * with an in-memory database that connection is a new, EMPTY database. Files live
 * under the gitignored data/ folder (the system temp dir isn't writable in every
 * sandbox).
 */
import { createClient, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import * as schema from '../lib/server/db/schema.ts';
import { migrate } from '../lib/server/db/migrate.ts';

export interface TestDb {
	client: Client;
	db: LibSQLDatabase<typeof schema>;
	close: () => void;
}

export async function testDb(): Promise<TestDb> {
	// Relative path on purpose: some sandboxes reject libsql's absolute long-path form.
	const dir = 'data/test-tmp';
	mkdirSync(dir, { recursive: true });
	sweep(dir);
	const file = `${dir}/t-${process.pid}-${Math.random().toString(36).slice(2)}.db`;
	const client = createClient({ url: `file:${file}` });
	await migrate(client);
	const db = drizzle(client, { schema });
	return {
		client,
		db,
		close: () => {
			client.close();
			// Best effort: on Windows the file can stay locked for a moment after close.
			for (const f of [file, `${file}-journal`, `${file}-wal`, `${file}-shm`]) tryRm(f);
		}
	};
}

function tryRm(f: string) {
	try {
		rmSync(f, { force: true });
	} catch {
		/* swept on a later run */
	}
}

/** Remove leftovers from earlier runs (older than a minute). */
function sweep(dir: string) {
	try {
		for (const name of readdirSync(dir)) {
			const f = `${dir}/${name}`;
			if (Date.now() - statSync(f).mtimeMs > 60_000) tryRm(f);
		}
	} catch {
		/* ignore */
	}
}
