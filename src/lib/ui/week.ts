import { addDays, weekdayOf } from '#lib/engine/index.ts';

export type Kind = 'lift' | 'ride' | 'game' | 'busy' | 'rest';

export interface WeekItem {
	id: number;
	date: string;
	status: string;
	kind: 'lift' | 'cardio';
	label: string;
	checkin: string | null;
}

export interface DayView {
	date: string;
	isToday: boolean;
	isPast: boolean;
	game: string | null;
	busy: string[];
	sessions: WeekItem[];
	/** The kind that colours the day: game > lift > ride > busy > rest. */
	kind: Kind;
}

export const CHECKIN_LABELS: Record<string, string> = {
	tired: 'Tired',
	short: 'Short on time',
	skip: 'Can’t today',
	sore: 'Sore legs'
};

export const PHASES = [
	{ id: 'onramp', label: 'On-Ramp' },
	{ id: 'accumulation', label: 'Accumulation' },
	{ id: 'intensification', label: 'Intensification' },
	{ id: 'deload', label: 'Deload' }
] as const;

export const phaseLabel = (id: string) => PHASES.find((p) => p.id === id)?.label ?? id;

export const GOAL_LABELS: Record<string, string> = {
	strength: 'Strength',
	hypertrophy: 'Size',
	general: 'General',
	hockey: 'Hockey support'
};

export function buildWeek(d: {
	weekStart: string | null;
	today: string;
	week: WeekItem[];
	busy: { date: string; label: string }[];
	games: { date: string; label: string; type?: string | null }[];
	fixedGameDays: number[];
	commitmentLabel?: string;
}): DayView[] {
	if (!d.weekStart) return [];
	return Array.from({ length: 7 }, (_, i) => {
		const date = addDays(d.weekStart!, i);
		const dated = d.games.find((g) => g.date === date && (g.type ?? 'game') === 'game');
		const game = dated ? dated.label : d.fixedGameDays.includes(weekdayOf(date)) ? (d.commitmentLabel ?? 'Hockey') : null;
		const sessions = d.week.filter((w) => w.date === date && w.status !== 'skipped');
		const busy = d.busy.filter((b) => b.date === date).map((b) => b.label);
		const kind: Kind = game
			? 'game'
			: sessions.some((s) => s.kind === 'lift')
				? 'lift'
				: sessions.some((s) => s.kind === 'cardio')
					? 'ride'
					: busy.length
						? 'busy'
						: 'rest';
		return { date, isToday: date === d.today, isPast: date < d.today, game, busy, sessions, kind };
	});
}

export const wdShort = (date: string) => new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short' });
export const dayNum = (date: string) => new Date(date + 'T00:00:00').getDate();
export const dayLong = (date: string) =>
	new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
export const dayShort = (date: string) =>
	new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

export const KIND_ICON = { lift: 'lift', ride: 'ride', game: 'game', busy: 'busy', rest: 'rest' } as const;

export function wahooIntent(pkg: string): string {
	return `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${pkg};S.browser_fallback_url=${encodeURIComponent(
		`https://play.google.com/store/apps/details?id=${pkg}`
	)};end`;
}
