/**
 * The Android app (android-shell/) is installed by downloading it from the
 * coach itself: drop the built APK next to the database (on HA:
 * /share/coach/coach-android.apk) and it's served at /android.apk.
 */
import { env } from '$env/dynamic/private';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { databaseFilePath } from './backup.ts';

export function androidApkPath(): string | null {
	const db = databaseFilePath(env.DATABASE_URL ?? 'file:./data/coach.db');
	if (!db) return null;
	const p = join(dirname(db), 'coach-android.apk');
	return existsSync(p) ? p : null;
}
