<script lang="ts">
	import { onDestroy } from 'svelte';
	import { enhance } from '$app/forms';
	import AppBar from '$lib/ui/AppBar.svelte';
	import Icon from '$lib/ui/Icon.svelte';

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
	/** Which zone colour a step floods the screen with (Wahoo's palette). */
	const zoneOf = (s: (typeof steps)[number] | undefined) =>
		!s ? 1 : s.type === 'work' ? 5 : s.type === 'test' ? 4 : s.type === 'steady' ? 2 : 1;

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

<svelte:head><title>Ride timer · Coach</title></svelte:head>

{#if phase === 'running' || phase === 'paused'}
	<div class="flood z{zoneOf(cur)}" class:paused={phase === 'paused'}>
		<header class="flood-bar">
			<span class="title-m">{data.rx.title}</span>
			<span class="title-m num">{mmss(elapsed)} / {mmss(total)}</span>
		</header>
		<section class="now" aria-live="polite">
			<p class="steplabel">{cur.label}</p>
			<p class="clock num">{mmss(remaining)}</p>
			<p class="tgt num">{target(cur)}{target(cur) ? ' · ' : ''}RPE {cur.rpe}</p>
			{#if next}
				<p class="next"><span class="zchip onflood z{zoneOf(next)}">Z{zoneOf(next)}</span>Next: {next.label} · {mmss(next.seconds)}</p>
			{/if}
		</section>
		<div class="bar" aria-hidden="true"><div style="width: {Math.min(100, (doneSoFar / total) * 100)}%"></div></div>
		<div class="controls">
			<button class="ctl" onclick={finish} aria-label="End ride"><Icon name="stop" size={28} /></button>
			{#if phase === 'running'}
				<button class="ctl main" onclick={pause} aria-label="Pause"><Icon name="pause" size={40} /></button>
			{:else}
				<button class="ctl main" onclick={resume} aria-label="Resume"><Icon name="play" size={40} /></button>
			{/if}
			<button class="ctl" onclick={skip} aria-label="Skip step"><Icon name="skip" size={28} /></button>
		</div>
		{#if wakeOk === false}
			<p class="wake body-s">The screen may sleep on this connection. Set the screen timeout to 30 min while riding.</p>
		{/if}
	</div>
{:else}
	<AppBar title={data.rx.title} subtitle="{data.rx.minutes} min" nav="/" navIcon="close" navLabel="Close ride" />
{/if}

<form method="POST" action="?/start" use:enhance bind:this={startForm} hidden>
	<input type="hidden" name="sessionId" value={data.session.id} />
</form>

<main>
	{#if phase === 'ready'}
		<div class="totalfig">
			<p class="display-m num">{mmss(total)}</p>
			<p class="body-m variant">{steps.length} step{steps.length === 1 ? '' : 's'} · {data.rx.targetLabel}</p>
		</div>
		<ol class="plan">
			{#each steps as s}
				<li>
					<span class="zchip z{zoneOf(s)}">Z{zoneOf(s)}</span>
					<span class="pl-text">
						<span class="title-m">{s.label}</span>
						<span class="body-m variant num">{mmss(s.seconds)}{target(s) ? ` · ${target(s)}` : ''} · RPE {s.rpe}</span>
					</span>
				</li>
			{/each}
		</ol>
		<p class="body-m variant">Put on the strap and start recording in the Wahoo app, then start the timer here. It beeps, buzzes and calls out each change.</p>
		<div class="go">
			<a class="btn outlined large block with-icon" href={wahooHref}><Icon name="open" size={20} />1 · Start recording in Wahoo</a>
			<button class="btn filled large block with-icon gobtn" onclick={start}><Icon name="play" />2 · Start the timer</button>
		</div>
	{:else if phase === 'done'}
		<section class="donecard">
			{#if data.session.status === 'completed' && !form}
				<p class="title-l center"><Icon name="check_circle" size={28} />This ride is done</p>
			{:else if form?.saved}
				<p class="title-l center"><Icon name="check_circle" size={28} />Saved</p>
				<p class="body-l center">{form.msg}</p>
			{:else}
				<h2 class="headline-s">How hard was that?</h2>
				<div class="rpe" role="radiogroup" aria-label="Effort, 1 to 10">
					{#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as r}
						<button class="chip rpe-chip num" class:selected={rpe === r} role="radio" aria-checked={rpe === r} onclick={() => (rpe = r)}>{r}</button>
					{/each}
				</div>
				<p class="body-s variant">1 very easy · 4 steady Zone 2 · 8–9 hard intervals · 10 all-out</p>
				<form method="POST" action="?/finish" use:enhance class="savef">
					<input type="hidden" name="sessionId" value={data.session.id} />
					<input type="hidden" name="rpe" value={rpe ?? ''} />
					<input type="hidden" name="phaseLog" value={JSON.stringify(log)} />
					<input type="hidden" name="elapsedS" value={elapsed} />
					<input type="hidden" name="completedAll" value={completedAll ? '1' : '0'} />
					<button class="btn filled large block" type="submit" disabled={!rpe}>Save · Wahoo has the recording</button>
					<button class="btn text block" type="submit" name="saveNow" value="1" disabled={!rpe}>Save without Wahoo data</button>
				</form>
				{#if form?.msg}<p class="body-m">{form.msg}</p>{/if}
			{/if}
			<a class="btn tonal block" href="/">Back to Today</a>
		</section>
	{/if}
</main>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: 8px var(--gutter) 24px;
		min-height: calc(100dvh - 72px - env(safe-area-inset-top));
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	.plan {
		list-style: none;
		margin: 0;
		padding: 16px;
		display: flex;
		flex-direction: column;
		gap: 14px;
		border-radius: var(--shape-lg);
		background: var(--c-card);
	}
	.plan li {
		display: flex;
		gap: 14px;
		align-items: center;
	}
	.pl-text {
		display: flex;
		flex-direction: column;
	}
	.zchip {
		display: inline-grid;
		place-items: center;
		flex: 0 0 auto;
		width: 44px;
		height: 30px;
		border-radius: var(--shape-full);
		color: var(--on-zone);
		font-size: 14px;
		font-weight: 500;
	}
	.zchip.onflood {
		box-shadow: 0 0 0 2px var(--on-zone);
	}
	.zchip.z1,
	.flood.z1 {
		background: var(--zone-1);
	}
	.zchip.z2,
	.flood.z2 {
		background: var(--zone-2);
	}
	.zchip.z4,
	.flood.z4 {
		background: var(--zone-4);
	}
	.zchip.z5,
	.flood.z5 {
		background: var(--zone-5);
	}
	.go {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-top: auto;
		padding-bottom: 8px;
	}
	.totalfig {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 4px 4px 0;
	}
	.totalfig .display-m {
		color: var(--c-metric);
	}
	.gobtn {
		min-height: 64px;
		font-size: 18px;
	}

	/* running: the whole screen is the target zone */
	.flood {
		position: fixed;
		inset: 0;
		z-index: 50;
		display: flex;
		flex-direction: column;
		color: var(--on-zone);
		padding: calc(env(safe-area-inset-top) + 12px) 20px calc(env(safe-area-inset-bottom) + 24px);
		transition: background-color 0.6s var(--ease-std);
	}
	.flood.paused {
		filter: saturate(0.35);
	}
	.flood-bar {
		display: flex;
		justify-content: space-between;
		opacity: 0.85;
	}
	.now {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 8px;
	}
	.steplabel {
		font-size: 32px;
		line-height: 40px;
		font-weight: 600;
	}
	.clock {
		font-size: min(34vw, 168px);
		line-height: 1;
		font-weight: 600;
		letter-spacing: -0.01em;
		font-variation-settings: 'wdth' 110;
	}
	.tgt {
		font-size: min(7vw, 30px);
		line-height: 1.2;
		font-weight: 600;
		white-space: nowrap;
	}
	.next {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-top: 20px;
		font-size: 24px;
		line-height: 32px;
		font-weight: 500;
	}
	.bar {
		height: 8px;
		border-radius: var(--shape-full);
		background: rgb(0 0 0 / 0.16);
		overflow: hidden;
	}
	.bar div {
		height: 100%;
		border-radius: inherit;
		background: var(--on-zone);
		transition: width 0.25s linear;
	}
	.controls {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 28px;
		margin-top: 28px;
	}
	.ctl {
		position: relative;
		display: grid;
		place-items: center;
		width: 72px;
		height: 72px;
		border: none;
		border-radius: var(--shape-full);
		background: rgb(0 0 0 / 0.14);
		color: var(--on-zone);
		cursor: pointer;
	}
	.ctl.main {
		width: 104px;
		height: 104px;
		border-radius: var(--shape-xl);
		background: var(--on-zone);
		color: #fff;
	}
	.ctl:active {
		transform: scale(0.96);
	}
	.wake {
		margin-top: 16px;
		text-align: center;
		opacity: 0.8;
	}

	/* done */
	.donecard {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: 20px;
		border-radius: var(--shape-lg);
		background: var(--c-card);
	}
	.center {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		text-align: center;
	}
	.rpe {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 8px;
	}
	.rpe-chip {
		justify-content: center;
		min-height: 52px;
		padding: 0;
		font-size: 18px;
	}
	.rpe-chip.selected {
		padding-left: 0;
	}
	.savef {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
</style>
