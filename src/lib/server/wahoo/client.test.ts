import { describe, it, expect, afterEach } from 'vitest';
import { redirectUri, redirectNeedsPaste, PASTE_REDIRECT_URI } from './client.ts';

const saved = { ORIGIN: process.env.ORIGIN, WAHOO_REDIRECT_URI: process.env.WAHOO_REDIRECT_URI };
afterEach(() => {
	for (const [k, v] of Object.entries(saved)) {
		if (v === undefined) delete process.env[k];
		else process.env[k] = v;
	}
});

describe('redirectUri', () => {
	it('uses the https localhost paste URI when the app is served over http', () => {
		process.env.ORIGIN = 'http://homeassistant.local:3000';
		delete process.env.WAHOO_REDIRECT_URI;
		expect(redirectUri()).toBe(PASTE_REDIRECT_URI);
		expect(redirectNeedsPaste()).toBe(true);
	});

	it('uses the app’s own callback when the app is served over https', () => {
		process.env.ORIGIN = 'https://coach.example.com/';
		delete process.env.WAHOO_REDIRECT_URI;
		expect(redirectUri()).toBe('https://coach.example.com/wahoo/callback');
		expect(redirectNeedsPaste()).toBe(false);
	});

	it('lets the add-on option override the default', () => {
		process.env.ORIGIN = 'http://homeassistant.local:3000';
		process.env.WAHOO_REDIRECT_URI = 'https://other.example/cb';
		expect(redirectUri()).toBe('https://other.example/cb');
		expect(redirectNeedsPaste()).toBe(true);
	});
});
