/**
 * Split structure → ordered day templates for a week.
 *
 * Each day is a list of slots (a muscle/movement role to fill with an exercise).
 * The plan generator fills each slot with a real library exercise. The chosen
 * split + sessions/week decides the weekly sequence; 'auto' resolves from days.
 */
export type SplitType = 'auto' | 'fullbody' | 'upper_lower' | 'ppl';
export type SlotRole = 'compound' | 'accessory';

export interface Slot {
	role: SlotRole;
	group: string; // matches exercises.substitutionGroup
}

export interface DayTemplate {
	name: string;
	/** How much this session taxes the legs (0 = none, 2 = leg-focused). Used to
	 * keep leg days away from hockey so skating legs stay fresh. */
	legLoad: 0 | 1 | 2;
	slots: Slot[];
}

const c = (group: string): Slot => ({ role: 'compound', group });
const a = (group: string): Slot => ({ role: 'accessory', group });

// Full body, two alternating days so each muscle is hit twice a week with
// different main lifts (squat + bench + pull-up / hinge + overhead + row).
const FULL_A: DayTemplate = {
	name: 'Full body A',
	legLoad: 2,
	slots: [c('squat'), c('horiz_press'), c('vert_pull'), a('leg_curl'), a('lateral_raise'), a('core'), a('biceps_curl')]
};
const FULL_B: DayTemplate = {
	name: 'Full body B',
	legLoad: 1,
	slots: [c('hinge'), c('vert_press'), c('horiz_pull'), a('leg_ext'), a('calf'), a('triceps_ext'), a('rear_delt')]
};
const UPPER: DayTemplate = {
	name: 'Upper',
	legLoad: 0,
	slots: [c('horiz_press'), c('horiz_pull'), c('vert_press'), c('vert_pull'), a('lateral_raise'), a('biceps_curl'), a('triceps_ext')]
};
const LOWER: DayTemplate = {
	name: 'Lower',
	legLoad: 2,
	slots: [c('squat'), c('hinge'), a('leg_ext'), a('leg_curl'), a('calf'), a('core')]
};
const PUSH: DayTemplate = {
	name: 'Push',
	legLoad: 0,
	slots: [c('horiz_press'), c('vert_press'), c('incline_press'), a('triceps_ext'), a('lateral_raise'), a('chest_fly')]
};
const PULL: DayTemplate = {
	name: 'Pull',
	legLoad: 0,
	slots: [c('vert_pull'), c('horiz_pull'), a('biceps_curl'), a('rear_delt'), a('core')]
};
const LEGS: DayTemplate = {
	name: 'Legs',
	legLoad: 2,
	slots: [c('squat'), c('hinge'), a('leg_ext'), a('leg_curl'), a('calf')]
};

/**
 * Resolve 'auto' to the split that suits this many lift days: full body (A/B)
 * up to 3 days, upper/lower at 4, push/pull/legs beyond. Twice-a-week frequency
 * per muscle is the target either way.
 */
export function resolveSplit(split: SplitType, sessionsPerWeek: number): Exclude<SplitType, 'auto'> {
	if (split !== 'auto') return split;
	if (sessionsPerWeek <= 3) return 'fullbody';
	if (sessionsPerWeek === 4) return 'upper_lower';
	return 'ppl';
}

/** The ordered day templates for one week, length = sessionsPerWeek. */
export function weekTemplates(split: SplitType, sessionsPerWeek: number): DayTemplate[] {
	const resolved = resolveSplit(split, sessionsPerWeek);
	const cycle: DayTemplate[] =
		resolved === 'fullbody'
			? [FULL_A, FULL_B]
			: resolved === 'upper_lower'
				? [UPPER, LOWER]
				: sessionsPerWeek === 5
					? [PUSH, PULL, LEGS, UPPER, LOWER]
					: [PUSH, PULL, LEGS];
	return Array.from({ length: sessionsPerWeek }, (_, i) => cycle[i % cycle.length]);
}
