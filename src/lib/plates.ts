/**
 * Plate calculator (owner-requested 2026-11-30): which plates go on each side
 * of the bar for a target weight, from the plates you own. The cable is
 * plate-loaded too: there every plate goes on the single loading pin, so each
 * pair counts as two plates and the weight is just the plates. Pure, so it's shared
 * by the workout screen, Setup and tests. Never changes a prescribed weight.
 */

/** Plate weight (lb) → pairs owned. A common home set until Setup says otherwise. */
export const DEFAULT_PLATES = '{"45":2,"35":1,"25":2,"10":2,"5":2,"2.5":2}';

/** Plate sizes offered in Setup. */
export const PLATE_SIZES = [55, 45, 35, 25, 15, 10, 5, 2.5, 1.25] as const;

export interface Plate {
	weight: number;
	pairs: number;
}

/** Parse the stored inventory; bad JSON falls back to the default set. */
export function parsePlates(json: string | null | undefined): Plate[] {
	let obj: Record<string, unknown>;
	try {
		obj = JSON.parse(json || DEFAULT_PLATES);
	} catch {
		obj = JSON.parse(DEFAULT_PLATES);
	}
	return Object.entries(obj ?? {})
		.map(([w, n]) => ({ weight: Number(w), pairs: Math.floor(Number(n)) }))
		.filter((p) => p.weight > 0 && Number.isFinite(p.weight) && p.pairs > 0)
		.sort((a, b) => b.weight - a.weight);
}

export interface Loading {
	/** plates for ONE side of the bar (or all of them, on the cable pin), heaviest first */
	perSide: number[];
	/** what it actually weighs loaded */
	total: number;
	exact: boolean;
}

const EPS = 1e-6;

/**
 * Load `base` (bar or pin) as close to `target` as the plates allow without going
 * over; if it can't be made exactly, also the closest load above. Fewest plates
 * wins a tie. `sides` is 2 for a bar (plates go on in pairs) and 1 for a pin.
 */
function load(target: number, base: number, plates: Plate[], sides: 1 | 2): { below: Loading; above: Loading | null } {
	const side = (target - base) / sides;
	if (!(side > EPS)) return { below: { perSide: [], total: base, exact: Math.abs(target - base) < EPS }, above: null };
	const avail = plates.map((p) => ({ weight: p.weight, n: p.pairs * (sides === 2 ? 1 : 2) }));

	let best: number[] = [];
	let bestSum = 0;
	let over: number[] | null = null;
	let overSum = Infinity;
	const pick: number[] = [];
	const dfs = (i: number, sum: number) => {
		if (sum > side + EPS) {
			if (sum < overSum - EPS || (Math.abs(sum - overSum) < EPS && pick.length < (over?.length ?? Infinity))) {
				overSum = sum;
				over = [...pick];
			}
			return;
		}
		if (sum > bestSum + EPS || (Math.abs(sum - bestSum) < EPS && pick.length < best.length)) {
			bestSum = sum;
			best = [...pick];
		}
		if (Math.abs(sum - side) < EPS || i >= avail.length) return;
		const p = avail[i];
		// Try the most of this plate first: finds the fewest-plate answer early.
		for (let n = p.n; n >= 0; n--) {
			for (let k = 0; k < n; k++) pick.push(p.weight);
			dfs(i + 1, sum + n * p.weight);
			pick.length -= n;
			if (Math.abs(bestSum - side) < EPS && n === 0) break;
		}
	};
	dfs(0, 0);

	const below: Loading = { perSide: best, total: base + sides * bestSum, exact: Math.abs(bestSum - side) < EPS };
	const above: Loading | null =
		below.exact || !over ? null : { perSide: (over as number[]).slice().sort((a, b) => b - a), total: base + sides * overSum, exact: false };
	return { below, above };
}

/** Barbell: plates in pairs, one of each pair per side. */
export const loadBar = (target: number, bar: number, plates: Plate[]) => load(target, bar, plates, 2);

/** Plate-loaded cable: every plate on the one pin; the weight is the plates alone. */
export const loadPin = (target: number, plates: Plate[]) => load(target, 0, plates, 1);

/** 2.5 → "2.5", 45 → "45". */
export const fmtPlate = (w: number): string => (Number.isInteger(w) ? String(w) : String(w));
