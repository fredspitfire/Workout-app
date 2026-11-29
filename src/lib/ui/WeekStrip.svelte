<script lang="ts">
	import Icon from './Icon.svelte';
	import { KIND_ICON, wdShort, dayNum, type DayView } from './week';

	let { days }: { days: DayView[] } = $props();

	const kindName = { lift: 'Lift', ride: 'Ride', game: 'Hockey', busy: 'Busy evening', rest: 'Rest' };
	const label = (d: DayView) =>
		`${wdShort(d.date)} ${dayNum(d.date)}: ${d.game ? d.game : d.sessions.map((s) => s.label).join(', ') || kindName[d.kind]}${d.isToday ? ' (today)' : ''}`;
</script>

<a class="strip" href="/plan" aria-label="This week — open the plan">
	{#each days as d}
		{@const done = d.sessions.length > 0 && d.sessions.every((s) => s.status === 'completed')}
		<span class="day kind-{d.kind}" class:today={d.isToday} class:past={d.isPast} title={label(d)}>
			<span class="wd label-m">{wdShort(d.date).slice(0, 1)}</span>
			<span class="num title-s">{dayNum(d.date)}</span>
			<span class="glyph" class:filled={d.kind !== 'rest' && d.kind !== 'busy'} class:done>
				<Icon name={done ? 'check' : KIND_ICON[d.kind]} size={18} />
			</span>
		</span>
	{/each}
</a>

<style>
	.strip {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 4px;
		margin: 0 var(--gutter);
		padding: 8px 4px 12px;
		border-radius: 12px;
		border: 1px solid var(--s-graphite);
		background: var(--s-carbon);
		color: inherit;
		text-decoration: none;
	}
	.day {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
	}
	.wd {
		color: var(--md-on-surface-variant);
	}
	.num {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: var(--shape-full);
		font-variant-numeric: tabular-nums;
	}
	.today .num {
		background: var(--md-primary);
		color: var(--md-on-primary);
	}
	.today .wd {
		color: var(--s-chalk);
		font-weight: 500;
	}
	.glyph {
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border-radius: var(--shape-md);
		color: var(--k);
		border: 1px dashed transparent;
	}
	.glyph.filled {
		background: var(--k-c);
		border: 1px solid color-mix(in srgb, var(--k) 35%, var(--s-graphite));
		color: var(--k);
	}
	.kind-busy .glyph {
		border-color: var(--s-grey-3);
	}
	.kind-rest .glyph {
		opacity: 0.45;
	}
	.glyph.done {
		background: var(--k);
		color: var(--k-on);
	}
	.past:not(.today) {
		opacity: 0.6;
	}
</style>
