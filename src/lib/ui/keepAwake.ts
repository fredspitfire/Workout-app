/**
 * Keep the screen on during a workout (owner-requested 2026-12-01).
 *
 * The Wake Lock API is the proper way, but browsers only offer it over HTTPS.
 * The coach is still on plain http at home, so the fallback plays a tiny silent
 * looping video, which Android Chrome treats as "media playing, keep the screen
 * on". Either way it needs a tap first (browsers refuse without one), so call
 * `keepAwake()` from a tap handler; it's safe to call repeatedly.
 */
import { WEBM, MP4 } from './nosleepMedia';

let lock: WakeLockSentinel | null = null;
let video: HTMLVideoElement | null = null;
let wanted = false;

function fallbackVideo(): HTMLVideoElement {
	if (video) return video;
	const v = document.createElement('video');
	v.setAttribute('playsinline', '');
	v.setAttribute('muted', '');
	v.muted = true;
	v.loop = true;
	v.setAttribute('aria-hidden', 'true');
	v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0';
	for (const [type, src] of [
		['video/webm', WEBM],
		['video/mp4', MP4]
	]) {
		const s = document.createElement('source');
		s.type = type;
		s.src = src;
		v.appendChild(s);
	}
	document.body.appendChild(v);
	return (video = v);
}

async function acquire(): Promise<void> {
	if (!wanted || document.visibilityState !== 'visible') return;
	if ('wakeLock' in navigator) {
		if (lock && !lock.released) return;
		try {
			lock = await navigator.wakeLock.request('screen');
			return;
		} catch {
			/* not allowed right now: fall through to the video */
		}
	}
	const v = fallbackVideo();
	if (v.paused) await v.play().catch(() => {});
}

const onVisible = () => void acquire();

/** Start keeping the screen on (call from a tap). */
export function keepAwake(): void {
	if (!wanted) {
		wanted = true;
		document.addEventListener('visibilitychange', onVisible);
	}
	void acquire();
}

/** Let the screen sleep again (leaving the workout). */
export function letSleep(): void {
	wanted = false;
	document.removeEventListener('visibilitychange', onVisible);
	lock?.release().catch(() => {});
	lock = null;
	video?.pause();
	video?.remove();
	video = null;
}
