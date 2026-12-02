/**
 * AI exercise selection (Phase 6). Claude picks WHICH exercise fills each slot,
 * from an equipment-matched candidate pool, preferring the user's real lifts and
 * keeping variety/balance. The deterministic engine still owns every weight, rep,
 * set, and rest number — the AI only chooses exercises. Returns null on any
 * failure so the caller can fall back to deterministic selection.
 */
import { askClaude, extractJson } from './claude.ts';

export interface Candidate {
	id: number;
	name: string;
	history: boolean; // user has logged this lift before
	logged?: number; // how many sets of it, ever
	preferred?: boolean; // picked by the user with Swap
	compound: boolean;
}
export interface DayPlan {
	label: string;
	slots: { role: 'compound' | 'accessory'; target: string; options: Candidate[] }[];
}

const SYSTEM = `You select strength-training exercises. For each slot you are given candidate exercises; choose exactly ONE candidate id per slot.
Rules:
- Pick the candidate that best fits the slot, the goal and the phase (movement pattern, role, loading suited to the rep range, balance across the week). That comes first.
- "history"/"logged" (the user's usual lifts) only break ties between options that fit equally well. Don't pick a usual lift over a clearly better-fitting one.
- "preferred": true means the user chose it themselves for this kind of slot; keep it unless it clearly doesn't fit.
- The candidates are what the user can do at home; never assume other equipment.
- Match the slot's role (compound vs accessory).
- No exercise twice in the same day; vary sensibly across days.
- Only choose from the provided candidate ids.
Respond with ONLY a JSON object: {"days": [[id, id, ...], ...]} where each inner array gives the chosen exercise id per slot, in slot order, for that day (same order as the input days/slots).`;

/** Returns per-day arrays of chosen exercise ids (slot order), or null on failure. */
export async function selectExercises(
	goal: string,
	phase: string,
	days: DayPlan[]
): Promise<number[][] | null> {
	const text = await askClaude({ label: 'exercise selection', system: SYSTEM, user: { goal, phase, days } });
	if (!text) return null;
	try {
		const parsed = extractJson(text) as { days?: number[][] };
		if (!parsed.days || !Array.isArray(parsed.days)) return null;
		return parsed.days.map((d) => (Array.isArray(d) ? d.map(Number) : []));
	} catch (err) {
		console.error('[ai] exercise selection: unparseable answer, falling back to deterministic:', err);
		return null;
	}
}
