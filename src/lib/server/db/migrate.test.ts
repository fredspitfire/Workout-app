import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createClient, type Client } from '@libsql/client';
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import * as schema from './schema.ts';
import { migrate, pendingChanges, TABLES } from './migrate.ts';

let client: Client;

beforeEach(() => {
	client = createClient({ url: ':memory:' });
});
afterEach(() => client.close());

const drizzleTables = (Object.values(schema) as unknown[]).filter(
	(v): v is SQLiteTable => typeof v === 'object' && v !== null && Symbol.for('drizzle:IsDrizzleTable') in v
);

async function columnsOf(table: string): Promise<Set<string>> {
	const r = await client.execute(`PRAGMA table_info(\`${table}\`)`);
	return new Set(r.rows.map((row) => String(row.name)));
}

describe('startup migrations', () => {
	it('builds the full schema on an empty database', async () => {
		const applied = await migrate(client);
		expect(applied.filter((a) => a.startsWith('create table')).length).toBe(TABLES.length);
		expect(await pendingChanges(client)).toEqual([]);
	});

	it('is idempotent', async () => {
		await migrate(client);
		expect(await migrate(client)).toEqual([]);
	});

	it('has every table and column the Drizzle schema declares (no drift)', async () => {
		await migrate(client);
		expect(drizzleTables.length).toBeGreaterThan(0);
		for (const t of drizzleTables) {
			const cfg = getTableConfig(t);
			const cols = await columnsOf(cfg.name);
			expect(cols.size, `table ${cfg.name} missing`).toBeGreaterThan(0);
			for (const c of cfg.columns) expect(cols.has(c.name), `${cfg.name}.${c.name}`).toBe(true);
		}
	});

	it('upgrades a baseline database without losing rows', async () => {
		// Simulate the live DB: baseline tables only, with data.
		for (const t of TABLES) await client.execute(t.ddl);
		await client.execute(`INSERT INTO profile (id, updated_at) VALUES (1, 1)`);
		await migrate(client);
		const r = await client.execute('SELECT count(*) AS n FROM profile');
		expect(Number(r.rows[0].n)).toBe(1);
		expect(await pendingChanges(client)).toEqual([]);
	});
});
