<script lang="ts">
	import AppBar from '$lib/ui/AppBar.svelte';
	import Icon from '$lib/ui/Icon.svelte';

	let { data } = $props();

	const dayName = (date: string) =>
		new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
	const compact = (sets: { weight: number; reps: number }[]) =>
		sets.map((s) => (s.weight ? `${s.weight}×${s.reps}` : `${s.reps}`)).join(' · ');
	const rideName: Record<string, string> = {
		z2: 'Zone 2 ride',
		intervals: 'Intervals',
		shift: 'Shift intervals',
		lthr_test: 'Zone test',
		other: 'Ride'
	};
	type Day = (typeof data.days)[number];
	const rideDetail = (r: Day['rides'][number]) =>
		[
			`${r.minutes} min`,
			r.avgHr ? `avg ${r.avgHr} bpm` : null,
			r.drift !== null && r.drift !== undefined ? `drift ${r.drift}%` : null,
			r.rpe ? `RPE ${r.rpe}` : null,
			r.zones ? `${Math.round((r.zones.z2 ?? 0) / 60)} min in Z2` : null
		]
			.filter(Boolean)
			.join(' · ');
	const hrDetail = (h: Day['liftHr'][number]) =>
		[`${h.minutes} min`, h.avgHr ? `avg ${h.avgHr}` : null, h.maxHr ? `max ${h.maxHr} bpm` : null].filter(Boolean).join(' · ');
	const imported = (d: Day) => d.exercises.length > 0 && d.exercises.every((e) => e.source === 'jefit_import');
</script>

<svelte:head><title>History · Coach</title></svelte:head>

<AppBar title="History" subtitle={data.days.length ? `Your last ${data.days.length} training days` : undefined} />

<main>
	<a class="bodycard" href="/body">
		<span class="lead"><Icon name="scale" size={20} /></span>
		<span class="s-text">
			<span class="title-m">Body</span>
			<span class="body-m variant num">
				{data.body
					? `${Number(data.body.value.toFixed(1))} lb · ${new Date(data.body.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
					: 'Track weight and measurements'}
			</span>
		</span>
		<Icon name="chevron" size={20} />
	</a>
	{#if data.days.length === 0}
		<div class="empty">
			<span class="empty-icon"><Icon name="history" size={32} /></span>
			<p class="title-m">Nothing logged yet</p>
			<p class="body-m variant">Finished workouts and rides show up here.</p>
		</div>
	{:else}
		{#each data.days as day}
			<section class="day">
				<h2 class="dayhead title-s">{dayName(day.date)}</h2>
				<div class="daycard">
					{#each day.rides as r}
						<div class="session kind-ride">
							<span class="lead"><Icon name="ride" size={20} /></span>
							<span class="s-text">
								<span class="title-m">{rideName[r.kind] ?? 'Ride'}</span>
								<span class="body-m variant num">{rideDetail(r)}{r.source === 'wahoo' ? ' · from Wahoo' : ''}</span>
							</span>
						</div>
					{/each}
					{#each day.importedCardio as c}
						<div class="session kind-ride">
							<span class="lead"><Icon name="ride" size={20} /></span>
							<span class="s-text">
								<span class="title-m">{c.name}</span>
								<span class="body-m variant num">{c.minutes ? `${c.minutes} min · ` : ''}imported from JEFIT</span>
							</span>
						</div>
					{/each}
					{#if day.exercises.length || day.liftHr.length}
						<div class="session kind-lift">
							<span class="lead"><Icon name="lift" size={20} /></span>
							<span class="s-text">
								<span class="title-m">Lift{day.exercises.length ? ` · ${day.exercises.length} exercise${day.exercises.length === 1 ? '' : 's'}` : ''}</span>
								{#if imported(day)}<span class="body-m variant">Imported from JEFIT</span>{/if}
								{#each day.liftHr as h}
									<span class="body-m variant num hr"><Icon name="heart" size={16} />{hrDetail(h)}{h.source === 'wahoo' ? ' · from Wahoo' : ''}</span>
								{/each}
							</span>
						</div>
						<ul class="exrows">
							{#each day.exercises as ex}
								<li>
									<span class="body-l">{ex.name}</span>
									<span class="body-m variant num">{compact(ex.sets)}</span>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</section>
		{/each}
		{#if data.hasMore}
			<div class="more">
				<a class="btn tonal" href="?n={data.n + 40}" data-sveltekit-noscroll data-sveltekit-replacestate>Show older days</a>
			</div>
		{/if}
	{/if}
</main>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: 0 var(--gutter);
	}
	.bodycard {
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 72px;
		margin-top: 8px;
		padding: 8px 16px;
		border-radius: var(--shape-lg);
		background: var(--c-card);
		color: var(--c-ink);
		text-decoration: none;
	}
	.bodycard .s-text {
		flex: 1;
	}
	.bodycard:active {
		background: var(--c-raised);
	}
	.dayhead {
		position: sticky;
		top: calc(64px + env(safe-area-inset-top));
		z-index: 5;
		padding: 16px 4px 8px;
		color: var(--c-ink);
		background: var(--c-bg);
		font-size: 17px;
		font-weight: 600;
	}
	.daycard {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 8px 0;
		border-radius: var(--shape-lg);
		background: var(--c-card);
	}
	.session {
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 64px;
		padding: 8px 16px;
	}
	.s-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.hr {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.lead {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		flex: 0 0 auto;
		border-radius: var(--shape-full);
		background: var(--c-control);
		color: var(--k);
	}
	.exrows {
		list-style: none;
		margin: 0;
		padding: 0 16px 8px 72px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.exrows li {
		display: flex;
		flex-direction: column;
	}
	.more {
		display: flex;
		justify-content: center;
		padding: 24px 0 8px;
	}
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		padding: 64px var(--gutter);
		text-align: center;
	}
	.empty-icon {
		display: grid;
		place-items: center;
		width: 72px;
		height: 72px;
		margin-bottom: 8px;
		border-radius: var(--shape-full);
		background: var(--md-surface-container-high);
		color: var(--md-on-surface-variant);
	}
</style>
