/**
 * Natural-language plan tweaks (Phase 6). The user types something like
 * "my shoulder's tweaky" or "swap squats for something else" and Claude decides
 * which planned exercises to swap, choosing replacements from each exercise's
 * provided alternatives. Returns null on failure (caller reports "couldn't apply").
 * The engine recomputes the numbers for any swapped exercise.
 */
import { askClaude, extractJson } from './claude.ts';

export interface TweakExercise {
	plannedId: number;
	name: string;
	role: string;
	day: string;
	options: { id: number; name: string }[];
}
export interface TweakResult {
	swaps: { plannedId: number; newId: number }[];
	summary: string;
}

const SYSTEM = `You adjust a user's workout plan based on a free-text request.
You may ONLY swap exercises: for an exercise you decide to change, pick a replacement from THAT exercise's "options" list (by id). Leave everything else unchanged.
Guidance: interpret intent (e.g. "shoulder's tweaky" -> swap painful overhead/pressing movements for gentler options in their options; "more arms" -> swap an accessory for a biceps/triceps option if present). Make the smallest set of swaps that satisfies the request.
Respond with ONLY JSON: {"swaps":[{"plannedId":N,"newId":N}],"summary":"one short sentence describing what you changed"}. If nothing should change, return an empty swaps array with a summary explaining why.`;

export async function tweakPlan(request: string, exercises: TweakExercise[]): Promise<TweakResult | null> {
	const text = await askClaude({ label: 'plan tweak', system: SYSTEM, user: { request, exercises } });
	if (!text) return null;
	try {
		const parsed = extractJson(text) as { swaps?: { plannedId: number; newId: number }[]; summary?: string };

		// Validate: each swap must reference a real planned exercise and one of its options.
		const byPlanned = new Map(exercises.map((e) => [e.plannedId, new Set(e.options.map((o) => o.id))]));
		const swaps = (parsed.swaps ?? [])
			.map((s) => ({ plannedId: Number(s.plannedId), newId: Number(s.newId) }))
			.filter((s) => byPlanned.get(s.plannedId)?.has(s.newId));

		return { swaps, summary: parsed.summary ?? 'Updated your plan.' };
	} catch (err) {
		console.error('[ai] tweak: unparseable answer:', err);
		return null;
	}
}
