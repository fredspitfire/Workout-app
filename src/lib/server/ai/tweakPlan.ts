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
export type TweakCheckin = { level: 'tired' | 'short' | 'skip' | 'sore'; timeCapMin: number | null };

export interface TweakResult {
	/** How the owner feels / time today, if the request said so (applied to today's session). */
	checkin: TweakCheckin | null;
	swaps: { plannedId: number; newId: number }[];
	summary: string;
}

const SYSTEM = `You adjust a user's workout plan based on a free-text request.
You may ONLY swap exercises: for an exercise you decide to change, pick a replacement from THAT exercise's "options" list (by id). Leave everything else unchanged.
Guidance: interpret intent (e.g. "shoulder's tweaky" -> swap painful overhead/pressing movements for gentler options in their options; "more arms" -> swap an accessory for a biceps/triceps option if present). Make the smallest set of swaps that satisfies the request.
The request may instead (or also) be about how the user feels or how much time they have TODAY (e.g. "kid was up all night", "wrecked from work", "only 30 minutes", "legs are sore", "can't train tonight"). Then also return "checkin" for today's session, choosing exactly one level:
- "tired": low energy, poor sleep, stressed → lighter session.
- "short": short on time → include "timeCapMin" (minutes) if stated.
- "skip": can't train today / sick → move the session.
- "sore": sore legs → keep legs out today.
Use null when the request isn't about today's state. Never invent numbers for weights or reps.
Respond with ONLY JSON: {"swaps":[{"plannedId":N,"newId":N}],"checkin":{"level":"tired","timeCapMin":null}|null,"summary":"one short sentence describing what you changed"}. If nothing should change, return an empty swaps array and null checkin with a summary explaining why.`;

const LEVELS = ['tired', 'short', 'skip', 'sore'] as const;

/** Validate the model's check-in: known level, sane time cap. */
export function cleanCheckin(raw: unknown): TweakCheckin | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as { level?: unknown; timeCapMin?: unknown };
	if (!LEVELS.includes(r.level as (typeof LEVELS)[number])) return null;
	const cap = Number(r.timeCapMin);
	return {
		level: r.level as TweakCheckin['level'],
		timeCapMin: r.level === 'short' && Number.isFinite(cap) && cap >= 10 && cap <= 180 ? Math.round(cap) : null
	};
}

export async function tweakPlan(request: string, exercises: TweakExercise[]): Promise<TweakResult | null> {
	const text = await askClaude({ label: 'plan tweak', system: SYSTEM, user: { request, exercises } });
	if (!text) return null;
	try {
		const parsed = extractJson(text) as { swaps?: { plannedId: number; newId: number }[]; checkin?: unknown; summary?: string };

		// Validate: each swap must reference a real planned exercise and one of its options.
		const byPlanned = new Map(exercises.map((e) => [e.plannedId, new Set(e.options.map((o) => o.id))]));
		const swaps = (parsed.swaps ?? [])
			.map((s) => ({ plannedId: Number(s.plannedId), newId: Number(s.newId) }))
			.filter((s) => byPlanned.get(s.plannedId)?.has(s.newId));

		return { swaps, checkin: cleanCheckin(parsed.checkin), summary: parsed.summary ?? 'Updated your plan.' };
	} catch (err) {
		console.error('[ai] tweak: unparseable answer:', err);
		return null;
	}
}
