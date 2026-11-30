import { describe, it, expect } from 'vitest';
import { assignGroups, orderByGroup, afterSet, rememberGroup, forgetGroup, parseGroups } from './supersets.ts';

describe('supersets', () => {
	it('regroups remembered lifts that are in the new session', () => {
		expect(assignGroups([10, 20, 30, 40], [[20, 40], [30, 99]])).toEqual([null, 1, null, 1]);
		expect(assignGroups([10, 20], [])).toEqual([null, null]);
	});

	it('shows group members next to each other', () => {
		const items = [
			{ n: 'squat', supersetGroup: null },
			{ n: 'curl', supersetGroup: 1 },
			{ n: 'leg ext', supersetGroup: null },
			{ n: 'pushdown', supersetGroup: 1 }
		];
		expect(orderByGroup(items).map((x) => x.n)).toEqual(['squat', 'curl', 'pushdown', 'leg ext']);
	});

	it('alternates through a superset and rests after each round', () => {
		const groups = [null, 1, 1];
		expect(afterSet(groups, [true, false, false], 1)).toEqual({ go: 2, rest: false }); // A done → B, no rest
		expect(afterSet(groups, [true, false, false], 2)).toEqual({ go: 1, rest: true }); // B done → rest, back to A
		// A finished its sets; B still has some: stay on B.
		expect(afterSet(groups, [true, true, false], 2)).toEqual({ go: null, rest: true });
		// Ungrouped exercise behaves as before.
		expect(afterSet(groups, [false, false, false], 0)).toEqual({ go: null, rest: true });
		expect(afterSet(groups, [true, false, false], 0)).toEqual({ go: 1, rest: true });
	});

	it('runs a circuit in order', () => {
		const groups = [1, 1, 1];
		const open = [false, false, false];
		expect(afterSet(groups, open, 0)).toEqual({ go: 1, rest: false });
		expect(afterSet(groups, open, 1)).toEqual({ go: 2, rest: false });
		expect(afterSet(groups, open, 2)).toEqual({ go: 0, rest: true });
		expect(afterSet(groups, [true, false, false], 2)).toEqual({ go: 1, rest: true }); // skips the finished one
	});

	it('remembers and forgets groups by lift', () => {
		expect(rememberGroup([[1, 2], [3, 4]], [2, 5])).toEqual([[3, 4], [2, 5]]);
		expect(forgetGroup([[1, 2], [3, 4]], [4])).toEqual([[1, 2]]);
		expect(parseGroups('[[1,2],[3],"x",[4,"5"]]')).toEqual([[1, 2]]);
		expect(parseGroups('nope')).toEqual([]);
	});
});
