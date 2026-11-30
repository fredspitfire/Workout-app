<script lang="ts">
	import { enhance } from '$app/forms';
	import AppBar from '$lib/ui/AppBar.svelte';
	import Icon from '$lib/ui/Icon.svelte';
	import Sheet from '$lib/ui/Sheet.svelte';
	import { BODY_METRICS, METRIC, fmtBody, type BodyMetric } from '$lib/body';
	import { addDays } from '$lib/engine/dates';

	let { data } = $props();

	let logSheet = $state<Sheet>();
	let showAllDays = $state(false);

	const dayShort = (iso: string) =>
		new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const monthYear = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
	const signed = (m: BodyMetric, v: number) => (v > 0 ? '+' : v < 0 ? '−' : '±') + fmtBody(m, Math.abs(v));

	const weight = $derived(data.metrics.find((m) => m.metric === 'weight'));
	const tape = $derived(data.metrics.filter((m) => m.metric !== 'weight'));

	// ---- weight chart ------------------------------------------------------
	const RANGES = [
		{ id: '3m', label: '3 months', days: 91 },
		{ id: '1y', label: '1 year', days: 365 },
		{ id: 'all', label: 'All', days: Infinity }
	] as const;
	let range = $state<(typeof RANGES)[number]['id'] | null>(null);
	const inRange = (id: (typeof RANGES)[number]['id']) => {
		const r = RANGES.find((x) => x.id === id)!;
		if (r.days === Infinity || data.weight.length === 0) return data.weight;
		const from = addDays(data.weight[data.weight.length - 1].date, -r.days);
		return data.weight.filter((p) => p.date >= from);
	};
	// Default: the shortest range that still draws a line.
	const activeRange = $derived(range ?? (RANGES.find((r) => inRange(r.id).length >= 3)?.id ?? 'all'));
	const pts = $derived(inRange(activeRange));

	const W = 320;
	const H = 120;
	const chart = $derived.by(() => {
		if (pts.length < 2) return null;
		const t = (d: string) => new Date(d + 'T00:00:00').getTime();
		const t0 = t(pts[0].date);
		const t1 = t(pts[pts.length - 1].date);
		const vals = pts.map((p) => p.value);
		let lo = Math.min(...vals);
		let hi = Math.max(...vals);
		if (hi - lo < 2) {
			const mid = (hi + lo) / 2;
			lo = mid - 1;
			hi = mid + 1;
		}
		const x = (d: string) => (t1 === t0 ? W / 2 : ((t(d) - t0) / (t1 - t0)) * W);
		const y = (v: number) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 16);
		const line = pts.map((p) => `${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
		const last = pts[pts.length - 1];
		return { line, lo, hi, lastX: x(last.date), lastY: y(last.value), from: pts[0].date, to: last.date };
	});
</script>

<svelte:head><title>Body · Coach</title></svelte:head>

<AppBar title="Body" subtitle="Weight and measurements" nav="/history" />

<main>
	{#if data.metrics.length === 0}
		<div class="empty">
			<span class="empty-icon"><Icon name="scale" size={32} /></span>
			<p class="title-m">No body stats yet</p>
			<p class="body-m variant">Log your weight now and then, and measurements if you like. The trend shows up here.</p>
		</div>
	{:else}
		{#if weight}
			<section class="hero">
				<p class="label-l variant">Body weight</p>
				<p class="figure num">{fmtBody('weight', weight.latest.value)}<span class="unit">lb</span></p>
				<p class="body-m variant num">
					{[dayShort(weight.latest.date), weight.change30 && `${signed('weight', weight.change30.change)} lb since ${dayShort(weight.change30.from)}`]
						.filter(Boolean)
						.join(' · ')}
				</p>

				{#if chart}
					<svg class="chart" viewBox="0 0 {W} {H}" preserveAspectRatio="none" role="img" aria-label="Body weight from {dayShort(chart.from)} to {dayShort(chart.to)}, between {fmtBody('weight', chart.lo)} and {fmtBody('weight', chart.hi)} lb">
						<line class="grid" x1="0" x2={W} y1="8" y2="8" />
						<line class="grid" x1="0" x2={W} y1={H - 8} y2={H - 8} />
						<polyline points={chart.line} />
						<circle cx={chart.lastX} cy={chart.lastY} r="4" />
					</svg>
					<div class="axis body-s variant num">
						<span>{dayShort(chart.from)}</span>
						<span>{fmtBody('weight', chart.lo)}–{fmtBody('weight', chart.hi)} lb</span>
						<span>{dayShort(chart.to)}</span>
					</div>
					<div class="chips" role="group" aria-label="Chart range">
						{#each RANGES as r}
							<button type="button" class="chip" class:selected={activeRange === r.id} aria-pressed={activeRange === r.id} onclick={() => (range = r.id)}>{r.label}</button>
						{/each}
					</div>
				{/if}
				{#if weight.changeAll !== null}
					<p class="body-m variant num since">{signed('weight', weight.changeAll)} lb since {dayShort(weight.first.date)}</p>
				{/if}
			</section>
		{/if}

		{#if tape.length}
			<h2 class="section-title">Measurements</h2>
			<ul class="card list">
				{#each tape as m}
					<li class="row">
						<span class="s-text">
							<span class="body-l">{METRIC[m.metric].label}</span>
							<span class="body-m variant num">
								{[dayShort(m.latest.date), m.changeAll !== null && `${signed(m.metric, m.changeAll)} ${METRIC[m.metric].unit} since ${monthYear(m.first.date)}`]
									.filter(Boolean)
									.join(' · ')}
							</span>
						</span>
						<span class="trail num">{fmtBody(m.metric, m.latest.value)}<span class="unit-s">{METRIC[m.metric].unit === '%' ? '%' : ' in'}</span></span>
					</li>
				{/each}
			</ul>
		{/if}

		<h2 class="section-title">Entries</h2>
		<ul class="card list">
			{#each showAllDays ? data.days : data.days.slice(0, 8) as d}
				<li class="row">
					<span class="s-text">
						<span class="body-l">{dayShort(d.date)}</span>
						<span class="body-m variant num">
							{Object.entries(d.values)
								.map(([k, v]) => `${METRIC[k as BodyMetric].label} ${fmtBody(k as BodyMetric, v!)}${METRIC[k as BodyMetric].unit === '%' ? '%' : ' ' + METRIC[k as BodyMetric].unit}`)
								.join(' · ')}{d.source === 'jefit_import' ? ' · from JEFIT' : ''}
						</span>
					</span>
					<form method="POST" action="?/remove" use:enhance>
						<input type="hidden" name="date" value={d.date} />
						<button class="icon-btn" type="submit" aria-label="Remove the entry for {dayShort(d.date)}"><Icon name="delete" size={20} /></button>
					</form>
				</li>
			{/each}
		</ul>
		{#if !showAllDays && data.days.length > 8}
			<div class="more">
				<button class="btn tonal" type="button" onclick={() => (showAllDays = true)}>Show all {data.days.length} entries</button>
			</div>
		{/if}
	{/if}
</main>

<button class="fab" type="button" onclick={() => logSheet?.open()}>
	<Icon name="add" size={24} />Log
</button>

<Sheet bind:this={logSheet} title="Log body stats">
	<form
		method="POST"
		action="?/log"
		class="sheetform"
		use:enhance={() =>
			async ({ update, result }) => {
				await update();
				if (result.type === 'success') logSheet?.close();
			}}
	>
		<label class="field"><input type="date" name="date" value={data.today} max={data.today} required /><span class="label">Date</span></label>
		<div class="grid">
			{#each BODY_METRICS as m}
				{@const last = data.metrics.find((x) => x.metric === m.id)}
				<label class="field">
					<input type="text" name={m.id} inputmode="decimal" autocomplete="off" placeholder={last ? fmtBody(m.id, last.latest.value) : ''} />
					<span class="label">{m.label} ({m.unit})</span>
				</label>
			{/each}
		</div>
		<p class="body-m variant">Fill in what you measured; blanks are skipped. Grey numbers are your last values.</p>
		<button class="btn filled large block" type="submit">Save</button>
	</form>
</Sheet>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: 0 var(--gutter) 96px; /* clear the Log button */
	}
	.empty {
		padding: 48px 0;
		text-align: center;
		display: grid;
		justify-items: center;
		gap: 8px;
	}
	.empty-icon {
		display: grid;
		place-items: center;
		width: 64px;
		height: 64px;
		border-radius: 50%;
		background: var(--c-card);
		color: var(--c-ink-2);
	}
	.hero {
		margin-top: 8px;
		padding: 20px;
		border-radius: var(--shape-lg);
		background: var(--c-card);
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
		font-weight: 600;
		color: var(--c-muted);
		letter-spacing: 0;
	}
	.chart {
		display: block;
		width: 100%;
		height: 140px;
		margin-top: 20px;
		overflow: visible;
	}
	.chart polyline {
		fill: none;
		stroke: var(--c-ink);
		stroke-width: 2;
		stroke-linejoin: round;
		stroke-linecap: round;
		vector-effect: non-scaling-stroke;
	}
	.chart circle {
		fill: var(--c-ink);
	}
	.chart .grid {
		stroke: var(--c-line);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	.axis {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		margin-top: 8px;
	}
	.chips {
		display: flex;
		gap: 8px;
		margin-top: 16px;
		flex-wrap: wrap;
	}
	.since {
		margin-top: 16px;
	}
	.card {
		margin: 0;
		padding: 8px 0;
		list-style: none;
		border-radius: var(--shape-lg);
		background: var(--c-card);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 64px;
		padding: 8px 8px 8px 20px;
	}
	.row + .row {
		border-top: 1px solid var(--c-line);
	}
	.s-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}
	.trail {
		padding-right: 12px;
		font-size: 22px;
		font-weight: 600;
		color: var(--c-ink);
		white-space: nowrap;
	}
	.unit-s {
		font-size: 15px;
		color: var(--c-muted);
	}
	.more {
		display: flex;
		justify-content: center;
		padding: 16px 0;
	}
	.grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}
	main :global(.section-title) {
		padding-left: 4px;
		padding-right: 4px;
	}
	.sheetform {
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding-top: 12px;
	}
	/* The screen's one main action: Purchase Blue. */
	.fab {
		position: fixed;
		right: max(16px, calc((100% - 640px) / 2 + 16px));
		bottom: calc(var(--nav-h) + 16px + env(safe-area-inset-bottom));
		z-index: 25;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 56px;
		padding: 0 24px 0 20px;
		border: none;
		border-radius: var(--shape-btn);
		background: var(--c-action);
		color: var(--c-on-action);
		font: inherit;
		font-size: 17px;
		font-weight: 600;
		cursor: pointer;
	}
</style>
