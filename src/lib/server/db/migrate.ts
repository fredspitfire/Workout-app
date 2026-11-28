/**
 * Startup schema migrations.
 *
 * The production database is a plain SQLite file that was created by
 * `drizzle-kit push` and copied onto the HA box. drizzle-kit isn't in the
 * production image, so schema changes are applied here, at server start:
 *
 *  - TABLES: `CREATE TABLE IF NOT EXISTS` for every table. A fresh database gets
 *    the whole schema; an existing one keeps its data.
 *  - COLUMNS: columns added to an existing table after the baseline, applied with
 *    `ALTER TABLE ADD COLUMN` only when PRAGMA table_info says they're missing.
 *
 * Every step is idempotent, so running this on every boot is safe. A test checks
 * that the migrated database has every column the Drizzle schema declares, so
 * schema.ts and this file can't drift apart.
 *
 * Env-free (like backup.ts) so tests and CLIs can call it directly.
 */
import type { Client } from '@libsql/client';

/** Full DDL per table, in dependency order. Append new tables at the end. */
export const TABLES: { name: string; ddl: string }[] = [
	{
		name: 'profile',
		ddl: `CREATE TABLE IF NOT EXISTS \`profile\` (
	\`id\` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	\`units\` text DEFAULT 'lb' NOT NULL,
	\`experience\` text DEFAULT 'intermediate' NOT NULL,
	\`current_goal\` text DEFAULT 'strength' NOT NULL,
	\`sessions_per_week\` integer DEFAULT 3 NOT NULL,
	\`time_budget_min\` integer DEFAULT 60 NOT NULL,
	\`updated_at\` integer NOT NULL,
	\`split_type\` text DEFAULT 'auto' NOT NULL
)`
	},
	{
		name: 'equipment',
		ddl: `CREATE TABLE IF NOT EXISTS \`equipment\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`name\` text NOT NULL,
	\`type\` text NOT NULL,
	\`smallest_increment\` real DEFAULT 5 NOT NULL,
	\`available\` integer DEFAULT true NOT NULL
)`
	},
	{
		name: 'exercises',
		ddl: `CREATE TABLE IF NOT EXISTS \`exercises\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`name\` text NOT NULL,
	\`primary_muscle\` text NOT NULL,
	\`equipment_type\` text NOT NULL,
	\`is_compound\` integer DEFAULT false NOT NULL,
	\`default_increment\` real DEFAULT 5 NOT NULL,
	\`substitution_group\` text,
	\`source\` text DEFAULT 'builtin' NOT NULL,
	\`jefit_id\` text
)`
	},
	{
		name: 'recurring_commitments',
		ddl: `CREATE TABLE IF NOT EXISTS \`recurring_commitments\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`label\` text NOT NULL,
	\`weekday\` integer NOT NULL,
	\`start_minute\` integer,
	\`end_minute\` integer
)`
	},
	{
		name: 'dated_events',
		ddl: `CREATE TABLE IF NOT EXISTS \`dated_events\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`label\` text NOT NULL,
	\`date\` text NOT NULL,
	\`type\` text DEFAULT 'game' NOT NULL,
	\`notes\` text
)`
	},
	{
		name: 'blocks',
		ddl: `CREATE TABLE IF NOT EXISTS \`blocks\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`goal\` text NOT NULL,
	\`loading_weeks\` integer DEFAULT 3 NOT NULL,
	\`start_date\` text NOT NULL,
	\`status\` text DEFAULT 'active' NOT NULL,
	\`current_phase\` text DEFAULT 'onramp' NOT NULL,
	\`current_week_index\` integer DEFAULT 0 NOT NULL,
	\`created_at\` integer NOT NULL
)`
	},
	{
		name: 'block_phases',
		ddl: `CREATE TABLE IF NOT EXISTS \`block_phases\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`block_id\` integer NOT NULL,
	\`phase\` text NOT NULL,
	\`order_index\` integer NOT NULL,
	\`planned_weeks\` integer DEFAULT 1 NOT NULL,
	\`actual_weeks\` integer DEFAULT 0 NOT NULL,
	\`target_sessions\` integer DEFAULT 0 NOT NULL,
	\`banked_sessions\` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (\`block_id\`) REFERENCES \`blocks\`(\`id\`) ON UPDATE no action ON DELETE cascade
)`
	},
	{
		name: 'planned_sessions',
		ddl: `CREATE TABLE IF NOT EXISTS \`planned_sessions\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`block_id\` integer NOT NULL,
	\`date\` text NOT NULL,
	\`phase\` text NOT NULL,
	\`order_index\` integer DEFAULT 0 NOT NULL,
	\`status\` text DEFAULT 'planned' NOT NULL,
	FOREIGN KEY (\`block_id\`) REFERENCES \`blocks\`(\`id\`) ON UPDATE no action ON DELETE cascade
)`
	},
	{
		name: 'planned_exercises',
		ddl: `CREATE TABLE IF NOT EXISTS \`planned_exercises\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`session_id\` integer NOT NULL,
	\`exercise_id\` integer NOT NULL,
	\`order_index\` integer DEFAULT 0 NOT NULL,
	\`prescription_type\` text DEFAULT 'ramp' NOT NULL,
	\`top_weight\` real NOT NULL,
	\`rep_min\` integer NOT NULL,
	\`rep_max\` integer NOT NULL,
	\`sets\` integer DEFAULT 3 NOT NULL,
	\`per_set_increment\` real,
	\`rest_seconds\` integer DEFAULT 90 NOT NULL,
	FOREIGN KEY (\`session_id\`) REFERENCES \`planned_sessions\`(\`id\`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (\`exercise_id\`) REFERENCES \`exercises\`(\`id\`) ON UPDATE no action ON DELETE no action
)`
	},
	{
		name: 'logged_sets',
		ddl: `CREATE TABLE IF NOT EXISTS \`logged_sets\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`session_id\` integer,
	\`exercise_id\` integer NOT NULL,
	\`date\` text NOT NULL,
	\`set_index\` integer NOT NULL,
	\`weight\` real NOT NULL,
	\`reps\` integer NOT NULL,
	\`intra_adjusted\` integer DEFAULT false NOT NULL,
	\`swapped_from_exercise_id\` integer,
	\`effort_tag\` text,
	\`source\` text DEFAULT 'app' NOT NULL,
	\`logged_at\` integer NOT NULL,
	FOREIGN KEY (\`session_id\`) REFERENCES \`planned_sessions\`(\`id\`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (\`exercise_id\`) REFERENCES \`exercises\`(\`id\`) ON UPDATE no action ON DELETE no action
)`
	},
	{
		name: 'exercise_state',
		ddl: `CREATE TABLE IF NOT EXISTS \`exercise_state\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`exercise_id\` integer NOT NULL,
	\`block_id\` integer,
	\`current_top\` real NOT NULL,
	\`consecutive_misses\` integer DEFAULT 0 NOT NULL,
	\`last_rep_target\` integer,
	\`updated_at\` integer NOT NULL,
	FOREIGN KEY (\`exercise_id\`) REFERENCES \`exercises\`(\`id\`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (\`block_id\`) REFERENCES \`blocks\`(\`id\`) ON UPDATE no action ON DELETE cascade
)`
	}
];

/**
 * Columns added to existing tables after the baseline. `ddl` is the column
 * definition as it goes after `ADD COLUMN`. SQLite can't ADD a NOT NULL column
 * without a default, so every entry here must be nullable or have a DEFAULT.
 */
export const COLUMNS: { table: string; column: string; ddl: string }[] = [];

async function tableColumns(client: Client, table: string): Promise<Set<string>> {
	const r = await client.execute(`PRAGMA table_info(\`${table}\`)`);
	return new Set(r.rows.map((row) => String(row.name)));
}

async function tableExists(client: Client, table: string): Promise<boolean> {
	const r = await client.execute({ sql: `SELECT 1 FROM sqlite_master WHERE type='table' AND name=?`, args: [table] });
	return r.rows.length > 0;
}

/** Describe the changes `migrate` would make, without making them. */
export async function pendingChanges(client: Client): Promise<string[]> {
	const out: string[] = [];
	const created = new Set<string>();
	for (const t of TABLES) {
		if (!(await tableExists(client, t.name))) {
			out.push(`create table ${t.name}`);
			created.add(t.name);
		}
	}
	for (const c of COLUMNS) {
		if (created.has(c.table)) continue; // the CREATE already includes it
		if (!(await tableColumns(client, c.table)).has(c.column)) out.push(`add column ${c.table}.${c.column}`);
	}
	return out;
}

/** Apply all pending changes. Idempotent. Returns what was changed. */
export async function migrate(client: Client): Promise<string[]> {
	const applied: string[] = [];
	for (const t of TABLES) {
		if (!(await tableExists(client, t.name))) {
			await client.execute(t.ddl);
			applied.push(`create table ${t.name}`);
		}
	}
	for (const c of COLUMNS) {
		const cols = await tableColumns(client, c.table);
		if (!cols.has(c.column)) {
			await client.execute(`ALTER TABLE \`${c.table}\` ADD COLUMN \`${c.column}\` ${c.ddl}`);
			applied.push(`add column ${c.table}.${c.column}`);
		}
	}
	return applied;
}
