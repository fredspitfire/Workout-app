<script lang="ts">
	import AppBar from '$lib/ui/AppBar.svelte';
	import Icon from '$lib/ui/Icon.svelte';

	let { data } = $props();

	const PAGE = 10;
	let shown = $state(PAGE);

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
	const imported = (d: Day) => d.exercises.length > 0 && d.exercises.every((e) => e.source === 'jefit_import');
</script>

<svelte:head><title>History · Coach</title></svelte:head>

<AppBar title="History" subtitle={data.days.length ? `Your last ${data.days.length} training days` : undefined} />

<main>
	{#if data.days.length === 0}
		<div class="empty">
			<span class="empty-icon"><Icon name="history" size={32} /></span>
			<p class="title-m">Nothing logged yet</p>
			<p class="body-m variant">Finished workouts and rides show up here.</p>
		</div>
	{:else}
		{#each data.days.slice(0, shown) as day}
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
					{#if day.exercises.length}
						<div class="session kind-lift">
							<span class="lead"><Icon name="lift" size={20} /></span>
							<span class="s-text">
								<span class="title-m">Lift · {day.exercises.length} exercise{day.exercises.length === 1 ? '' : 's'}</span>
								{#if imported(day)}<span class="body-m variant">Imported from JEFIT</span>{/if}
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
		{#if shown < data.days.length}
			<div class="more">
				<button class="btn tonal" type="button" onclick={() => (shown += PAGE)}>Show older days</button>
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
	.dayhead {
		position: sticky;
		top: calc(64px + env(safe-area-inset-top));
		z-index: 5;
		padding: 16px 4px 8px;
		color: var(--s-ash);
		background: var(--s-abyss);
		font-size: 12px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.daycard {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 8px 0;
		border-radius: 12px;
		border: 1px solid var(--s-graphite);
		background: var(--s-carbon);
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
	.lead {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		flex: 0 0 auto;
		border-radius: var(--shape-full);
		border: 1px solid color-mix(in srgb, var(--k) 40%, var(--s-graphite));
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
