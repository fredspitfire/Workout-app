<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { intraSessionAdjust, planWarmups, isRepsOnly, BARBELL_LB } from '#lib/engine/index.ts';
	import AppBar from '#lib/ui/AppBar.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import Sheet from '#lib/ui/Sheet.svelte';
	import { beats, addToBests, e1rm, fmtLb, type PrKind, fmt1rm } from '#lib/progress.ts';
	import { loadBar, loadPin, parsePlates, fmtPlate } from '#lib/plates.ts';
	import { afterSet } from '#lib/supersets.ts';
	import { keepAwake, letSleep, type AwakeMode } from '#lib/ui/keepAwake.ts';
	import { restAlertIn, cancelRestAlert, inApp } from '#lib/ui/restAlert.ts';

	let finishSheet = $state<Sheet>();

	let { data, form } = $props();
	// Local copies: a quick swap replaces an exercise in place.
	let exercises = $state(data.exercises.map((e) => ({ ...e })));
	let history = $state({ ...data.history });
	let bests = $state({ ...data.bests });
	let images = $state({ ...data.images });
	let swaps = $state({ ...data.swaps });
	const n = exercises.length;

	// Every lift is flat sets at one weight; the warm-ups do the building up.
	const totalSets = $derived(exercises.map((ex) => ex.sets));

	// Keep the screen on while the workout is open (needs a first tap).
	let awake = $state<AwakeMode | null>(null);
	onMount(() => {
		const wake = () => keepAwake().then((m) => awake = m);
		window.addEventListener('pointerdown', wake, { once: true });
		return () => {
			window.removeEventListener('pointerdown', wake);
			letSleep();
		};
	});

	// Plate calculator: what goes on each side of the bar for the weight entered.
	const plates = parsePlates(data.profile.plates);
	const barWeight = data.profile.barWeight ?? 45;

	// Supersets / circuits (built on the Plan tab): exercises sharing a group
	// number go in rounds.
	const groups = exercises.map((e) => e.supersetGroup);
	const letterOf = (() => {
		const m = new Map<number, string>();
		for (const g of groups) if (g !== null && !m.has(g)) m.set(g, String.fromCharCode(65 + m.size));
		return m;
	})();

	const membersOf = (g: number | null) => g === null
		? []
		: groups.map((x, k) => x === g ? k : -1).filter((k) => k >= 0);

	const roundRest = (g: number) => Math.max(...membersOf(g).map((k) => exercises[k].restSeconds ?? 120));

	// Quick swap: another exercise for the same job, before its first set.
	let swapSheet = $state<Sheet>();
	let swapError = $state('');
	let swapPick = $state<number | null>(null);
	let swapBusy = $state(false);
	function openSwap() {
		swapError = '';
		swapPick = null;
		swapSheet?.open();
	}
	const submitSwap: SubmitFunction = () => {
		swapBusy = true;
		swapError = '';
		const i = view;
		return async ({ result }) => {
			swapBusy = false;
			if (result.type !== 'success' || !result.data?.swapped) {
				swapError = result.type === 'failure' ? String(result.data?.error ?? 'Couldn’t swap that.') : 'Couldn’t swap that.';
				return;
			}
			const w = result.data.swapped as {
				exerciseId: number; name: string; topWeight: number; repMin: number; repMax: number; increment: number; equipmentType: string; isCompound: boolean;
				image: string | null; history: (typeof data.history)[number]; bests: (typeof data.bests)[number]; swaps: (typeof data.swaps)[number];
			};
			history[w.exerciseId] = w.history;
			bests[w.exerciseId] = w.bests;
			images[w.exerciseId] = w.image;
			swaps[w.exerciseId] = w.swaps;
			exercises[i] = { ...exercises[i], exerciseId: w.exerciseId, name: w.name, topWeight: w.topWeight, repMin: w.repMin, repMax: w.repMax, increment: w.increment, equipmentType: w.equipmentType, isCompound: w.isCompound };
			log[i] = { done: [], complete: false, straightWeight: w.topWeight, prMsg: '' };
			warmDone[i] = warmups[i].map(() => false);
			inputWeight = w.topWeight;
			inputReps = w.repMax;
			swapSheet?.close();
		};
	};

	// Reference pictures: start and end position, alternated like a slow GIF.
	const IMG_BASE = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/';
	let frame = $state(0);
	const frameTimer = setInterval(() => frame = 1 - frame, 1100);
	onDestroy(() => clearInterval(frameTimer));
	let picSheet = $state<Sheet>();

	// Engine warm-ups (barbell lifts only). Ticked here for guidance; never logged.
	// Ticking one starts a short rest: a minute between warm-ups, 90 s before
	// the first work set.
	const warmups = $derived(planWarmups(exercises));
	let warmDone = $state(planWarmups(data.exercises).map((w) => w.map(() => false)));
	function toggleWarm(i: number, k: number) {
		warmDone[i][k] = !warmDone[i][k];
		if (warmDone[i][k]) {
			navigator.vibrate?.(15);
			const last = warmDone[i].every(Boolean);
			startRest(last ? 90 : 60, last ? `First work set: ${exercises[i].name}` : `Next warm-up: ${exercises[i].name}`);
		} else skipRest();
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
		requestAnimationFrame(() => requestAnimationFrame(() => dragX = 0));
	}

	const suggestedWeight = (i: number): number => log[i].straightWeight;

	let inputWeight = $state(n ? suggestedWeight(0) : 0); // real values in the server render too (no "0" flash)
	let inputReps = $state(n ? exercises[0].repMax : 0);
	// The set being edited: null = the next set to log; a number = a logged set
	// tapped to fix it.
	let sel = $state<number | null>(null);
	$effect(() => {
		const i = view;
		log[i].done.length; // re-run after each logged or deleted set
		sel = null;
		inputWeight = suggestedWeight(i);
		inputReps = exercises[i].repMax;
	});
	function selectSet(k: number) {
		const d = log[view].done;
		if (k < d.length) {
			if (sel === k) return cancelEdit();
			sel = k;
			inputWeight = d[k].weight;
			inputReps = d[k].reps;
		} else cancelEdit();
	}
	function cancelEdit() {
		sel = null;
		inputWeight = suggestedWeight(view);
		inputReps = exercises[view].repMax;
	}

	// Rest timer (engine-prescribed seconds). Counts to a clock time, so it's
	// right after the phone was locked. In the Android app a scheduled alert
	// buzzes at the end even when locked; in a browser the page buzzes if open.
	let rest = $state(0);
	let restEnd = 0;
	let restTimer: ReturnType<typeof setInterval> | undefined;
	function startRest(seconds: number, next = '') {
		clearInterval(restTimer);
		restEnd = Date.now() + seconds * 1000;
		rest = seconds;
		void restAlertIn(seconds, next || 'Time for the next set');
		restTimer = setInterval(() => {
			rest = Math.max(0, Math.round((restEnd - Date.now()) / 1000));
			if (rest === 0) {
				clearInterval(restTimer);
				if (!inApp() && document.visibilityState === 'visible') navigator.vibrate?.([200, 100, 200]);
			}
		}, 250);
	}
	function skipRest() {
		clearInterval(restTimer);
		rest = 0;
		void cancelRestAlert();
	}
	onDestroy(() => {
		clearInterval(restTimer);
		void cancelRestAlert();
	});
	const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

	// Previous-sessions history for the current exercise.
	let showHistory = $state(false);
	function dayName(date: string) {
		return new Date(date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	}

	const histCompact = (sets: { weight: number; reps: number }[]) => sets.map((s) => s.weight > 0 ? `${s.weight}×${s.reps}` : `${s.reps}`).join(', ');

	// Bodyweight with nothing to add (pull-ups): reps only, no weight.
	const repsOnly = (e: { equipmentType: string; increment: number | null }) => isRepsOnly(e);

	/**
	 * Re-score one exercise's logged sets: PR badges against all-time bests
	 * before today plus the earlier sets today, the latest record in words, and
	 * the weight for the sets still to do (a set below the range eases it down).
	 * Run after every log, fix or delete.
	 */
	function rescore(i: number) {
		const ex = exercises[i];
		const base = bests[ex.exerciseId];
		let before = base;
		let msg = '';
		let weight = ex.topWeight;
		const done = log[i].done.map((s, k, all) => {
			const pr = before ? beats(before, s) : [];
			if (pr.length && before) {
				const b = before;
				msg = pr
					.map((kind) =>
						kind === 'e1rm'
							? `est. 1RM ${fmt1rm(e1rm(s.weight, s.reps))} lb, was ${fmt1rm(b.e1rm)}`
							: kind === 'weight'
								? `heaviest ${fmtLb(s.weight)} lb, was ${fmtLb(b.weight)}`
								: `${s.reps} reps, was ${b.reps}`
					)
					.join(' · ');
			}
			before = before ? addToBests(before, s) : before;
			if (!repsOnly(ex)) {
				const adj = intraSessionAdjust(weight, all.slice(0, k + 1), { min: ex.repMin, max: ex.repMax }, { increment: ex.increment, stallLimit: 2 });
				if (adj !== null) weight = adj;
			}
			return { ...s, pr };
		});
		log[i].done = done;
		log[i].prMsg = msg;
		log[i].straightWeight = weight;
		log[i].complete = done.length >= totalSets[i];
	}

	function saveEdit() {
		const i = view;
		const k = sel;
		const w = repsOnly(exercises[i]) ? 0 : Number(inputWeight);
		const r = Number(inputReps);
		if (k === null || !Number.isFinite(w) || !Number.isFinite(r) || r < 0) return;
		log[i].done[k] = { weight: w, reps: r };
		rescore(i);
		navigator.vibrate?.(25);
		cancelEdit();
	}
	function deleteSet() {
		const i = view;
		if (sel === null) return;
		log[i].done = log[i].done.filter((_, k) => k !== sel);
		rescore(i);
	}

	function logSet() {
		const i = view;
		const ex = exercises[i];
		const w = repsOnly(ex) ? 0 : Number(inputWeight);
		const r = Number(inputReps);
		if (!Number.isFinite(w) || !Number.isFinite(r) || r < 0) return;

		log[i].done = [...log[i].done, { weight: w, reps: r }];
		rescore(i);
		if (log[i].done.at(-1)?.pr?.length) navigator.vibrate?.([30, 60, 30]);
		else navigator.vibrate?.(25); // haptic tick, like a native stepper
		// Where next: in a superset, straight on to the next exercise and rest
		// after the round; otherwise rest, and move on once this one is done.
		const { go, rest } = afterSet(groups, log.map((l) => l.complete), i);
		const g = groups[i];
		const nx = go ?? i;

		const nextText = log[nx].complete
			? ''
			: `${exercises[nx].name}, set ${log[nx].done.length + 1} of ${totalSets[nx]}`;

		if (rest) startRest(g !== null ? roundRest(g) : ex.restSeconds ?? 120, nextText && `Next: ${nextText}`); else skipRest();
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
	const noWeight = $derived(repsOnly(ex));
	// The set lines: logged sets, the next one (live from the steppers), then
	// the rest as planned.
	const rowCount = $derived(Math.max(totalSets[view], st.done.length));
	const loading = $derived(
		noWeight
			? null
			: ex.equipmentType === 'barbell'
			? loadBar(Number(inputWeight), barWeight, plates)
			: onPin && Number(inputWeight) > 0
				? loadPin(Number(inputWeight), plates)
				: null
	);
	const myGroup = $derived(groups[view]);
	const myMembers = $derived(membersOf(myGroup));
	const pic = $derived(images[ex.exerciseId] ?? null);
	const myWarmups = $derived(warmups[view] ?? []);
</script>

<svelte:head><title>{data.session.template ?? 'Workout'} · Coach</title></svelte:head>

<AppBar title={data.session.template ?? 'Workout'} subtitle="Exercise {view + 1} of {n}{awake === 'lock' ? ' · screen stays on' : ''}" nav="/" navIcon="close" navLabel="Close workout" />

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
		<div class="ex-top">
			<div class="ex-head">
				{#if myGroup !== null}
					<p class="label-l grouptag"><Icon name="link" size={18} />{myMembers.length > 2 ? 'Circuit' : 'Superset'} {letterOf.get(myGroup)} · {myMembers.indexOf(view) + 1} of {myMembers.length}</p>
				{/if}
				<h2 class="headline-s">{ex.name}</h2>
				<p class="body-m variant num">{ex.sets} × {ex.repMin}–{ex.repMax} · rest {fmt(ex.restSeconds)}</p>
				{#if st.done.length === 0 && (swaps[ex.exerciseId]?.length ?? 0) > 0}
					<button type="button" class="btn text swapbtn with-icon" onclick={openSwap}><Icon name="sync" size={18} />Swap</button>
				{/if}
			</div>
			{#if pic}
				<button type="button" class="thumb" aria-label="How to do {ex.name}" onclick={() => picSheet?.open()}>
					<img src="{IMG_BASE}{pic}/0.jpg" alt="" class:on={frame === 0} loading="lazy" />
					<img src="{IMG_BASE}{pic}/1.jpg" alt="" class:on={frame === 1} loading="lazy" />
				</button>
			{/if}
		</div>

		{#if myWarmups.length && st.done.length === 0}
			<div class="warmup">
				<p class="label-l">Warm-up <span class="variant">· tap as you go, not logged</span></p>
				<div class="wchips">
					{#each myWarmups as w, k}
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

		<div class="sets" class:bw={noWeight} role="group" aria-label="Sets">
			<div class="sethead label-m" aria-hidden="true"><span>Set</span>{#if !noWeight}<span>lb</span>{/if}<span>Reps</span><span></span></div>
			{#each { length: rowCount } as _, k}
				{@const s = st.done[k]}
				{@const current = !s && k === st.done.length && !st.complete && sel === null}
				{@const live = current || sel === k}
				<button
					type="button"
					class="setrow num"
					class:done={!!s}
					class:current
					class:editing={sel === k}
					class:miss={s && s.reps < ex.repMin}
					aria-label={s ? `Set ${k + 1}: ${noWeight ? '' : `${s.weight} lb, `}${s.reps} reps. Tap to change.` : `Set ${k + 1}`}
					onclick={() => selectSet(k)}
				>
					<span class="setno">{k + 1}</span>
					{#if !noWeight}
						<span class="setval">{live ? fmtLb(Number(inputWeight)) : s ? fmtLb(s.weight) : fmtLb(st.straightWeight)}</span>
					{/if}
					<span class="setval">{live ? inputReps : s ? s.reps : ex.repMax}{#if s?.pr?.length}<span class="prtag">PR</span>{/if}</span>
					<span class="setmark">
						{#if sel === k}<Icon name="edit" size={18} />{:else if s}<Icon name="check" size={18} />{/if}
					</span>
				</button>
			{/each}
		</div>
		{#if st.prMsg}
			<p class="prnote body-m num" role="status"><Icon name="trophy" size={20} /><span><strong>New record</strong> · {st.prMsg}</span></p>
		{/if}

		{#if !st.complete || sel !== null}
			<div class="entry">
				{#if !noWeight}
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
				{/if}
				<div class="stepper">
					<span class="lbl label-l">Reps <span class="variant">target {ex.repMax}</span></span>
					<div class="row">
						<button type="button" class="round" aria-label="One less rep" onclick={() => adjustReps(-1)}><Icon name="minus" size={28} /></button>
						<input class="num" type="number" inputmode="numeric" aria-label="Reps" bind:value={inputReps} />
						<button type="button" class="round" aria-label="One more rep" onclick={() => adjustReps(1)}><Icon name="add" size={28} /></button>
					</div>
				</div>
				{#if sel !== null}
					<button type="button" class="btn filled large block logbtn" onclick={saveEdit}><Icon name="check" />Save set {sel + 1}</button>
					<div class="editacts">
						<button type="button" class="btn text with-icon" onclick={deleteSet}><Icon name="delete" size={18} />Delete set</button>
						<button type="button" class="btn text" onclick={cancelEdit}>Cancel</button>
					</div>
				{:else}
					<button type="button" class="btn filled large block logbtn" onclick={logSet}><Icon name="check" />Log set {st.done.length + 1} of {totalSets[view]}</button>
					<p class="body-s variant center">
						{#if noWeight}
							Bodyweight, reps only. Get {ex.repMax} on all {totalSets[view]} sets and the target goes up a rep next time.
						{:else}
							Same weight every set. Hit {ex.repMax} on all {totalSets[view]} and it goes up next time.
						{/if}
					</p>
				{/if}
			</div>
		{:else}
			<p class="donenote title-m"><Icon name="check_circle" />Done. Swipe for the next exercise.</p>
		{/if}

		<button
			type="button"
			class="btn text prevbtn"
			onclick={() => showHistory = !showHistory}
			aria-expanded={showHistory}
		>
			{showHistory ? 'Hide previous sessions' : 'Previous sessions'}
		</button>
		{#if showHistory}
			<ul class="list histlist">
				{#each history[ex.exerciseId] ?? [] as h}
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

<Sheet bind:this={swapSheet} title="Swap {ex.name}">
	<form method="POST" action="?/swap" use:enhance={submitSwap} class="groupform">
		<input type="hidden" name="plannedId" value={ex.plannedId} />
		<p class="body-m variant">Same sets and reps; the coach sets the weight. Your own lifts first.</p>
		<div class="swaplist" role="radiogroup" aria-label="Swap for">
			{#each swaps[ex.exerciseId] ?? [] as o}
				<label class="swapopt">
					<input type="radio" name="exerciseId" value={o.id} bind:group={swapPick} />
					<span class="body-l">{o.name}</span>
					<span class="body-s variant">{o.equipment}{o.mine ? ' · in your history' : ''}</span>
				</label>
			{/each}
		</div>
		<label class="blockopt body-m">
			<input type="checkbox" name="block" />
			<span>I can’t do {ex.name} at home. Never plan it again.</span>
		</label>
		{#if swapError}<p class="body-m errtext" role="alert">{swapError}</p>{/if}
		<div class="finishacts">
			<button class="btn text" type="button" onclick={() => swapSheet?.close()}>Cancel</button>
			<button class="btn filled" type="submit" disabled={swapPick === null || swapBusy}>Swap</button>
		</div>
	</form>
</Sheet>

<Sheet bind:this={picSheet} title={ex.name}>
	{#if pic}
		<div class="picbig">
			<img src="{IMG_BASE}{pic}/0.jpg" alt="{ex.name}, start position" class:on={frame === 0} />
			<img src="{IMG_BASE}{pic}/1.jpg" alt="{ex.name}, end position" class:on={frame === 1} />
		</div>
		<p class="body-s variant">Start and end position. Photos: free-exercise-db (public domain).</p>
	{/if}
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
	.ex-top {
		display: flex;
		gap: 12px;
		align-items: flex-start;
	}
	.ex-top .ex-head {
		flex: 1;
		min-width: 0;
	}
	.swapbtn {
		align-self: flex-start;
		margin-left: -12px;
		min-height: 40px;
	}
	.thumb {
		position: relative;
		flex: 0 0 auto;
		width: 96px;
		height: 96px;
		padding: 0;
		border: none;
		border-radius: var(--shape-md, 12px);
		overflow: hidden;
		background: #fff;
		cursor: pointer;
	}
	.thumb img,
	.picbig img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: contain;
		opacity: 0;
		transition: opacity 0.25s;
	}
	.thumb img {
		object-fit: cover;
	}
	.thumb img.on,
	.picbig img.on {
		opacity: 1;
	}
	.picbig {
		position: relative;
		width: 100%;
		aspect-ratio: 4 / 3;
		border-radius: var(--shape-lg);
		overflow: hidden;
		background: #fff;
		margin: 8px 0 12px;
	}
	.swaplist {
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-height: 46vh;
		overflow-y: auto;
	}
	.swapopt {
		display: grid;
		grid-template-columns: auto 1fr;
		column-gap: 12px;
		align-items: center;
		padding: 10px 14px;
		border-radius: var(--shape-lg);
		background: var(--c-control);
		cursor: pointer;
	}
	.swapopt input {
		grid-row: span 2;
		width: 20px;
		height: 20px;
		accent-color: var(--c-ink);
	}
	.swapopt:has(input:checked) {
		outline: 2px solid var(--c-ink);
	}
	.blockopt {
		display: flex;
		gap: 12px;
		align-items: flex-start;
		color: var(--c-ink-2);
	}
	.blockopt input {
		width: 20px;
		height: 20px;
		margin-top: 2px;
		accent-color: var(--c-ink);
	}
	.groupform {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-top: 8px;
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
	.sets {
		--cols: 44px 1fr 1fr 36px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: 16px;
	}
	.sets.bw {
		--cols: 44px 1fr 36px;
	}
	.sethead,
	.setrow {
		display: grid;
		grid-template-columns: var(--cols);
		align-items: center;
		text-align: center;
	}
	.sethead {
		padding: 0 4px 2px;
		color: var(--c-muted);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.setrow {
		min-height: 52px;
		padding: 0 4px;
		border: none;
		border-radius: var(--shape-md, 12px);
		background: transparent;
		color: var(--c-muted-2);
		font: inherit;
		cursor: pointer;
		transition: background-color 0.15s;
	}
	.setrow + .setrow {
		box-shadow: inset 0 1px 0 var(--c-line);
	}
	.setrow.done {
		color: var(--c-ink);
	}
	.setrow.current,
	.setrow.editing {
		background: var(--c-control);
		color: var(--c-ink);
		box-shadow: none;
	}
	.setrow.current + .setrow,
	.setrow.editing + .setrow {
		box-shadow: none;
	}
	.setrow.editing {
		outline: 2px solid var(--c-ink);
		outline-offset: -2px;
	}
	.setno {
		justify-self: center;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: var(--shape-full);
		font-size: 14px;
		font-weight: 600;
		background: var(--c-control);
		color: var(--c-ink-2);
	}
	.setrow.current .setno,
	.setrow.editing .setno {
		background: var(--c-ink);
		color: var(--c-bg);
	}
	.setrow.done .setno {
		background: var(--c-metric);
		color: var(--c-bg);
	}
	.setrow.miss .setno {
		background: var(--c-alert);
	}
	.setrow.miss .setval {
		color: var(--c-alert);
	}
	.setval {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		font-size: 22px;
		line-height: 28px;
		font-weight: 600;
	}
	.setmark {
		display: grid;
		place-items: center;
		color: var(--c-metric);
	}
	.setrow.editing .setmark {
		color: var(--c-ink);
	}
	.editacts {
		display: flex;
		justify-content: space-between;
		margin-top: -8px;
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
