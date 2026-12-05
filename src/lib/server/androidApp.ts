/**
 * The Android app (android-shell/) is installed by downloading it from the
 * coach itself: drop the built APK next to the database (on HA:
 * /share/coach/coach-android.apk) and it's served at /android.apk.
 */
import { DATABASE_URL } from '$app/env/private';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { databaseFilePath } from './backup.ts';

export function androidApkPath(): string | null {
	const db = databaseFilePath(DATABASE_URL ?? 'file:./data/coach.db');
	if (!db) return null;
	const p = join(dirname(db), 'coach-android.apk');
	return existsSync(p) ? p : null;
}
