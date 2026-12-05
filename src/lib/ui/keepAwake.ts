/**
 * Keep the screen on during a workout (owner-requested 2026-12-01).
 *
 * The Wake Lock API is the proper way, but browsers only offer it over HTTPS
 * (or on an origin the phone's Chrome is told to trust). On plain http the
 * fallback plays a silent looping video, which Chrome treats as "video playing,
 * keep the screen on", but only for a muted video it considers on screen and
 * big enough: a 1-pixel one doesn't count. So it covers the viewport, fully
 * transparent, behind everything, and ignores taps.
 * Either way it needs a tap first (browsers refuse without one), so call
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
	v.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:cover;opacity:0;pointer-events:none;z-index:-1';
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

/** How the screen is being kept on: the real lock, the video fallback, or not at all. */
export type AwakeMode = 'lock' | 'video' | 'none';

async function acquire(): Promise<AwakeMode> {
	if (!wanted || document.visibilityState !== 'visible') return 'none';
	if ('wakeLock' in navigator) {
		if (lock && !lock.released) return 'lock';
		try {
			lock = await navigator.wakeLock.request('screen');
			return 'lock';
		} catch {
			/* not allowed right now: fall through to the video */
		}
	}
	const v = fallbackVideo();
	if (v.paused) await v.play().catch(() => {});
	return v.paused ? 'none' : 'video';
}

const onVisible = () => void acquire();

/** Start keeping the screen on (call from a tap). */
export function keepAwake(): Promise<AwakeMode> {
	if (!wanted) {
		wanted = true;
		document.addEventListener('visibilitychange', onVisible);
	}
	return acquire();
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
