import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { APP_VERSION } from './version.ts';

describe('version', () => {
	it('matches the HA add-on config.yaml', () => {
		const yaml = readFileSync('ha-addon/config.yaml', 'utf-8');
		const m = yaml.match(/^version:\s*"?([^"\n]+)"?/m);
		expect(m?.[1]).toBe(APP_VERSION);
	});

	it('has a CHANGELOG entry', () => {
		const log = readFileSync('CHANGELOG.md', 'utf-8');
		expect(log).toContain(`## ${APP_VERSION}`);
	});
});
