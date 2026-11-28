<script lang="ts">
	import { onDestroy } from 'svelte';
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	// Snapshot the prescription once: the timer must not change under the rider.
	const steps = [...data.rx.steps];
	const total = steps.reduce((s, x) => s + x.seconds, 0);

	type LogEntry = { type: string; label: string; startedAt: number; seconds: number };

	let phase = $state<'ready' | 'running' | 'paused' | 'done'>(data.session.status === 'completed' ? 'done' : 'ready');
	let index = $state(0);
	let stepStart = $state(0); // ms timestamp the current step started (shifted on resume)
	let pausedAt = $state(0);
	let now = $state(Date.now());
	let rideStart = $state(0);
	let pausedTotal = $state(0);
	let log: LogEntry[] = [];
	let rpe = $state<number | null>(data.session.rpe ?? null);
	let wakeOk = $state<boolean | null>(null);
	let wake: { release: () => Promise<void> } | null = null;
	let timer: ReturnType<typeof setInterval> | undefined;

	const cur = $derived(steps[index]);
	const next = $derived(steps[index + 1]);
	const remaining = $derived(cur ? Math.max(0, cur.seconds - Math.floor((now - stepStart) / 1000)) : 0);
	const elapsed = $derived(rideStart ? Math.floor((now - rideStart - pausedTotal) / 1000) : 0);
	const doneSoFar = $derived(steps.slice(0, index).reduce((s, x) => s + x.seconds, 0) + (cur ? cur.seconds - remaining : 0));

	const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	const target = (s: (typeof steps)[number]) =>
		s.hrLow && s.hrHigh ? `HR ${s.hrLow}–${s.hrHigh}` : s.hrLow ? `HR ${s.hrLow}+` : s.hrHigh ? `HR under ${s.hrHigh + 1}` : '';

	// ---- cues: beep + vibrate + voice
	let audio: AudioContext | null = null;
	function beep(freq = 880, ms = 160) {
		try {
			audio ??= new AudioContext();
			const o = audio.createOscillator();
			const g = audio.createGain();
			o.frequency.value = freq;
			g.gain.value = 0.15;
			o.connect(g).connect(audio.destination);
			o.start();
			o.stop(audio.currentTime + ms / 1000);
		} catch {
			/* no audio */
		}
	}
	function say(text: string) {
		try {
			speechSynthesis.cancel();
			speechSynthesis.speak(new SpeechSynthesisUtterance(text));
		} catch {
			/* no speech */
		}
	}
	function cueStep(s: (typeof steps)[number]) {
		beep(s.type === 'work' || s.type === 'test' ? 1046 : 660, 300);
		navigator.vibrate?.(s.type === 'work' ? [200, 100, 200] : 200);
		const mins = s.seconds >= 60 && s.seconds % 60 === 0 ? `${s.seconds / 60} minute${s.seconds === 60 ? '' : 's'}` : `${s.seconds} seconds`;
		say(`${s.label.replace(/\d+\/\d+/, '')}. ${mins}.`);
	}

	async function keepAwake() {
		try {
			const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
			if (!wl) {
				wakeOk = false;
				return;
			}
			wake = await wl.request('screen');
			wakeOk = true;
		} catch {
			wakeOk = false;
		}
	}
	function onVisibility() {
		if (document.visibilityState === 'visible' && phase === 'running') keepAwake();
	}

	function tick() {
		now = Date.now();
		if (phase !== 'running' || !cur) return;
		const left = cur.seconds - Math.floor((now - stepStart) / 1000);
		if (left <= 3 && left > 0 && !beeped.has(`${index}:${left}`)) {
			beeped.add(`${index}:${left}`);
			beep(440, 90);
		}
		if (left <= 0) advance();
	}
	const beeped = new Set<string>();

	function advance() {
		log.push({ type: cur.type, label: cur.label, startedAt: stepStart, seconds: Math.round((Date.now() - stepStart) / 1000) });
		if (index >= steps.length - 1) {
			finish();
			return;
		}
		index += 1;
		stepStart = Date.now();
		cueStep(steps[index]);
	}

	let startForm: HTMLFormElement;
	function start() {
		phase = 'running';
		rideStart = Date.now();
		stepStart = rideStart;
		now = rideStart;
		keepAwake();
		cueStep(steps[0]);
		timer = setInterval(tick, 250);
		document.addEventListener('visibilitychange', onVisibility);
		startForm?.requestSubmit(); // freeze the prescription server-side
	}
	function pause() {
		phase = 'paused';
		pausedAt = Date.now();
	}
	function resume() {
		const gap = Date.now() - pausedAt;
		stepStart += gap;
		pausedTotal += gap;
		phase = 'running';
	}
	function skip() {
		if (phase === 'running' || phase === 'paused') {
			if (phase === 'paused') resume();
			advance();
		}
	}
	function finish() {
		if (timer) clearInterval(timer);
		phase = 'done';
		wake?.release().catch(() => {});
		beep(1318, 400);
		navigator.vibrate?.([300, 100, 300]);
		say('Ride done. Nice work.');
	}

	const completedAll = $derived(log.filter((l) => l.type === 'work').length >= steps.filter((s) => s.type === 'work').length);

	onDestroy(() => {
		if (timer) clearInterval(timer);
		wake?.release().catch(() => {});
		if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
	});

	const wahooHref = `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${data.wahooPackage};S.browser_fallback_url=${encodeURIComponent(
		`https://play.google.com/store/apps/details?id=${data.wahooPackage}`
	)};end`;
</script>

<main class:work={phase === 'running' && (cur?.type === 'work' || cur?.type === 'test')}>
	<header>
		<a class="back" href="/">‹ Today</a>
		<span class="title">{data.rx.title} · {data.rx.minutes} min</span>
	</header>

	<form method="POST" action="?/start" use:enhance bind:this={startForm} hidden>
		<input type="hidden" name="sessionId" value={data.session.id} />
	</form>

	{#if phase === 'ready'}
		<section class="card">
			<p class="lead">Put on the strap, start recording in the Wahoo app, then start the timer here.</p>
			<ol class="plan">
				{#each steps as s}
					<li><b>{s.label}</b> · {mmss(s.seconds)} <span>{target(s)} · RPE {s.rpe}</span></li>
				{/each}
			</ol>
		</section>
		<a class="btn wahoo" href={wahooHref}>1 · Open Wahoo and start recording</a>
		<button class="btn primary" onclick={start}>2 · Start the timer</button>
	{:else if phase === 'running' || phase === 'paused'}
		<section class="now">
			<p class="steplabel">{cur.label}</p>
			<p class="clock">{mmss(remaining)}</p>
			<p class="tgt">{target(cur)}{target(cur) ? ' · ' : ''}RPE {cur.rpe}</p>
			{#if next}<p class="next">Next: {next.label} · {mmss(next.seconds)}</p>{/if}
			<div class="bar"><div style="width: {Math.min(100, (doneSoFar / total) * 100)}%"></div></div>
			<p class="elapsed">{mmss(elapsed)} of {mmss(total)}</p>
		</section>
		<div class="controls">
			{#if phase === 'running'}<button class="btn" onclick={pause}>Pause</button>{:else}<button class="btn primary" onclick={resume}>Resume</button>{/if}
			<button class="btn" onclick={skip}>Skip step</button>
			<button class="btn danger" onclick={finish}>End ride</button>
		</div>
		{#if wakeOk === false}
			<p class="hint">This connection can’t keep the screen awake on its own, so set your screen timeout to 30 min while riding.</p>
		{/if}
	{:else}
		<section class="card">
			{#if data.session.status === 'completed' && !form}
				<p class="lead">This ride is done ✓</p>
			{:else if form?.saved}
				<p class="lead">{form.msg}</p>
			{:else}
				<p class="lead">How hard was that?</p>
				<div class="rpe">
					{#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as r}
						<button class:on={rpe === r} onclick={() => (rpe = r)}>{r}</button>
					{/each}
				</div>
				<p class="hint">1 = very easy · 4 = steady Zone 2 · 8–9 = hard intervals · 10 = all-out</p>
				<form method="POST" action="?/finish" use:enhance>
					<input type="hidden" name="sessionId" value={data.session.id} />
					<input type="hidden" name="rpe" value={rpe ?? ''} />
					<input type="hidden" name="phaseLog" value={JSON.stringify(log)} />
					<input type="hidden" name="elapsedS" value={elapsed} />
					<input type="hidden" name="completedAll" value={completedAll ? '1' : '0'} />
					<button class="btn primary" type="submit" disabled={!rpe}>Save — Wahoo has the recording</button>
					<button class="btn" type="submit" name="saveNow" value="1" disabled={!rpe}>Save without Wahoo data</button>
				</form>
				{#if form?.msg}<p class="msg">{form.msg}</p>{/if}
			{/if}
			<a class="muted-link" href="/">Back to Today</a>
		</section>
	{/if}
</main>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: 16px 16px 40px;
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-height: 100dvh;
		transition: background 0.3s;
	}
	main.work {
		background: color-mix(in srgb, var(--danger) 14%, var(--bg));
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 10px;
	}
	.back {
		color: var(--accent-2);
		text-decoration: none;
	}
	.title {
		color: var(--muted);
		font-size: 13px;
	}
	.card {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: 16px;
	}
	.lead {
		margin: 0 0 12px;
		line-height: 1.5;
	}
	.plan {
		margin: 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 14px;
	}
	.plan span {
		display: block;
		color: var(--muted);
		font-size: 12px;
	}
	.btn {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 56px;
		width: 100%;
		border-radius: 12px;
		font-size: 17px;
		font-weight: 600;
		text-decoration: none;
		color: var(--text);
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.btn.primary {
		background: var(--accent);
		border-color: var(--accent);
		color: white;
	}
	.btn.danger {
		border-color: var(--danger);
		color: var(--danger);
	}
	.btn:disabled {
		opacity: 0.5;
	}
	.wahoo {
		border-color: var(--accent);
	}
	.now {
		text-align: center;
		padding: 24px 8px;
	}
	.steplabel {
		margin: 0;
		font-size: 22px;
		font-weight: 700;
	}
	.clock {
		margin: 8px 0;
		font-size: 96px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		line-height: 1;
	}
	.tgt {
		margin: 0;
		font-size: 22px;
		color: var(--accent-2);
		font-weight: 600;
	}
	.next {
		color: var(--muted);
		margin: 16px 0 0;
	}
	.bar {
		height: 8px;
		background: var(--surface-2);
		border-radius: 999px;
		overflow: hidden;
		margin-top: 18px;
	}
	.bar div {
		height: 100%;
		background: var(--accent);
	}
	.elapsed {
		color: var(--muted);
		font-size: 13px;
	}
	.controls {
		display: grid;
		grid-template-columns: 1fr 1fr 1fr;
		gap: 8px;
	}
	.controls .btn {
		font-size: 15px;
	}
	.rpe {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 8px;
	}
	.rpe button {
		min-height: 52px;
		font-size: 18px;
		font-weight: 700;
	}
	.rpe button.on {
		background: var(--accent);
		border-color: var(--accent);
		color: white;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 12px;
	}
	.hint {
		color: var(--muted);
		font-size: 13px;
	}
	.msg {
		color: var(--accent-2);
	}
	.muted-link {
		display: block;
		text-align: center;
		margin-top: 14px;
		font-size: 13px;
		color: var(--accent-2);
	}
</style>
