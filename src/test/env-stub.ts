/**
 * Test stand-in for SvelteKit's `$app/env/private` (vitest runs without the
 * SvelteKit plugin). Values are read from process.env when the module loads;
 * a test that changes one re-imports the module under test (vi.resetModules).
 * Keep in step with src/env.ts.
 */
export const DATABASE_URL = process.env.DATABASE_URL;
export const BACKUP_DIR = process.env.BACKUP_DIR;
export const BACKUP_RETENTION = process.env.BACKUP_RETENTION;
export const BACKUP_HOUR = process.env.BACKUP_HOUR;
export const WAHOO_CLIENT_ID = process.env.WAHOO_CLIENT_ID;
export const WAHOO_CLIENT_SECRET = process.env.WAHOO_CLIENT_SECRET;
export const WAHOO_TOKEN_FILE = process.env.WAHOO_TOKEN_FILE;
export const ORIGIN = process.env.ORIGIN;
export const WAHOO_REDIRECT_URI = process.env.WAHOO_REDIRECT_URI;
export const SUPERVISOR_TOKEN = process.env.SUPERVISOR_TOKEN;
export const HASSIO_TOKEN = process.env.HASSIO_TOKEN;
export const HA_URL = process.env.HA_URL;
export const HA_TOKEN = process.env.HA_TOKEN;
export const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
