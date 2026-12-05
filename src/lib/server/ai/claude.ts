/**
 * The one place the app talks to Claude. Every AI feature (exercise selection,
 * plan tweaks, check-in parsing) goes through `askClaude`, so the model id,
 * effort, limits, refusal fallback and failure handling live in one spot.
 *
 * Claude only ever does fuzzy work here (picking, interpreting). Callers validate
 * whatever comes back, and fall back to deterministic logic when this returns null.
 */
import Anthropic from '@anthropic-ai/sdk';
import { ANTHROPIC_API_KEY } from '$app/env/private';

/** Owner's choice (2026-11-27): Sonnet 5.5 — $2/$10 per MTok. */
export const MODEL = 'claude-sonnet-5-5';
/** Server-side refusal fallback. For Sonnet 5.5 the array form may only name Sonnet 5. */
const FALLBACK_MODEL = 'claude-sonnet-5';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export interface AskOptions {
	system: string;
	/** Serialised as JSON if not already a string. */
	user: unknown;
	/** Thinking tokens count toward this on 5.x models, so keep headroom. */
	maxTokens?: number;
	/** What this call is for — used in logs. */
	label: string;
}

/**
 * Ask Claude and return the text of its answer, or null on any failure (no key,
 * network/API error, refusal, truncated output). Never throws.
 */
export async function askClaude(opts: AskOptions): Promise<string | null> {
	const apiKey = ANTHROPIC_API_KEY;
	if (!apiKey) return null;
	const client = new Anthropic({ apiKey });
	const content = typeof opts.user === 'string' ? opts.user : JSON.stringify(opts.user);

	try {
		const res = await client.beta.messages.create({
			model: MODEL,
			max_tokens: opts.maxTokens ?? 4000,
			// Simple pick-from-a-list work: low effort keeps thinking (and cost) small.
			output_config: { effort: 'low' },
			betas: [FALLBACK_BETA],
			fallbacks: [{ model: FALLBACK_MODEL }],
			system: opts.system,
			messages: [{ role: 'user', content }]
		});

		const u = res.usage;
		console.log(
			`[ai] ${opts.label}: model=${res.model} stop=${res.stop_reason} in=${u.input_tokens} out=${u.output_tokens}`
		);
		if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') {
			console.error(`[ai] ${opts.label}: unusable answer (stop_reason=${res.stop_reason})`);
			return null;
		}
		const text = res.content
			.filter((c): c is Anthropic.Beta.BetaTextBlock => c.type === 'text')
			.map((c) => c.text)
			.join('');
		return text || null;
	} catch (err) {
		console.error(`[ai] ${opts.label} failed:`, err);
		return null;
	}
}

/** Pull the first top-level JSON object out of a model answer. Throws if none. */
export function extractJson(text: string): unknown {
	const start = text.indexOf('{');
	const end = text.lastIndexOf('}');
	if (start === -1 || end === -1) throw new Error('no json in answer');
	return JSON.parse(text.slice(start, end + 1));
}
