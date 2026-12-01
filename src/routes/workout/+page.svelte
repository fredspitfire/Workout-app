<script lang="ts">
	import { onDestroy } from 'svelte';
	import { enhance } from '$app/forms';
	import { generateRamp, nextRampWeight, intraSessionAdjust, planWarmups, BARBELL_LB } from '$lib/engine';
	import AppBar from '$lib/ui/AppBar.svelte';
	import Icon from '$lib/ui/Icon.svelte';
	import Sheet from '$lib/ui/Sheet.svelte';
	import { beats, addToBests, e1rm, fmtLb, type PrKind, fmt1rm } from '$lib/progress';
	import { loadBar, loadPin, parsePlates, fmtPlate } from '$lib/plates';
	import { afterSet } from '$lib/supersets';
	import type { SubmitFunction } from '@sveltejs/kit';

	let finishSheet = $state<Sheet>();

	let { data, form } = $props();
	const exercises = data.exercises;
	const n = exercises.length;

	const plans = exercises.map((ex) =>
		ex.type === 'ramp'
			? generateRamp(ex.topWeight, ex.repMax, ex.sets, ex.perSetIncrement ?? ex.increment, ex.increment)
			: null
	);
	const totalSets = exercises.map((ex, i) => (ex.type === 'ramp' ? plans[i]!.sets.length : ex.sets));

	// Plate calculator: what goes on each side of the bar for the weight entered.
	const plates = parsePlates(data.profile.plates);
	const barWeight = data.profile.barWeight ?? 45;

	// Supersets / circuits: exercises sharing a group number go in rounds.
	let groups = $state(exercises.map((e) => e.supersetGroup));
	const letterOf = $derived.by(() => {
		const m = new Map<number, string>();
		for (const g of groups) if (g !== null && !m.has(g)) m.set(g, String.fromCharCode(65 + m.size));
		return m;
	});
	const membersOf = (g: number | null) => (g === null ? [] : groups.map((x, k) => (x === g ? k : -1)).filter((k) => k >= 0));
	const roundRest = (g: number) => Math.max(...membersOf(g).map((k) => exercises[k].restSeconds ?? 120));
	let groupSheet = $state<Sheet>();
	let groupError = $state('');
	const submitGroup: SubmitFunction = ({ formData, action }) => {
		groupError = '';
		return async ({ result }) => {
			if (result.type !== 'success') {
				groupError = result.type === 'failure' ? String(result.data?.error ?? 'Couldn’t save that.') : 'Couldn’t save that.';
				return;
			}
			if (action.search.includes('ungroup')) {
				const g = groups[view];
				groups = groups.map((x) => (x === g ? null : x));
			} else {
				const ids = formData.getAll('plannedId').map(Number);
				const g = Number(result.data?.group);
				let next = groups.map((x, k) => (ids.includes(exercises[k].plannedId) ? g : x));
				// A group left with one member is no group.
				next = next.map((x) => (x !== null && next.filter((y) => y === x).length < 2 ? null : x));
				groups = next;
			}
			groupSheet?.close();
		};
	};

	// Engine warm-ups (barbell lifts only). Ticked here for guidance; never logged.
	const warmups = planWarmups(exercises);
	let warmDone = $state(warmups.map((w) => w.map(() => false)));
	function toggleWarm(i: number, k: number) {
		warmDone[i][k] = !warmDone[i][k];
		if (warmDone[i][k]) navigator.vibrate?.(15);
	}

	let log = $state(
		exercises.map((ex) => ({
			done: [] as { weight: number; reps: number; pr?: PrKind[] }[],
			complete: false,
			straightWeight: ex.topWeight,
			/** the latest record beaten on this lift, in words */
			prMsg: ''
		}))
	);

	// Which exercise is on screen (one at a time). Starts on the first to do.
	let view = $state(0);
	const allDone = $derived(log.every((l) => l.complete));

	// Horizontal slide state (live finger-follow + slide-in on change).
	let dragX = $state(0);
	let dragging = $state(false);

	function goTo(i: number) {
		if (i < 0 || i >= n || i === view) {
			dragX = 0;
			return;
		}
		const dir = i > view ? 1 : -1;
		view = i;
		dragX = dir * 360; // new card starts off-screen, then slides to centre
		requestAnimationFrame(() => requestAnimationFrame(() => (dragX = 0)));
	}

	function suggestedWeight(i: number): number {
		const ex = exercises[i];
		if (ex.type === 'ramp') return nextRampWeight(plans[i]!, log[i].done) ?? plans[i]!.topWeight;
		return log[i].straightWeight;
	}

	let inputWeight = $state(n ? suggestedWeight(0) : 0); // real values in the server render too (no "0" flash)
	let inputReps = $state(n ? exercises[0].repMax : 0);
	$effect(() => {
		const i = view;
		log[i].done.length; // re-run after each logged set
		inputWeight = suggestedWeight(i);
		inputReps = exercises[i].repMax;
	});

	// Rest timer (engine-prescribed seconds).
	let rest = $state(0);
	let restTimer: ReturnType<typeof setInterval> | undefined;
	function startRest(seconds: number) {
		clearInterval(restTimer);
		rest = seconds;
		restTimer = setInterval(() => {
			rest = Math.max(0, rest - 1);
			if (rest === 0) clearInterval(restTimer);
		}, 1000);
	}
	function skipRest() {
		clearInterval(restTimer);
		rest = 0;
	}
	onDestroy(() => clearInterval(restTimer));
	const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

	// Previous-sessions history for the current exercise.
	let showHistory = $state(false);
	function dayName(date: string) {
		return new Date(date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	}
	const histCompact = (sets: { weight: number; reps: number }[]) =>
		sets.map((s) => `${s.weight}×${s.reps}`).join(', ');

	function logSet() {
		const i = view;
		const ex = exercises[i];
		const w = Number(inputWeight);
		const r = Number(inputReps);
		if (!Number.isFinite(w) || !Number.isFinite(r) || r < 0) return;

		// Live PR check: all-time bests before today, plus the sets already done today.
		const base = data.bests[ex.exerciseId];
		const before = base ? log[i].done.reduce(addToBests, base) : null;
		const pr = beats(before, { weight: w, reps: r });
		log[i].done = [...log[i].done, { weight: w, reps: r, pr }];
		if (pr.length && before) {
			log[i].prMsg = pr
				.map((k) =>
					k === 'e1rm'
						? `est. 1RM ${fmt1rm(e1rm(w, r))} lb, was ${fmt1rm(before.e1rm)}`
						: k === 'weight'
							? `heaviest ${fmtLb(w)} lb, was ${fmtLb(before.weight)}`
							: `${r} reps, was ${before.reps}`
				)
				.join(' · ');
			navigator.vibrate?.([30, 60, 30]);
		} else navigator.vibrate?.(25); // haptic tick, like a native stepper
		if (ex.type === 'straight') {
			const adj = intraSessionAdjust(log[i].straightWeight, log[i].done, { min: ex.repMin, max: ex.repMax }, { increment: ex.increment, stallLimit: 2 });
			if (adj !== null) log[i].straightWeight = adj;
		}
		if (log[i].done.length >= totalSets[i]) log[i].complete = true;
		// Where next: in a superset, straight on to the next exercise and rest
		// after the round; otherwise rest, and move on once this one is done.
		const { go, rest } = afterSet(groups, log.map((l) => l.complete), i);
		const g = groups[i];
		if (rest) startRest(g !== null ? roundRest(g) : (ex.restSeconds ?? 120));
		else skipRest();
		if (go !== null) setTimeout(() => goTo(go), rest ? 350 : 250);
	}

	function adjustReps(d: number) {
		inputReps = Math.max(0, Number(inputReps) + d);
	}
	function adjustWeight(d: number) {
		inputWeight = Math.max(0, Number(inputWeight) + d);
	}

	// Swipe between exercises — card follows the finger, then snaps/slides.
	let startX = 0;
	function onTouchStart(e: TouchEvent) {
		startX = e.changedTouches[0].clientX;
		dragging = true;
	}
	function onTouchMove(e: TouchEvent) {
		if (dragging) dragX = e.changedTouches[0].clientX - startX;
	}
	function onTouchEnd() {
		dragging = false;
		const dx = dragX;
		if (dx < -60) goTo(view + 1);
		else if (dx > 60) goTo(view - 1);
		else dragX = 0; // not far enough — snap back
	}

	const payload = $derived(
		JSON.stringify({
			sessionId: data.session.id,
			date: data.session.date,
			exercises: exercises.map((ex, i) => ({ exerciseId: ex.exerciseId, repTarget: ex.repMax, sets: log[i].done }))
		})
	);

	const ex = $derived(exercises[view]);
	const st = $derived(log[view]);
	// Barbell: plates on each side. Cable (plate-loaded): every plate on the one pin.
	const onPin = $derived(ex.equipmentType === 'cable');
	const base = $derived(onPin ? 0 : barWeight);
	const loading = $derived(
		ex.equipmentType === 'barbell'
			? loadBar(Number(inputWeight), barWeight, plates)
			: onPin && Number(inputWeight) > 0
				? loadPin(Number(inputWeight), plates)
				: null
	);
	const myGroup = $derived(groups[view]);
	const myMembers = $derived(membersOf(myGroup));
</script>

<svelte:head><title>{data.session.template ?? 'Workout'} · Coach</title></svelte:head>

<AppBar title={data.session.template ?? 'Workout'} subtitle="Exercise {view + 1} of {n}" nav="/" navIcon="close" navLabel="Close workout" />

<main>
	<div class="progress" role="tablist" aria-label="Exercises">
		{#each exercises as e, i}
			<button
				class="seg"
				class:active={i === view}
				class:done={log[i].complete}
				class:linked={groups[i] !== null && groups[i] === groups[i + 1]}
				role="tab"
				aria-selected={i === view}
				aria-label={`${e.name}${log[i].complete ? ', done' : ''}`}
				onclick={() => goTo(i)}
			></button>
		{/each}
	</div>

	{#each data.notes as note}<p class="adjnote body-m"><Icon name="info" size={20} />{note}</p>{/each}

	<section
		class="excard"
		style="transform: translateX({dragX}px); transition: {dragging ? 'none' : 'transform 0.3s var(--ease-emph-decel)'};"
		ontouchstart={onTouchStart}
		ontouchmove={onTouchMove}
		ontouchend={onTouchEnd}
	>
		<div class="ex-head">
			{#if myGroup !== null}
				<p class="label-l grouptag"><Icon name="link" size={18} />{myMembers.length > 2 ? 'Circuit' : 'Superset'} {letterOf.get(myGroup)} · {myMembers.indexOf(view) + 1} of {myMembers.length}</p>
			{/if}
			<h2 class="headline-s">{ex.name}</h2>
			<p class="body-m variant">
				{#if ex.type === 'ramp'}Ramp to a top set of {ex.repMax}{:else}{ex.sets} × {ex.repMin}–{ex.repMax}{/if} · rest {fmt(ex.restSeconds)}
			</p>
		</div>

		{#if warmups[view].length && st.done.length === 0}
			<div class="warmup">
				<p class="label-l">Warm-up <span class="variant">· tap as you go, not logged</span></p>
				<div class="wchips">
					{#each warmups[view] as w, k}
						<button
							type="button"
							class="chip wchip num"
							class:selected={warmDone[view][k]}
							aria-pressed={warmDone[view][k]}
							onclick={() => toggleWarm(view, k)}
						>
							<span class="chip-check"><Icon name="check" size={18} /></span>{w.weight === BARBELL_LB ? 'Bar' : w.weight} × {w.reps}
						</button>
					{/each}
				</div>
			</div>
		{/if}

		{#if st.done.length > 0}
			<div class="logged">
				{#each st.done as s, k}
					<span class="setchip num" class:miss={s.reps < ex.repMin}><span class="label-m">{k + 1}</span>{s.weight} × {s.reps}{#if s.pr?.length}<span class="prtag">PR</span>{/if}</span>
				{/each}
			</div>
			{#if st.prMsg}
				<p class="prnote body-m num" role="status"><Icon name="trophy" size={20} /><span><strong>New record</strong> · {st.prMsg}</span></p>
			{/if}
		{/if}

		{#if !st.complete}
			<div class="entry">
				<div class="stepper">
					<span class="lbl label-l">Weight <span class="variant">lb</span></span>
					<div class="row">
						<button type="button" class="round" aria-label="Less weight" onclick={() => adjustWeight(-(ex.increment || 5))}><Icon name="minus" size={28} /></button>
						<input class="num" type="number" inputmode="decimal" aria-label="Weight" bind:value={inputWeight} />
						<button type="button" class="round" aria-label="More weight" onclick={() => adjustWeight(ex.increment || 5)}><Icon name="add" size={28} /></button>
					</div>
					{#if loading}
						<div class="plates" aria-live="polite">
							{#if Number(inputWeight) < base}
								<span class="body-s variant">Lighter than the {fmtLb(barWeight)} lb bar</span>
							{:else if loading.below.perSide.length === 0}
								<span class="body-s variant">{onPin ? 'No plates' : 'Empty bar'}</span>
							{:else}
								<span class="body-s variant">{onPin ? 'On the pin' : 'Each side'}</span>
								<span class="stack" aria-label="{onPin ? 'On the pin' : 'Each side'}: {loading.below.perSide.map(fmtPlate).join(', ')} lb">
									{#each loading.below.perSide as w}
										<span class="plate num" style="height: {Math.round(18 + Math.min(w, 45) * 0.6)}px">{fmtPlate(w)}</span>
									{/each}
								</span>
							{/if}
							{#if Number(inputWeight) >= base && !loading.below.exact}
								<span class="body-s nomake">Can’t make {fmtLb(Number(inputWeight))} with your plates: {fmtLb(loading.below.total)}{loading.above ? ` or ${fmtLb(loading.above.total)}` : ''} lb</span>
							{/if}
						</div>
					{/if}
				</div>
				<div class="stepper">
					<span class="lbl label-l">Reps <span class="variant">target {ex.repMax}</span></span>
					<div class="row">
						<button type="button" class="round" aria-label="One less rep" onclick={() => adjustReps(-1)}><Icon name="minus" size={28} /></button>
						<input class="num" type="number" inputmode="numeric" aria-label="Reps" bind:value={inputReps} />
						<button type="button" class="round" aria-label="One more rep" onclick={() => adjustReps(1)}><Icon name="add" size={28} /></button>
					</div>
				</div>
				<button type="button" class="btn filled large block logbtn" onclick={logSet}><Icon name="check" />Log set {st.done.length + 1} of {totalSets[view]}</button>
				{#if ex.type === 'ramp'}
					<p class="body-s variant center">Hit {ex.repMax} and the next set climbs. Miss it and the weight holds.</p>
				{/if}
			</div>
		{:else}
			<p class="donenote title-m"><Icon name="check_circle" />Done. Swipe for the next exercise.</p>
		{/if}

		{#if n > 1}
			<button type="button" class="btn text prevbtn with-icon" onclick={() => groupSheet?.open()}>
				<Icon name="link" size={18} />{myGroup !== null ? `Edit ${myMembers.length > 2 ? 'circuit' : 'superset'}` : 'Superset with…'}
			</button>
		{/if}
		<button type="button" class="btn text prevbtn" onclick={() => (showHistory = !showHistory)} aria-expanded={showHistory}>
			{showHistory ? 'Hide previous sessions' : 'Previous sessions'}
		</button>
		{#if showHistory}
			<ul class="list histlist">
				{#each data.history[ex.exerciseId] ?? [] as h}
					<li class="histrow"><span class="body-m variant">{dayName(h.date)}</span><span class="body-m num">{histCompact(h.sets)}</span></li>
				{:else}
					<li class="body-m variant center">No previous logs for this lift.</li>
				{/each}
			</ul>
		{/if}
	</section>

	<div class="navrow">
		<button type="button" class="btn outlined with-icon" onclick={() => goTo(view - 1)} disabled={view === 0}><Icon name="chevron_left" size={20} />Previous</button>
		<button type="button" class="btn outlined" onclick={() => goTo(view + 1)} disabled={view === n - 1}>Next<Icon name="chevron" size={20} /></button>
	</div>

	{#if form?.error}<p class="errbanner body-m" role="alert">{form.error}</p>{/if}
	{#if allDone}
		<form method="POST" action="?/finish" use:enhance>
			<input type="hidden" name="payload" value={payload} />
			<button type="submit" class="btn filled large block with-icon"><Icon name="check_circle" />Finish workout</button>
		</form>
	{:else}
		<button type="button" class="btn text endearly" onclick={() => finishSheet?.open()}>Finish early</button>
	{/if}
</main>

<Sheet bind:this={groupSheet} title={myGroup !== null ? 'Edit superset' : 'Superset'}>
	<form method="POST" action="?/group" use:enhance={submitGroup} class="groupform">
		<input type="hidden" name="sessionId" value={data.session.id} />
		<input type="hidden" name="plannedId" value={ex.plannedId} />
		<input type="hidden" name="group" value={myGroup ?? ''} />
		<p class="body-m variant">Do {ex.name} together with the ones you pick: one set of each in turn, then rest. Two make a superset, three or more a circuit. Next week’s plan keeps them together.</p>
		<div class="pickchips">
			{#each exercises as e, k}
				{#if k !== view}
					<label>
						<input class="chip-input" type="checkbox" name="plannedId" value={e.plannedId} checked={myGroup !== null && groups[k] === myGroup} disabled={log[k].complete} />
						<span class="chip"><span class="chip-check"><Icon name="check" size={18} /></span>{e.name}</span>
					</label>
				{/if}
			{/each}
		</div>
		{#if groupError}<p class="body-m errtext" role="alert">{groupError}</p>{/if}
		<div class="finishacts">
			{#if myGroup !== null}
				<button class="btn text danger" type="submit" formaction="?/ungroup">Remove {myMembers.length > 2 ? 'circuit' : 'superset'}</button>
			{:else}
				<button class="btn text" type="button" onclick={() => groupSheet?.close()}>Cancel</button>
			{/if}
			<button class="btn filled" type="submit">Save</button>
		</div>
	</form>
</Sheet>

<Sheet bind:this={finishSheet} title="Finish early?">
	<form method="POST" action="?/finish" use:enhance class="finishform">
		<input type="hidden" name="payload" value={payload} />
		<p class="body-l">
			{log.filter((l) => l.done.length > 0).length} of {n} exercises have sets logged. What you logged is saved and the
			rest is skipped.
		</p>
		<div class="finishacts">
			<button class="btn text" type="button" onclick={() => finishSheet?.close()}>Keep going</button>
			<button class="btn filled" type="submit">Finish now</button>
		</div>
	</form>
</Sheet>

{#if rest > 0}
	<div class="rest" role="timer" aria-live="off">
		<Icon name="timer" size={20} />
		<span class="title-m num">Rest {fmt(rest)}</span>
		<button class="btn text skiprest" type="button" onclick={skipRest}>Skip</button>
	</div>
{/if}

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: 4px var(--gutter) 120px;
		display: flex;
		flex-direction: column;
		gap: 16px;
		overflow-x: hidden;
	}
	.progress {
		display: flex;
		gap: 4px;
	}
	.seg {
		flex: 1;
		height: 24px;
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
		position: relative;
	}
	.seg::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 10px;
		height: 4px;
		border-radius: var(--shape-full);
		background: var(--md-surface-container-highest);
		transition: background-color 0.2s;
	}
	.seg.done::before {
		background: var(--c-metric);
	}
	.seg.active::before {
		background: var(--c-ink);
		top: 8px;
		height: 8px;
	}
	.adjnote {
		display: flex;
		gap: 12px;
		align-items: flex-start;
		padding: 14px 18px;
		border-radius: var(--shape-lg);
		background: var(--c-card);
		color: var(--c-ink-2);
	}
	.excard {
		--field-bg: var(--c-card);
		background: var(--c-card);
		border-radius: var(--shape-lg);
		padding: 20px;
		touch-action: pan-y;
		will-change: transform;
	}
	.grouptag {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--c-ink);
	}
	.seg.linked::after {
		content: '';
		position: absolute;
		right: -4px;
		top: 11px;
		width: 4px;
		height: 2px;
		background: var(--c-muted);
	}
	.plates {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 8px 10px;
		margin-top: 10px;
		min-height: 46px;
	}
	.stack {
		display: flex;
		align-items: center;
		gap: 3px;
	}
	.plate {
		display: grid;
		place-items: center;
		min-width: 30px;
		padding: 0 5px;
		border-radius: 6px;
		background: var(--c-control);
		color: var(--c-ink);
		font-size: 13px;
		font-weight: 600;
	}
	.nomake {
		flex-basis: 100%;
		text-align: center;
		color: var(--c-ink-2);
	}
	.groupform {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-top: 8px;
	}
	.pickchips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.errtext {
		color: var(--c-alert);
	}
	.ex-head {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.prtag {
		padding: 1px 6px;
		font-size: 12px;
		line-height: 16px;
		font-weight: 600;
		border-radius: var(--shape-xs);
		background: var(--c-ink);
		color: var(--c-bg);
	}
	.prnote {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		margin: 12px 0 0;
		color: var(--c-ink);
	}
	.prnote strong {
		font-weight: 600;
	}
	.warmup {
		margin-top: 16px;
		padding-top: 16px;
		border-top: 1px solid var(--c-line);
	}
	.wchips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 8px;
	}
	.wchip {
		min-height: 40px;
		font-size: 15px;
	}
	.logged {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 16px;
	}
	.setchip {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 36px;
		padding: 0 12px 0 6px;
		border-radius: var(--shape-full);
		background: var(--c-control);
		color: var(--c-ink);
		font-size: 16px;
		font-weight: 600;
	}
	.setchip .label-m {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: var(--shape-full);
		background: var(--c-metric);
		color: var(--c-bg);
	}
	.setchip.miss {
		border-color: var(--c-alert);
		color: var(--c-alert);
	}
	.setchip.miss .label-m {
		background: var(--c-alert);
		color: var(--c-bg);
	}
	.entry {
		margin-top: 20px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.stepper .lbl {
		display: block;
		margin-bottom: 8px;
	}
	.stepper .row {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.round {
		position: relative;
		display: grid;
		place-items: center;
		width: 64px;
		height: 64px;
		flex: 0 0 auto;
		border: none;
		border-radius: var(--shape-btn);
		background: var(--c-control);
		color: var(--c-ink);
		cursor: pointer;
		isolation: isolate;
		overflow: hidden;
		transition: border-color 0.15s ease;
	}
	.round::after {
		content: '';
		position: absolute;
		inset: 0;
		background: currentColor;
		opacity: 0;
		z-index: -1;
	}
	.round:hover {
		background: #3d3d40;
	}
	.round:active::after {
		opacity: 0.12;
	}
	.stepper input {
		flex: 1;
		min-width: 0;
		height: 64px;
		border: none;
		border-radius: var(--shape-btn);
		background: var(--c-bg);
		color: var(--c-ink);
		text-align: center;
		font-size: 40px;
		line-height: 44px;
		font-weight: 600;
		outline: none;
		-moz-appearance: textfield;
		appearance: textfield;
	}
	.stepper input::-webkit-inner-spin-button,
	.stepper input::-webkit-outer-spin-button {
		-webkit-appearance: none;
	}
	.stepper input:focus {
		border-color: var(--c-muted);
	}
	.logbtn {
		min-height: 64px;
		font-size: 17px;
	}
	.center {
		text-align: center;
	}
	.donenote {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		margin-top: 20px;
		min-height: 64px;
		border-radius: var(--shape-lg);
		border: 1px solid var(--c-line);
		color: var(--c-ink);
	}
	.prevbtn {
		margin: 12px auto 0;
		display: flex;
	}
	.histlist {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: 8px;
	}
	.histrow {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 10px 12px;
		border-radius: var(--shape-lg);
		border: 1px solid var(--c-line);
	}
	.histrow .num {
		text-align: right;
	}
	.navrow {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	.navrow .btn {
		min-height: 48px;
	}
	.errbanner {
		padding: 12px 16px;
		border-radius: var(--shape-lg);
		border: 1px solid var(--c-alert);
		color: var(--c-alert);
	}
	.endearly {
		align-self: center;
	}
	.finishform {
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding-top: 8px;
	}
	.finishacts {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
	.rest {
		position: fixed;
		left: 50%;
		bottom: calc(96px + env(safe-area-inset-bottom));
		transform: translateX(-50%);
		z-index: 30;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 4px 4px 16px;
		border-radius: var(--shape-full);
		background: var(--c-ink);
		color: var(--c-bg);
		animation: rest-in 0.3s var(--ease-emph-decel);
	}
	.skiprest {
		color: var(--c-bg);
		text-decoration-color: var(--c-line-2);
	}
	@keyframes rest-in {
		from {
			opacity: 0;
			transform: translate(-50%, 12px);
		}
	}
</style>
