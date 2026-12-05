import { redirect, fail } from '@sveltejs/kit';
import { androidApkPath } from '#lib/server/androidApp.ts';
import { PLATE_SIZES } from '#lib/plates.ts';
import { eq, type InferSelectModel } from 'drizzle-orm';
import { db, schema } from '#lib/server/db/index.ts';
import type { Goal } from '#lib/engine/index.ts';
import { haAvailable, listCalendars, listNotifyTargets, type HaCalendar } from '#lib/server/ha/client.ts';
import { runCalendarSync, runWahooSync } from '#lib/server/jobs.ts';
import { wahooConfigured, loadTokens, exchangeCode, forgetTokens, redirectUri, redirectNeedsPaste } from '#lib/server/wahoo/client.ts';
import { wahooImportedCount } from '#lib/server/wahoo/sync.ts';
import { getHistoryImport, startHistoryImport } from '#lib/server/wahoo/history.ts';
import { sendTestNotification } from '#lib/server/notify/service.ts';
import { blockedIds, setBlocked, replaceBlocked } from '#lib/server/plan/library.ts';
import type { PageServerLoad, Actions } from './$types';

// The equipment.type column is a typed union in the schema; mirror it so the
// literals below (and the DB writes) stay type-checked against it.
type EquipmentType = InferSelectModel<typeof schema.equipment>['type'];

// Canonical equipment types the user can own (bodyweight is always available).
const EQUIPMENT_TYPES: { type: EquipmentType; name: string; inc: number }[] = [
	{ type: 'barbell', name: 'Barbell', inc: 5 },
	{ type: 'dumbbell', name: 'Dumbbells', inc: 5 },
	{ type: 'machine', name: 'Machines', inc: 10 },
	{ type: 'cable', name: 'Cable Machine', inc: 10 },
	{ type: 'band', name: 'Bands', inc: 0 },
	{ type: 'bodyweight', name: 'Bodyweight', inc: 0 }
];

export const load: PageServerLoad = async () => {
	const [profile] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
	const commitments = await db.select().from(schema.recurringCommitments);
	const equipment = await db.select().from(schema.equipment);

	// Options from Home Assistant (best effort — the page works without HA).
	const ha = haAvailable();
	let calendars: HaCalendar[] = [];
	let notifyTargets: string[] = [];
	let haError: string | null = null;
	if (ha) {
		try {
			[calendars, notifyTargets] = await Promise.all([listCalendars(), listNotifyTargets()]);
		} catch (e) {
			haError = (e as Error).message;
		}
	}
	let busyCalendars: string[] = [];
	try {
		busyCalendars = JSON.parse(profile?.busyCalendars ?? '[]');
	} catch {
		/* default empty */
	}
	const wahoo = {
		configured: wahooConfigured(),
		connected: Boolean(await loadTokens()),
		redirectUri: redirectUri(),
		needsPaste: redirectNeedsPaste(),
		imported: await wahooImportedCount(db),
		history: await getHistoryImport(db)
	};
	// Exercises you can't do at home, and the library to pick more from.
	const all = await db.select({ id: schema.exercises.id, name: schema.exercises.name }).from(schema.exercises);
	const blockedSet = await blockedIds(db);
	const blocked = all.filter((e) => blockedSet.has(e.id)).sort((a, b) => a.name.localeCompare(b.name));
	const library = [...new Set(all.map((e) => e.name.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
	return { profile: profile ?? null, commitments, equipment, ha, calendars, notifyTargets, haError, busyCalendars, wahoo, blocked, library, androidApp: androidApkPath() !== null };
};

const hmToMin = (v: FormDataEntryValue | null, fallback: number): number => {
	const m = String(v ?? '').match(/^(\d{1,2}):(\d{2})$/);
	if (!m) return fallback;
	const n = Number(m[1]) * 60 + Number(m[2]);
	return n >= 0 && n < 24 * 60 ? n : fallback;
};
const hm = (v: FormDataEntryValue | null, fallback: string): string =>
	/^\d{1,2}:\d{2}$/.test(String(v ?? '')) ? String(v) : fallback;
const entityId = (v: FormDataEntryValue | null): string | null => {
	const s = String(v ?? '').trim();
	return /^calendar\.[a-z0-9_]+$/.test(s) ? s : null;
};

// Whitelists — reject anything not in the allowed set (fall back to a safe default)
// so a crafted or malformed POST can't wedge plan generation with junk values.
const GOALS = ['strength', 'hypertrophy', 'general', 'hockey'] as const;
const SPLITS = ['auto', 'fullbody', 'upper_lower', 'ppl'] as const;
const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;

const oneOf = <T extends readonly string[]>(v: FormDataEntryValue | null, allowed: T, fallback: T[number]): T[number] =>
	(allowed as readonly string[]).includes(String(v)) ? (String(v) as T[number]) : fallback;

/** Parse to an integer within [min,max]; non-numeric or out-of-range → clamped/fallback. */
const intIn = (v: FormDataEntryValue | null, min: number, max: number, fallback: number): number => {
	const n = Math.round(Number(v));
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
};

export const actions: Actions = {
	/** Add an exercise to the can't-do list (by name) and swap it out of this week. */
	blockAdd: async ({ request }) => {
		const name = String((await request.formData()).get('name') ?? '').trim().toLowerCase();
		if (!name) return fail(400, { blockError: 'Type an exercise name.' });
		const matches = (await db.select({ id: schema.exercises.id, name: schema.exercises.name }).from(schema.exercises)).filter(
			(e) => e.name.trim().toLowerCase() === name
		);
		if (!matches.length) return fail(400, { blockError: 'No exercise by that name. Pick one from the list.' });
		await setBlocked(db, [...(await blockedIds(db)), ...matches.map((m) => m.id)]);
		const swapped = await replaceBlocked(db);
		return { blockNote: swapped.length ? `Swapped this week: ${swapped.join(', ')}.` : 'Added.' };
	},
	blockRemove: async ({ request }) => {
		const id = Number((await request.formData()).get('id'));
		const now = await blockedIds(db);
		now.delete(id);
		await setBlocked(db, now);
		return { blockNote: 'Removed. It can be planned again from next week.' };
	},
	syncNow: async () => {
		const r = await runCalendarSync();
		if (!r) return fail(400, { syncMsg: 'Home Assistant isn’t reachable from the app.' });
		return {
			syncMsg: r.ok
				? `Synced: ${r.games} game${r.games === 1 ? '' : 's'}, ${r.busy} busy evening${r.busy === 1 ? '' : 's'} in the next two weeks.`
				: `Sync failed: ${r.error}`
		};
	},
	wahooCode: async ({ request }) => {
		// Fallback when the redirect can't reach the app: paste the ?code= value by hand.
		const raw = String((await request.formData()).get('code') ?? '').trim();
		const code = raw.includes('code=') ? (new URL(raw, 'http://x').searchParams.get('code') ?? '') : raw;
		if (!/^[A-Za-z0-9._~-]{8,}$/.test(code)) return fail(400, { wahooMsg: 'That doesn’t look like a Wahoo code.' });
		try {
			await exchangeCode(code);
			return { wahooMsg: 'Wahoo connected.' };
		} catch (e) {
			return fail(400, { wahooMsg: `Couldn’t connect: ${(e as Error).message}` });
		}
	},
	wahooSync: async () => {
		const r = await runWahooSync();
		if (!r) return fail(400, { wahooMsg: 'Wahoo isn’t connected.' });
		return { wahooMsg: r.error ? `Sync failed: ${r.error}` : `Imported ${r.imported} ride${r.imported === 1 ? '' : 's'}.${r.notes.length ? ' ' + r.notes.join(' ') : ''}` };
	},
	wahooHistory: async () => {
		if (!wahooConfigured() || !(await loadTokens())) return fail(400, { wahooMsg: 'Connect Wahoo first.' });
		await startHistoryImport(db);
		return { wahooMsg: 'Importing all your past Wahoo rides in the background. About 90 rides an hour.' };
	},
	wahooDisconnect: async () => {
		await forgetTokens();
		return { wahooMsg: 'Wahoo disconnected.' };
	},
	testNotify: async () => {
		const [p] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
		if (!p?.notifyTarget) return fail(400, { notifyMsg: 'Pick a phone and save first.' });
		try {
			await sendTestNotification(p.notifyTarget);
			return { notifyMsg: 'Test sent — check your phone.' };
		} catch (e) {
			return fail(500, { notifyMsg: `Couldn’t send: ${(e as Error).message}` });
		}
	},
	save: async ({ request }) => {
		const f = await request.formData();

		const goal = oneOf(f.get('goal'), GOALS, 'strength') as Goal;
		const splitType = oneOf(f.get('splitType'), SPLITS, 'auto');
		const experience = oneOf(f.get('experience'), LEVELS, 'intermediate');
		const sessionsPerWeek = intIn(f.get('sessionsPerWeek'), 1, 7, 3);
		const timeBudgetMin = intIn(f.get('timeBudgetMin'), 10, 240, 60);
		const commitmentLabel = String(f.get('commitmentLabel') ?? 'Hockey').trim().slice(0, 40) || 'Hockey';
		// Optional numbers: blank → null (unknown), otherwise clamped to a sane range.
		const optInt = (name: string, min: number, max: number): number | null => {
			const raw = String(f.get(name) ?? '').trim();
			if (!raw) return null;
			const n = Math.round(Number(raw));
			return Number.isFinite(n) && n >= min && n <= max ? n : null;
		};
		const age = optInt('age', 10, 100);
		const restingHr = optInt('restingHr', 30, 120);
		const lthr = optInt('lthr', 100, 210);
		const ridesPerWeek = intIn(f.get('ridesPerWeek'), 0, 5, 2);
		const wahooPackage = (String(f.get('wahooPackage') ?? '').trim().match(/^[a-zA-Z0-9_.]{3,100}$/)?.[0]) ?? 'com.wahoofitness.fitness';
		// Only valid weekdays (0–6), de-duplicated.
		const days = [...new Set(f.getAll('commitmentDays').map((d) => Number(d)))].filter(
			(d) => Number.isInteger(d) && d >= 0 && d <= 6
		);

		// Upsert the single profile row.
		const [existing] = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
		const lthrChanged = lthr !== (existing?.lthr ?? null);
		const values = {
			currentGoal: goal,
			splitType,
			experience,
			sessionsPerWeek,
			timeBudgetMin,
			age,
			restingHr,
			lthr,
			// A hand-entered LTHR counts as tested today; clearing it falls back to the age estimate.
			...(lthrChanged ? { lthrTestedAt: lthr ? new Date().toISOString().slice(0, 10) : null } : {}),
			ridesPerWeek,
			wahooPackage,
			// Calendar + notifications (only written when the section was on the page).
			...(f.has('calendarSection')
				? {
						gamesCalendar: entityId(f.get('gamesCalendar')),
						gameMatch: String(f.get('gameMatch') ?? '').trim().slice(0, 60) || '^hockey',
						busyCalendars: JSON.stringify(
							f.getAll('busyCalendars').map((v) => entityId(v)).filter((v): v is string => Boolean(v))
						),
						weekdayWindowStart: hmToMin(f.get('weekdayWindowStart'), 1200),
						weekdayWindowEnd: hmToMin(f.get('weekdayWindowEnd'), 1320),
						weekendWindowStart: hmToMin(f.get('weekendWindowStart'), 780),
						weekendWindowEnd: hmToMin(f.get('weekendWindowEnd'), 1080),
						minBusyMinutes: intIn(f.get('minBusyMinutes'), 0, 240, 30)
					}
				: {}),
			// Plate calculator (only written when the section was on the page).
			...(f.has('platesSection')
				? {
						barWeight: (() => {
							const b = Number(String(f.get('barWeight') ?? '').replace(',', '.'));
							return Number.isFinite(b) && b >= 0 && b <= 100 ? b : 45;
						})(),
						plates: JSON.stringify(
							Object.fromEntries(
								PLATE_SIZES.map((w) => [String(w), intIn(f.get(`plate_${w}`), 0, 10, 0)]).filter(([, n]) => Number(n) > 0)
							)
						)
					}
				: {}),
			...(f.has('notifySection')
				? {
						notifyTarget: /^mobile_app_[a-z0-9_]+$/.test(String(f.get('notifyTarget') ?? '')) ? String(f.get('notifyTarget')) : null,
						notifyWeekday: hm(f.get('notifyWeekday'), '20:00'),
						notifyWeekend: hm(f.get('notifyWeekend'), '12:30'),
						shortCapMin: intIn(f.get('shortCapMin'), 10, 120, 30)
					}
				: {}),
			updatedAt: Date.now()
		};
		await db
			.insert(schema.profile)
			.values({ id: 1, ...values })
			.onConflictDoUpdate({ target: schema.profile.id, set: values });

		// Equipment: set availability per type (bodyweight always on).
		const selected = new Set(f.getAll('equipment').map(String));
		selected.add('bodyweight');
		for (const e of EQUIPMENT_TYPES) {
			const available = selected.has(e.type);
			const existing = await db.select().from(schema.equipment).where(eq(schema.equipment.type, e.type));
			if (existing.length > 0) {
				await db.update(schema.equipment).set({ available }).where(eq(schema.equipment.type, e.type));
			} else {
				await db
					.insert(schema.equipment)
					.values({ name: e.name, type: e.type, smallestIncrement: e.inc, available });
			}
		}

		// Replace recurring commitments with the chosen weekdays.
		await db.delete(schema.recurringCommitments);
		if (days.length > 0) {
			await db
				.insert(schema.recurringCommitments)
				.values(days.map((weekday) => ({ label: commitmentLabel, weekday })));
		}

		// First run → straight to Today; later edits stay here with a confirmation.
		if (!existing) throw redirect(303, '/');
		return { savedMsg: 'Settings saved.' };
	}
};
