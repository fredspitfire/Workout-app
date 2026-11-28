import { describe, it, expect } from 'vitest';
import { cleanCheckin } from './tweakPlan.ts';

describe('cleanCheckin (validates the model’s answer)', () => {
	it('accepts known levels', () => {
		expect(cleanCheckin({ level: 'tired' })).toEqual({ level: 'tired', timeCapMin: null });
		expect(cleanCheckin({ level: 'short', timeCapMin: 30 })).toEqual({ level: 'short', timeCapMin: 30 });
	});
	it('drops a time cap that is out of range or on the wrong level', () => {
		expect(cleanCheckin({ level: 'short', timeCapMin: 2 })).toEqual({ level: 'short', timeCapMin: null });
		expect(cleanCheckin({ level: 'tired', timeCapMin: 30 })).toEqual({ level: 'tired', timeCapMin: null });
	});
	it('rejects anything else', () => {
		expect(cleanCheckin({ level: 'delete_everything' })).toBeNull();
		expect(cleanCheckin(null)).toBeNull();
		expect(cleanCheckin('tired')).toBeNull();
	});
});
