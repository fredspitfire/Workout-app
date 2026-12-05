<script lang="ts">
	import AppBar from '#lib/ui/AppBar.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import { PR_LABEL, fmtLb, fmtInt, fmt1rm, fmtCompact } from '#lib/progress.ts';

	let { data } = $props();

	const dayNoYear = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	const label = (p: string, short = false) =>
		p.length === 4 ? p : new Date(p + '-01T00:00:00').toLocaleDateString('en-US', short ? { month: 'short' } : { month: 'long', year: 'numeric' });
	const current = $derived(data.kind === 'year' ? data.period === data.today.slice(0, 4) : data.period === data.today.slice(0, 7));
	const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
	const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`);
	const delta = (now: number, before: number, f: (v: number) => string = String) => {
		const d = now - before;
		return `${d > 0 ? '+' : d < 0 ? '−' : '±'}${f(Math.abs(d))} vs ${label(data.prev, true)}`;
	};

	const t = $derived(data.totals);
	const b = $derived(data.before);
	const tiles = $derived([
		{ label: 'Lift days', value: String(t.liftDays), sub: delta(t.liftDays, b.liftDays) },
		{ label: 'Sets', value: fmtCompact(t.sets), sub: delta(t.sets, b.sets, fmtCompact) },
		{ label: 'Volume, lb', value: fmtCompact(t.volume), sub: delta(t.volume, b.volume, fmtCompact) },
		{ label: 'Rides', value: String(t.rides), sub: t.rideMinutes ? hm(t.rideMinutes) : delta(t.rides, b.rides), ride: true },
		{ label: 'Records', value: String(data.prs.length), sub: data.prs.length ? plural(new Set(data.prs.map((p) => p.name)).size, 'lift') : 'none this time' },
		{ label: 'Hockey games', value: String(t.games), sub: t.games ? 'from your calendar' : '—', game: true }
	]);

	const monthMax = $derived(Math.max(4, ...data.months.map((m) => m.lift + m.ride)));
	const muscleMax = $derived(Math.max(1, ...data.muscles.map((m) => m.sets)));
	let showAllPrs = $state(false);
</script>

<svelte:head><title>{label(data.period)} · Coach</title></svelte:head>

<AppBar title={label(data.period)} subtitle="{data.kind === 'year' ? 'Year' : 'Month'} in review{current ? ' · so far' : ''}" nav="/progress">
	{#snippet actions()}
		<a class="icon-btn" href="?p={data.prev}" aria-label="Previous {data.kind}" data-sveltekit-replacestate><Icon name="chevron_left" /></a>
		{#if data.hasNext}
			<a class="icon-btn" href="?p={data.next}" aria-label="Next {data.kind}" data-sveltekit-replacestate><Icon name="chevron" /></a>
		{/if}
	{/snippet}
</AppBar>

<main>
	<div class="tiles">
		{#each tiles as tile}
			<div class="tile" class:ride={tile.ride} class:game={tile.game}>
				<p class="label-l variant">{tile.label}</p>
				<p class="tval num">{tile.value}</p>
				<p class="body-s variant num">{tile.sub}</p>
			</div>
		{/each}
	</div>

	{#if data.kind === 'year'}
		<h2 class="section-title">Month by month</h2>
		<section class="surface-card pad">
			<div class="months" role="img" aria-label="Training days per month: {data.months.map((m) => `${label(m.month, true)} ${m.lift} lift, ${m.ride} ride`).join('; ')}">
				{#each data.months as m}
					<div class="mcol">
						<div class="mbar">
							<span class="seg ride" style="height: {(m.ride / monthMax) * 100}%"></span>
							<span class="seg lift" style="height: {(m.lift / monthMax) * 100}%"></span>
						</div>
						<span class="label-m variant">{label(m.month, true).slice(0, 1)}</span>
					</div>
				{/each}
			</div>
			<p class="legend body-s variant"><i class="sw lift"></i>Lift days <i class="sw ride"></i>Rides</p>
		</section>
	{:else}
		<p class="body-m variant yearlink"><a href="?p={data.period.slice(0, 4)}">See all of {data.period.slice(0, 4)}</a></p>
	{/if}

	<h2 class="section-title">Records</h2>
	{#if data.prs.length}
		<ul class="surface-card list rows">
			{#each showAllPrs ? data.prs : data.prs.slice(0, 8) as p}
				<li>
					<a class="list-item" href="/progress/lift/{p.id}">
						<span class="lead"><Icon name="trophy" size={20} /></span>
						<span class="li-text">
							<span class="li-head">{p.name}</span>
							<span class="li-sup num">{p.set.weight > 0 ? `${fmtLb(p.set.weight)} × ${p.set.reps}` : `${p.bwReps}${p.timed ? ' s' : ' reps'}`}{p.kinds.includes('e1rm') ? ` · est. 1RM ${fmt1rm(p.e1rm)} lb` : ''} · {dayNoYear(p.date)}</span>
						</span>
						<span class="badges">{#each p.kinds as k}<span class="badge label-m">{PR_LABEL[k]}</span>{/each}</span>
					</a>
				</li>
			{/each}
		</ul>
		{#if !showAllPrs && data.prs.length > 8}
			<div class="more"><button class="btn tonal" type="button" onclick={() => (showAllPrs = true)}>Show all {data.prs.length} records</button></div>
		{/if}
	{:else}
		<p class="body-m variant pad">No new records this {data.kind}.</p>
	{/if}

	{#if data.topLifts.length}
		<h2 class="section-title">Most trained</h2>
		<ul class="surface-card list rows">
			{#each data.topLifts as l}
				<li>
					<a class="list-item" href="/progress/lift/{l.id}">
						<span class="li-text">
							<span class="li-head">{l.name}</span>
							<span class="li-sup num">{l.best.weight > 0 ? `Best set ${fmtLb(l.best.weight)} × ${l.best.reps}` : `Best set ${l.best.reps}`}</span>
						</span>
						<span class="tfig num">{l.sets}<span class="tunit">sets</span></span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	{#if data.muscles.length}
		<h2 class="section-title">Sets per muscle</h2>
		<section class="surface-card pad">
			<ul class="bars">
				{#each data.muscles as m}
					<li class="bar-row">
						<span class="body-m mname">{m.muscle}</span>
						<span class="track" aria-hidden="true"><span class="done" style="width: {(m.sets / muscleMax) * 100}%"></span></span>
						<span class="title-s num mval">{m.sets}</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if data.body}
		<h2 class="section-title">Body weight</h2>
		<a class="surface-card bodycard" href="/body">
			<span class="li-text">
				<span class="li-head num">{fmtLb(data.body.first.value)} → {fmtLb(data.body.last.value)} lb</span>
				<span class="li-sup num">{dayNoYear(data.body.first.date)} to {dayNoYear(data.body.last.date)}</span>
			</span>
			<span class="tfig num">{data.body.change > 0 ? '+' : data.body.change < 0 ? '−' : '±'}{fmtLb(Math.abs(data.body.change))}<span class="tunit">lb</span></span>
		</a>
	{/if}
</main>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: 0 var(--gutter) 32px;
	}
	.pad {
		padding: 20px;
	}
	.tiles {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
		margin-top: 8px;
	}
	.tile {
		padding: 16px 18px;
		border-radius: var(--shape-lg);
		background: var(--c-card);
		min-width: 0;
	}
	.tile.ride {
		background: var(--md-ride-container);
	}
	.tile.ride .label-l,
	.tile.ride .body-s {
		color: var(--md-on-ride-container);
	}
	.tile.ride .tval {
		color: var(--c-metric);
	}
	.tile.game {
		background: var(--c-ember);
	}
	.tile.game .label-l,
	.tile.game .body-s {
		color: var(--md-on-tertiary-container);
	}
	.tile.game .tval {
		color: var(--c-orange);
	}
	.tval {
		margin: 2px 0;
		font-size: 40px;
		line-height: 1.1;
		font-weight: 600;
		letter-spacing: -0.02em;
		color: var(--c-ink);
	}
	.yearlink {
		padding: 16px 4px 0;
	}
	.yearlink a {
		color: var(--c-link);
	}
	/* month bars */
	.months {
		display: grid;
		grid-template-columns: repeat(12, 1fr);
		gap: 6px;
		height: 140px;
	}
	.mcol {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
	}
	.mbar {
		flex: 1;
		width: 100%;
		max-width: 22px;
		display: flex;
		flex-direction: column-reverse;
		gap: 2px;
		border-radius: 6px;
		background: var(--c-raised);
		overflow: hidden;
	}
	.seg {
		display: block;
		width: 100%;
	}
	.seg.lift {
		background: var(--c-ink);
	}
	.seg.ride {
		background: var(--c-metric);
	}
	.legend {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 12px;
	}
	.sw {
		display: inline-block;
		width: 12px;
		height: 12px;
		border-radius: 3px;
	}
	.sw.ride {
		margin-left: 10px;
		background: var(--c-metric);
	}
	.sw.lift {
		background: var(--c-ink);
	}
	/* lists */
	.rows {
		padding: 8px 0;
	}
	.rows li + li {
		border-top: 1px solid var(--c-line);
	}
	.rows .list-item {
		min-height: 64px;
	}
	.lead {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		flex: 0 0 auto;
		border-radius: var(--shape-full);
		background: var(--c-control);
		color: var(--c-ink);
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
	.tfig {
		font-size: 22px;
		font-weight: 600;
		color: var(--c-ink);
		white-space: nowrap;
	}
	.tunit {
		margin-left: 3px;
		font-size: 15px;
		font-weight: 400;
		color: var(--c-muted);
	}
	.more {
		display: flex;
		justify-content: center;
		padding: 16px 0 0;
	}
	/* muscle bars */
	.bars {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.bar-row {
		display: grid;
		grid-template-columns: 96px 1fr 48px;
		align-items: center;
		gap: 12px;
	}
	.mname {
		color: var(--c-ink);
	}
	.mval {
		text-align: right;
	}
	.track {
		position: relative;
		height: 10px;
		border-radius: var(--shape-full);
		background: var(--c-raised);
	}
	.track .done {
		position: absolute;
		inset: 0 auto 0 0;
		border-radius: var(--shape-full);
		background: var(--c-ink);
	}
	.bodycard {
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 72px;
		padding: 8px 20px;
		color: var(--c-ink);
		text-decoration: none;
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
</style>
