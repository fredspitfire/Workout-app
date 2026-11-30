/**
 * Plate calculator (owner-requested 2026-11-30): which plates go on each side
 * of the bar for a target weight, from the plates you own. Pure, so it's shared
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
	/** plates for ONE side, heaviest first */
	perSide: number[];
	/** what the bar actually weighs loaded */
	total: number;
	exact: boolean;
}

const EPS = 1e-6;

/**
 * Load the bar as close to `target` as the plates allow without going over;
 * if it can't be made exactly, also the closest load above. Fewest plates wins a tie.
 */
export function loadBar(target: number, bar: number, plates: Plate[]): { below: Loading; above: Loading | null } {
	const side = (target - bar) / 2;
	if (!(side > EPS)) return { below: { perSide: [], total: bar, exact: Math.abs(target - bar) < EPS }, above: null };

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
		if (Math.abs(sum - side) < EPS || i >= plates.length) return;
		const p = plates[i];
		// Try the most of this plate first: finds the fewest-plate answer early.
		for (let n = p.pairs; n >= 0; n--) {
			for (let k = 0; k < n; k++) pick.push(p.weight);
			dfs(i + 1, sum + n * p.weight);
			pick.length -= n;
			if (Math.abs(bestSum - side) < EPS && n === 0) break;
		}
	};
	dfs(0, 0);

	const below: Loading = { perSide: best, total: bar + 2 * bestSum, exact: Math.abs(bestSum - side) < EPS };
	const above: Loading | null =
		below.exact || !over ? null : { perSide: (over as number[]).slice().sort((a, b) => b - a), total: bar + 2 * overSum, exact: false };
	return { below, above };
}

/** 2.5 → "2.5", 45 → "45". */
export const fmtPlate = (w: number): string => (Number.isInteger(w) ? String(w) : String(w));
