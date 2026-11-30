/**
 * Supersets and circuits (owner-requested 2026-11-30). Exercises in a session
 * that share a group number are done in rounds: one set of each in turn, and
 * the rest comes after the round, not between them. Two exercises make a
 * superset; three or more make a circuit.
 *
 * Grouping is the owner's choice (made on the workout screen) and is
 * remembered by exercise, so next week's plan groups the same lifts again.
 * It never changes weights, reps or sets.
 */

/**
 * Group numbers for a new session's exercises from the remembered groups:
 * any remembered group with 2+ of its lifts in the session is grouped again.
 */
export function assignGroups(exerciseIds: number[], remembered: number[][]): (number | null)[] {
	const out: (number | null)[] = exerciseIds.map(() => null);
	let next = 1;
	for (const g of remembered) {
		const idx = exerciseIds.map((id, i) => (g.includes(id) && out[i] === null ? i : -1)).filter((i) => i >= 0);
		if (idx.length < 2) continue;
		for (const i of idx) out[i] = next;
		next++;
	}
	return out;
}

/** Display order: each group's members move up next to its first member. */
export function orderByGroup<T extends { supersetGroup: number | null }>(items: T[]): T[] {
	const out: T[] = [];
	const placed = new Set<number>();
	items.forEach((it, i) => {
		if (placed.has(i)) return;
		out.push(it);
		placed.add(i);
		if (it.supersetGroup === null) return;
		items.forEach((other, j) => {
			if (!placed.has(j) && other.supersetGroup === it.supersetGroup) {
				out.push(other);
				placed.add(j);
			}
		});
	});
	return out;
}

/**
 * After logging a set on exercise `i`: which exercise to show next (null = stay)
 * and whether to rest first. In a group, move on to the next member without
 * resting; rest when the round wraps back to the start.
 */
export function afterSet(groups: (number | null)[], complete: boolean[], i: number): { go: number | null; rest: boolean } {
	const firstOpen = () => {
		const j = complete.findIndex((c) => !c);
		return j === -1 ? null : j;
	};
	const g = groups[i];
	if (g === null || g === undefined) return { go: complete[i] ? firstOpen() : null, rest: true };
	const members = groups.map((x, k) => (x === g ? k : -1)).filter((k) => k >= 0);
	const pos = members.indexOf(i);
	for (let step = 1; step < members.length; step++) {
		const j = members[(pos + step) % members.length];
		if (!complete[j]) return { go: j, rest: j < i };
	}
	// Nobody else in the group has sets left.
	return { go: complete[i] ? firstOpen() : null, rest: true };
}

/** Remember a new group: it replaces any remembered group sharing one of its lifts. */
export function rememberGroup(remembered: number[][], exerciseIds: number[]): number[][] {
	const kept = remembered.filter((g) => !g.some((id) => exerciseIds.includes(id)));
	return exerciseIds.length >= 2 ? [...kept, [...exerciseIds]] : kept;
}

/** Forget every remembered group containing any of these lifts. */
export function forgetGroup(remembered: number[][], exerciseIds: number[]): number[][] {
	return remembered.filter((g) => !g.some((id) => exerciseIds.includes(id)));
}

/** Parse the stored list; anything malformed is dropped. */
export function parseGroups(json: string | null | undefined): number[][] {
	try {
		const v = JSON.parse(json ?? '[]');
		return Array.isArray(v)
			? v.filter((g) => Array.isArray(g) && g.length >= 2 && g.every((id) => Number.isInteger(id) && id > 0))
			: [];
	} catch {
		return [];
	}
}
