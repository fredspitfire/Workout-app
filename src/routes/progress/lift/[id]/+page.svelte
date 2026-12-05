<script lang="ts">
	import AppBar from '#lib/ui/AppBar.svelte';
	import LineChart from '#lib/ui/LineChart.svelte';
	import { addDays } from '#lib/engine/dates.ts';
	import { PR_LABEL, fmtLb, fmtInt, fmt1rm } from '#lib/progress.ts';

	let { data } = $props();

	const dayShort = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
	const unitReps = $derived(data.timed ? 's' : 'reps');
	const setText = (s: { weight: number; reps: number }) => (s.weight > 0 ? `${fmtLb(s.weight)}×${s.reps}` : `${s.reps}${data.timed ? ' s' : ''}`);

	const r = $derived(data.records);
	const bodyweight = $derived(!r.e1rm && !r.weight);
	const last = $derived(data.sessions[data.sessions.length - 1]);

	// ---- chart ---------------------------------------------------------------
	type Metric = 'e1rm' | 'top' | 'volume' | 'reps';
	const METRICS = $derived<{ id: Metric; label: string }[]>(
		bodyweight ? [{ id: 'reps', label: data.timed ? 'Longest hold' : 'Most reps' }] : [
			{ id: 'e1rm', label: 'Est. 1RM' },
			{ id: 'top', label: 'Top set' },
			{ id: 'volume', label: 'Volume' }
		]
	);
	let metric = $state<Metric | null>(null);
	const activeMetric = $derived(metric ?? METRICS[0].id);
	const value = (s: (typeof data.sessions)[number], m: Metric) => (m === 'e1rm' ? s.e1rm : m === 'top' ? s.top.weight : m === 'volume' ? s.volume : s.bwReps);
	const series = $derived(data.sessions.map((s) => ({ date: s.date, value: value(s, activeMetric) })).filter((p) => p.value > 0));

	const RANGES = [
		{ id: '1y', label: '1 year', days: 365 },
		{ id: 'all', label: 'All', days: Infinity }
	] as const;
	let range = $state<'1y' | 'all' | null>(null);
	const inRange = (id: '1y' | 'all') => {
		if (id === 'all' || series.length === 0) return series;
		const from = addDays(data.today, -365);
		return series.filter((p) => p.date >= from);
	};
	const activeRange = $derived(range ?? (inRange('1y').length >= 3 ? '1y' : 'all'));
	const pts = $derived(inRange(activeRange));
	const unit = $derived(activeMetric === 'reps' ? unitReps : 'lb');
	const fmt = $derived(activeMetric === 'volume' ? fmtInt : activeMetric === 'top' ? fmtLb : (v: number) => String(Math.round(v)));

	// ---- sessions ------------------------------------------------------------
	let showAll = $state(false);
	const newestFirst = $derived([...data.sessions].reverse());
</script>

<svelte:head><title>{data.name} · Coach</title></svelte:head>

<AppBar title={data.name} subtitle={[data.muscle, plural(data.sessions.length, 'session')].filter(Boolean).join(' · ')} nav="/progress" />

<main>
	<section class="surface-card hero">
		{#if r.e1rm}
			<p class="label-l variant">Best estimated 1RM</p>
			<p class="figure num">{fmt1rm(r.e1rm.value)}<span class="unit">lb</span></p>
			<p class="body-m variant num">{fmtLb(r.e1rm.weight)} × {r.e1rm.reps} · {dayShort(r.e1rm.date)}</p>
		{:else if r.weight}
			<p class="label-l variant">Heaviest</p>
			<p class="figure num">{fmtLb(r.weight.value)}<span class="unit">lb</span></p>
			<p class="body-m variant num">× {r.weight.reps} · {dayShort(r.weight.date)}</p>
		{:else if r.reps}
			<p class="label-l variant">{data.timed ? 'Longest hold' : 'Most reps'}</p>
			<p class="figure num">{r.reps.value}<span class="unit">{unitReps}</span></p>
			<p class="body-m variant num">{dayShort(r.reps.date)}</p>
		{/if}

		{#if METRICS.length > 1}
			<div class="chips" role="group" aria-label="What to chart">
				{#each METRICS as m}
					<button type="button" class="chip" class:selected={activeMetric === m.id} aria-pressed={activeMetric === m.id} onclick={() => (metric = m.id)}>{m.label}</button>
				{/each}
			</div>
		{/if}
		<LineChart points={pts} {fmt} {unit} label={METRICS.find((m) => m.id === activeMetric)?.label ?? ''} />
		{#if series.length > 1}
			<div class="chips" role="group" aria-label="Chart range">
				{#each RANGES as x}
					<button type="button" class="chip" class:selected={activeRange === x.id} aria-pressed={activeRange === x.id} onclick={() => (range = x.id)}>{x.label}</button>
				{/each}
			</div>
		{/if}
	</section>

	<h2 class="section-title">Records</h2>
	<ul class="surface-card list rows">
		{#if r.e1rm}
			<li class="row"><span class="li-text"><span class="li-head">Estimated 1RM</span><span class="li-sup num">{fmtLb(r.e1rm.weight)} × {r.e1rm.reps} · {dayShort(r.e1rm.date)}</span></span><span class="tfig num">{fmt1rm(r.e1rm.value)}<span class="tunit">lb</span></span></li>
		{/if}
		{#if r.weight}
			<li class="row"><span class="li-text"><span class="li-head">Heaviest weight</span><span class="li-sup num">× {r.weight.reps} · {dayShort(r.weight.date)}</span></span><span class="tfig num">{fmtLb(r.weight.value)}<span class="tunit">lb</span></span></li>
		{/if}
		{#if r.volume}
			<li class="row"><span class="li-text"><span class="li-head">Best session volume</span><span class="li-sup num">{dayShort(r.volume.date)}</span></span><span class="tfig num">{fmtInt(r.volume.value)}<span class="tunit">lb</span></span></li>
		{/if}
		{#if r.reps}
			<li class="row"><span class="li-text"><span class="li-head">{data.timed ? 'Longest hold' : 'Most reps, bodyweight'}</span><span class="li-sup num">{dayShort(r.reps.date)}</span></span><span class="tfig num">{r.reps.value}<span class="tunit">{unitReps}</span></span></li>
		{/if}
	</ul>
	<p class="body-s variant foot">Estimated 1RM uses the Epley formula on sets of 12 reps or fewer.</p>

	<h2 class="section-title">Sessions</h2>
	<ul class="surface-card list rows">
		{#each showAll ? newestFirst : newestFirst.slice(0, 10) as s}
			<li class="row">
				<span class="li-text">
					<span class="li-head">{dayShort(s.date)}{s === last ? ' · latest' : ''}</span>
					<span class="li-sup num">{s.sets.map(setText).join(' · ')}</span>
				</span>
				{#if s.prs.length}
					<span class="badges">{#each s.prs as k}<span class="badge label-m">{PR_LABEL[k]}</span>{/each}</span>
				{/if}
			</li>
		{/each}
	</ul>
	{#if !showAll && newestFirst.length > 10}
		<div class="more"><button class="btn tonal" type="button" onclick={() => (showAll = true)}>Show all {data.sessions.length} sessions</button></div>
	{/if}
</main>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: 0 var(--gutter) 32px;
	}
	.hero {
		margin-top: 8px;
		padding: 20px;
	}
	.figure {
		margin: 2px 0 4px;
		font-size: 56px;
		line-height: 1.05;
		font-weight: 600;
		letter-spacing: -0.02em;
		color: var(--c-ink);
	}
	.unit {
		margin-left: 6px;
		font-size: 22px;
		color: var(--c-muted);
		letter-spacing: 0;
	}
	.chips {
		display: flex;
		gap: 8px;
		margin-top: 16px;
		flex-wrap: wrap;
	}
	.rows {
		padding: 8px 0;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 64px;
		padding: 8px 20px;
	}
	.row + .row {
		border-top: 1px solid var(--c-line);
	}
	.li-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.li-head {
		font-size: 17px;
		line-height: 1.35;
	}
	.li-sup {
		font-size: 14px;
		line-height: 1.38;
		color: var(--c-muted);
	}
	.tfig {
		font-size: 22px;
		font-weight: 600;
		color: var(--c-ink);
		white-space: nowrap;
	}
	.tunit {
		margin-left: 3px;
		font-size: 15px;
		color: var(--c-muted);
	}
	.badges {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 4px;
	}
	.badge {
		padding: 2px 8px;
		border-radius: var(--shape-xs);
		background: var(--c-ink);
		color: var(--c-bg);
		white-space: nowrap;
	}
	.foot {
		padding: 8px 4px 0;
	}
	.more {
		display: flex;
		justify-content: center;
		padding: 16px 0 0;
	}
</style>
