/** Test stand-in for SvelteKit's `$env/dynamic/private` (vitest runs without the SvelteKit plugin). */
export const env: Record<string, string | undefined> = process.env;
