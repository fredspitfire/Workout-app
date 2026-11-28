import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// Standalone config so tests don't load the SvelteKit vite plugin. The engine is
// pure TypeScript with no framework deps — run it directly. Server modules that
// read `$env/dynamic/private` get a process.env stub, so integration tests can run
// the real plan/ride code against an in-memory database.
export default defineConfig({
	resolve: {
		alias: {
			'$env/dynamic/private': fileURLToPath(new URL('./src/test/env-stub.ts', import.meta.url))
		}
	},
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node',
		env: { ANTHROPIC_API_KEY: '' } // never call the real API from tests
	}
});
