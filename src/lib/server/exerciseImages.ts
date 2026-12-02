/**
 * Reference pictures for exercises (owner-requested 2026-12-01), from
 * free-exercise-db (github.com/yuhonas/free-exercise-db, public domain /
 * Unlicense): two photos per exercise, start and end position. The workout
 * screen alternates them, like a slow GIF.
 *
 * `exercise-images.json` maps the library's exercise names (lower case) to
 * its folder ids; the catalog exercises came from the same library, so they
 * match by name. The built-in and JEFIT names are mapped by hand below. No fuzzy
 * matching: a wrong picture is worse than none.
 */
import index from './exercise-images.json' with { type: 'json' };

const BY_NAME = index as Record<string, string>;

/** Our names → the library's name for the same movement. Lower case. */
const ALIASES: Record<string, string> = {
	'barbell bench press': 'barbell bench press - medium grip',
	'barbell incline bench press': 'barbell incline bench press - medium grip',
	'barbell bent over row': 'bent over barbell row',
	'barbell bent-over row': 'bent over barbell row',
	'barbell row': 'bent over barbell row',
	'pendlay row': 'bent over barbell row',
	'barbell seated press': 'seated barbell military press',
	'barbell romanian deadlift': 'romanian deadlift',
	'dumbbell romanian deadlift': 'stiff-legged dumbbell deadlift',
	'barbell stiff-leg deadlift': 'stiff-legged barbell deadlift',
	'barbell front squat': 'front barbell squat',
	'barbell rack pull': 'rack pulls',
	'pull ups': 'pullups',
	'weighted pull-up': 'pullups',
	'cable lat pulldown': 'wide-grip lat pulldown',
	'cable lat pulldown (wide grip)': 'wide-grip lat pulldown',
	'cable one-arm lat pulldown': 'one arm lat pulldown',
	'straight arm pull down': 'straight-arm pulldown',
	'cable seated row': 'seated cable rows',
	'dumbbell incline bench press': 'incline dumbbell press',
	'dumbbell incline bench row': 'dumbbell incline row',
	'dumbbell bent-over row': 'bent over two-dumbbell row',
	'dumbbell seated shoulder press': 'dumbbell shoulder press',
	'dumbbell lateral raise': 'side lateral raise',
	'dumbbell hammer curl': 'hammer curls',
	'dumbbell alternating bicep curl': 'dumbbell alternate bicep curl',
	'dumbbell concentration curl': 'concentration curls',
	'cable bicep curl': 'standing biceps cable curl',
	'cable triceps pushdown': 'triceps pushdown',
	'cable tricep pushdown (rope)': 'triceps pushdown - rope attachment',
	'barbell lying triceps extension': 'lying triceps press',
	'dumbbell overhead tricep press': 'standing dumbbell triceps extension',
	'dumbbell one-arm tricep kickback': 'tricep dumbbell kickback',
	'dumbbell seated one-arm tricep extension': 'dumbbell one-arm triceps extension',
	'dumbbell fly': 'dumbbell flyes',
	'cable face pull': 'face pull',
	'dumbbell reverse fly': 'reverse flyes',
	'dumbbell bent-over reverse fly': 'reverse flyes',
	'dumbbell lunge': 'dumbbell lunges',
	'bodyweight lunge': 'bodyweight walking lunge',
	'dumbbell bulgarian split squat': 'split squat with dumbbells',
	'dumbbell goblet squat': 'goblet squat',
	'cable pull through': 'pull through',
	'leg extension': 'leg extensions',
	'lying leg curl': 'lying leg curls',
	'cable standing leg curl': 'standing leg curl',
	'standing calf raise': 'standing calf raises',
	'barbell standing calf raise': 'standing barbell calf raise',
	'barbell calf raise': 'standing barbell calf raise',
	'dumbbell calf raise': 'standing dumbbell calf raise',
	'hanging knee raise': 'knee/hip raise on parallel bars',
	crunch: 'crunches'
};

/** The library folder id for an exercise name, or null when there's no picture. */
export function imageId(name: string): string | null {
	const key = name.trim().toLowerCase();
	return BY_NAME[ALIASES[key] ?? key] ?? null;
}
