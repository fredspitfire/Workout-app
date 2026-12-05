/**
 * Rest-over alert inside the Android app (android-shell/): a scheduled local
 * notification, so the phone buzzes when the rest ends even if it's locked or
 * you're in another app (a web page's timers stop in the background). In a
 * plain browser these do nothing; the page itself buzzes when it's on screen.
 */
import { Capacitor } from '@capacitor/core';

const REST_ID = 4242;
const CHANNEL = 'rest';
let ready: Promise<boolean> | null = null;

export const inApp = () => Capacitor.isNativePlatform();

const plugin = async () => (await import('@capacitor/local-notifications')).LocalNotifications;

async function prepare(): Promise<boolean> {
	const ln = await plugin();
	let perm = await ln.checkPermissions();
	if (perm.display !== 'granted') perm = await ln.requestPermissions();
	if (perm.display !== 'granted') return false;
	await ln.createChannel({
		id: CHANNEL,
		name: 'Rest timer',
		description: 'Buzzes when your rest between sets is over',
		importance: 5,
		visibility: 1,
		vibration: true
	});
	return true;
}

/** Buzz in `seconds` with `body` (replaces any pending rest alert). */
export async function restAlertIn(seconds: number, body: string): Promise<void> {
	if (!inApp() || seconds <= 0) return;
	try {
		ready ??= prepare().catch(() => false);
		if (!(await ready)) return;
		const ln = await plugin();
		await ln.cancel({ notifications: [{ id: REST_ID }] });
		await ln.removeAllDeliveredNotifications();
		await ln.schedule({
			notifications: [
				{
					id: REST_ID,
					channelId: CHANNEL,
					title: 'Rest over',
					body,
					smallIcon: 'ic_stat_coach',
					autoCancel: true,
					schedule: { at: new Date(Date.now() + seconds * 1000), allowWhileIdle: true }
				}
			]
		});
	} catch (e) {
		console.warn('[rest alert]', e);
	}
}

/** Drop the pending rest alert (rest skipped, workout closed). */
export async function cancelRestAlert(): Promise<void> {
	if (!inApp()) return;
	try {
		const ln = await plugin();
		await ln.cancel({ notifications: [{ id: REST_ID }] });
	} catch {
		/* nothing scheduled */
	}
}
