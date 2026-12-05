import { describe, it, expect, afterEach, vi } from 'vitest';

const saved = { ORIGIN: process.env.ORIGIN, WAHOO_REDIRECT_URI: process.env.WAHOO_REDIRECT_URI };
afterEach(() => {
	for (const [k, v] of Object.entries(saved)) {
		if (v === undefined) delete process.env[k];
		else process.env[k] = v;
	}
});

/** The client with the environment as set (env values are read once, at load). */
async function client(env: { ORIGIN: string; WAHOO_REDIRECT_URI?: string }) {
	process.env.ORIGIN = env.ORIGIN;
	if (env.WAHOO_REDIRECT_URI === undefined) delete process.env.WAHOO_REDIRECT_URI;
	else process.env.WAHOO_REDIRECT_URI = env.WAHOO_REDIRECT_URI;
	vi.resetModules();
	return import('./client.ts');
}

describe('redirectUri', () => {
	it('uses the https localhost paste URI when the app is served over http', async () => {
		const c = await client({ ORIGIN: 'http://homeassistant.local:3000' });
		expect(c.redirectUri()).toBe(c.PASTE_REDIRECT_URI);
		expect(c.redirectNeedsPaste()).toBe(true);
	});

	it('uses the app’s own callback when the app is served over https', async () => {
		const c = await client({ ORIGIN: 'https://coach.example.com/' });
		expect(c.redirectUri()).toBe('https://coach.example.com/wahoo/callback');
		expect(c.redirectNeedsPaste()).toBe(false);
	});

	it('lets the add-on option override the default', async () => {
		const c = await client({ ORIGIN: 'http://homeassistant.local:3000', WAHOO_REDIRECT_URI: 'https://other.example/cb' });
		expect(c.redirectUri()).toBe('https://other.example/cb');
		expect(c.redirectNeedsPaste()).toBe(true);
	});
});
