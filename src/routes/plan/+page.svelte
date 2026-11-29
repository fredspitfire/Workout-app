<script lang="ts">
	import { enhance } from '$app/forms';
	import AppBar from '$lib/ui/AppBar.svelte';
	import Icon from '$lib/ui/Icon.svelte';
	import Sheet from '$lib/ui/Sheet.svelte';
	import AdjustSheet from '$lib/ui/AdjustSheet.svelte';
	import { buildWeek, PHASES, phaseLabel, GOAL_LABELS, CHECKIN_LABELS, wdShort, dayNum, dayShort } from '$lib/ui/week';

	let { data } = $props();

	const days = $derived(buildWeek(data));
	const unplaced = $derived(data.week.filter((w) => w.status === 'skipped'));
	const subtitle = $derived(
		data.block
			? `${GOAL_LABELS[data.profile.currentGoal] ?? data.profile.currentGoal} · ${phaseLabel(data.block.currentPhase)}, week ${data.block.currentWeekIndex + 1}`
			: 'No block yet'
	);
	const phaseIdx = $derived(PHASES.findIndex((p) => p.id === data.block?.currentPhase));
	const syncAgo = $derived(
		data.calendar.lastSync ? Math.max(0, Math.round((Date.now() - data.calendar.lastSync) / 60000)) : null
	);

	let gameSheet = $state<Sheet>();
	let newBlockSheet = $state<Sheet>();
	let adjust = $state<AdjustSheet>();
</script>

<svelte:head><title>Plan · Coach</title></svelte:head>

<AppBar title="Plan" {subtitle} />

<main>
	{#if !data.block}
		<p class="body-l empty">No plan yet. Generate one from <a href="/">Today</a>.</p>
	{:else}
		<h2 class="section-title">This week</h2>
		<ol class="agenda">
			{#each days as d}
				<li class="day" class:today={d.isToday} class:past={d.isPast}>
					<span class="date">
						<span class="label-m wd">{wdShort(d.date)}</span>
						<span class="title-l dn num">{dayNum(d.date)}</span>
					</span>
					<span class="items">
						{#if d.game}
							<span class="item kind-game"><span class="glyph"><Icon name="game" size={20} /></span><span class="body-l">{d.game}</span></span>
						{/if}
						{#each d.sessions as s}
							{@const k = s.kind === 'lift' ? 'lift' : 'ride'}
							{@const done = s.status === 'completed'}
							<a class="item kind-{k} link" href={s.kind === 'lift' ? `/workout?session=${s.id}` : d.isToday ? '/' : undefined}>
								<span class="glyph" class:done><Icon name={done ? 'check' : k} size={20} /></span>
								<span class="it-text">
									<span class="body-l">{s.label}</span>
									{#if done || s.checkin}<span class="body-s variant">{done ? 'Done' : CHECKIN_LABELS[s.checkin ?? '']}</span>{/if}
								</span>
							</a>
						{/each}
						{#if d.busy.length}
							<span class="item kind-busy"><span class="glyph"><Icon name="busy" size={20} /></span><span class="it-text"><span class="body-l">Busy evening</span><span class="body-s variant">{d.busy.join(', ')}</span></span></span>
						{/if}
						{#if d.kind === 'rest'}
							<span class="item kind-rest"><span class="body-l variant">Rest</span></span>
						{/if}
					</span>
				</li>
			{/each}
		</ol>
		{#if unplaced.length}
			<p class="banner body-m"><Icon name="info" size={20} />Couldn’t fit {unplaced.map((u) => u.label).join(', ')} this week. The phase extends rather than skipping the work.</p>
		{/if}

		<h2 class="section-title">Games</h2>
		<p class="body-m variant pad">
			{#if !data.calendar.configured}
				Games are added by hand. <a href="/setup">Connect your calendar</a> to pick them up automatically.
			{:else if data.calendar.error}
				<span class="err">Calendar sync failed: {data.calendar.error}</span>
			{:else}
				From your calendar{syncAgo !== null ? `, synced ${syncAgo < 1 ? 'just now' : `${syncAgo} min ago`}` : ''}.
			{/if}
		</p>
		<ul class="list">
			{#each data.games.filter((g) => (g.type ?? 'game') === 'game') as g}
				<li class="list-item">
					<span class="lead kind-game"><Icon name="game" size={20} /></span>
					<span class="li-text"><span class="li-head">{g.label}</span><span class="li-sup">{dayShort(g.date)}{g.source === 'calendar' ? ' · from calendar' : ''}</span></span>
					{#if g.source !== 'calendar'}
						<form method="POST" action="?/removeGame" use:enhance>
							<input type="hidden" name="id" value={g.id} />
							<button class="icon-btn" type="submit" aria-label="Remove {g.label} on {dayShort(g.date)}"><Icon name="delete" /></button>
						</form>
					{/if}
				</li>
			{:else}
				<li class="list-item"><span class="li-text"><span class="li-sup">No upcoming games.</span></span></li>
			{/each}
		</ul>
		<div class="pad">
			<button class="btn outlined with-icon" type="button" onclick={() => gameSheet?.open()}><Icon name="add" size={20} />Add a game</button>
		</div>

		<h2 class="section-title">Heart-rate zones</h2>
		{#if data.zones}
			{@const z = data.zones}
			<div class="zones pad">
				<div class="zbar">
					<span class="seg z1"><b>Z1</b><span class="num">&lt;{z.z2[0]}</span></span>
					<span class="seg z2"><b>Z2</b><span class="num">{z.z2[0]}–{z.z2[1]}</span></span>
					<span class="seg z3"><b>Z3</b><span class="num">{z.z3[0]}–{z.z3[1]}</span></span>
					<span class="seg z4"><b>Z4</b><span class="num">{z.z4[0]}–{z.z4[1]}</span></span>
					<span class="seg z5"><b>Z5</b><span class="num">{z.z5[0]}+</span></span>
				</div>
				<p class="body-m variant">
					{z.estimated ? 'Estimated from your age. A 30-minute zone test replaces the estimate.' : `From your zone test · threshold ${z.lthr}.`}
					The Wahoo app uses the same colours.
				</p>
			</div>
			{#if data.hrmaxSuggestion}
				<form method="POST" action="?/hrmax" use:enhance class="suggest">
					<input type="hidden" name="value" value={data.hrmaxSuggestion} />
					<p class="body-m"><Icon name="heart" size={20} />New max heart rate seen: <b class="num">{data.hrmaxSuggestion}</b>. Use it for your zones?</p>
					<div class="suggest-acts">
						<button class="btn text" name="accept" value="0">Ignore</button>
						<button class="btn filled" name="accept" value="1">Use it</button>
					</div>
				</form>
			{/if}
		{:else}
			<p class="body-m variant pad">Add your age in <a href="/setup">Setup</a> to get heart-rate targets for your rides.</p>
		{/if}

		<h2 class="section-title">Block</h2>
		<ol class="phases pad" aria-label="Mesocycle phases">
			{#each PHASES as p, i}
				<li class:on={i === phaseIdx} class:past={i < phaseIdx}>
					<span class="dot">{#if i < phaseIdx}<Icon name="check" size={16} />{:else}{i + 1}{/if}</span>
					<span class="plabel">{p.label}</span>
				</li>
			{/each}
		</ol>
		<p class="body-m variant pad">
			Started {dayShort(data.block.startDate)}. Each week you do the planned lifts moves you on; a missed week stretches the phase instead.
		</p>
		<div class="pad row">
			<form method="POST" action="?/advance" use:enhance>
				<button class="btn outlined with-icon" type="submit"><Icon name="forward" size={20} />Advance a week</button>
			</form>
			<button class="btn text" type="button" onclick={() => newBlockSheet?.open()}>Start a new block</button>
		</div>
	{/if}
</main>

{#if data.block}
	<button class="fab" type="button" onclick={() => adjust?.open()} aria-label="Adjust your plan">
		<Icon name="sparkle" />
	</button>
	<AdjustSheet bind:this={adjust} />
{/if}

<Sheet bind:this={gameSheet} title="Add a game">
	<form
		method="POST"
		action="?/addGame"
		class="sheetform"
		use:enhance={() =>
			async ({ update, result }) => {
				await update();
				if (result.type === 'success') gameSheet?.close();
			}}
	>
		<label class="field"><input type="date" name="date" required min={data.today} /><span class="label">Date</span></label>
		<label class="field"><input type="text" name="label" value="Hockey" maxlength="60" /><span class="label">Name</span></label>
		<p class="body-m variant">The week re-plans around it: no lifting the day before, and legs stay away from it.</p>
		<button class="btn filled large block" type="submit">Add game</button>
	</form>
</Sheet>

<Sheet bind:this={newBlockSheet} title="Start a new block?">
	<form method="POST" action="?/generate" class="sheetform" use:enhance>
		<p class="body-l">This replaces the current plan with a fresh block at On-Ramp, week 1. Your logged lifts and rides stay, and the weights still come from them.</p>
		<div class="row end">
			<button class="btn text" type="button" onclick={() => newBlockSheet?.close()}>Cancel</button>
			<button class="btn filled" type="submit">Start new block</button>
		</div>
	</form>
</Sheet>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding-bottom: 72px; /* clear the Adjust FAB */
	}
	.pad {
		padding: 0 var(--gutter);
	}
	.empty {
		padding: 32px var(--gutter);
		text-align: center;
	}
	.section-title {
		padding-top: 24px;
	}
	.section-title:first-child {
		padding-top: 8px;
	}

	/* agenda */
	.agenda {
		list-style: none;
		margin: 0;
		padding: 0 var(--gutter);
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.day {
		display: flex;
		gap: 12px;
		padding: 8px 0;
	}
	.day + .day {
		border-top: 1px solid var(--md-outline-variant);
	}
	.date {
		flex: 0 0 48px;
		display: flex;
		flex-direction: column;
		align-items: center;
		padding-top: 4px;
	}
	.wd {
		color: var(--md-on-surface-variant);
		text-transform: uppercase;
	}
	.dn {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: var(--shape-full);
	}
	.today .dn {
		background: var(--md-primary);
		color: var(--md-on-primary);
	}
	.today .wd {
		color: var(--s-chalk);
		font-weight: 500;
	}
	.past .date,
	.past .items {
		opacity: 0.6;
	}
	.items {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		justify-content: center;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		padding: 4px 12px 4px 4px;
		border-radius: 12px;
		border: 1px solid color-mix(in srgb, var(--k) 25%, var(--s-graphite));
		background: var(--k-c);
		color: var(--k-on-c);
		text-decoration: none;
	}
	.item.kind-rest {
		background: transparent;
		border-color: transparent;
		padding-left: 0;
	}
	.item.kind-busy {
		background: transparent;
		border: 1px dashed var(--s-grey-3);
		color: var(--md-on-surface);
	}
	a.item[href] {
		position: relative;
		isolation: isolate;
		overflow: hidden;
	}
	a.item[href]::after {
		content: '';
		position: absolute;
		inset: 0;
		background: currentColor;
		opacity: 0;
		z-index: -1;
		transition: opacity 0.15s;
	}
	a.item[href]:hover::after {
		opacity: 0.08;
	}
	a.item[href]:active::after {
		opacity: 0.12;
	}
	.glyph {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		flex: 0 0 auto;
		border-radius: var(--shape-sm);
		color: var(--k);
	}
	.kind-busy .glyph {
		color: var(--md-on-surface-variant);
	}
	.glyph.done {
		background: var(--k);
		color: var(--k-on);
	}
	.today .dn {
		font-weight: 500;
	}
	.it-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.it-text .body-s {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.banner {
		display: flex;
		gap: 12px;
		align-items: flex-start;
		margin: 12px var(--gutter) 0;
		padding: 12px 16px;
		border-radius: 12px;
		border: 1px solid var(--s-graphite);
		background: var(--s-carbon);
		color: var(--s-ash);
	}

	/* games */
	.list .lead {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: var(--shape-full);
		border: 1px solid color-mix(in srgb, var(--k) 40%, var(--s-graphite));
		color: var(--k);
	}
	.list .list-item {
		padding-right: 4px;
	}
	.err {
		color: var(--md-error);
	}

	/* zones */
	.zones {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.zbar {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 3px;
		border-radius: var(--shape-md);
		overflow: hidden;
	}
	.seg {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 10px 4px;
		text-align: center;
		color: var(--on-zone);
		font-size: 13px;
		line-height: 16px;
	}
	.seg b {
		font-weight: 500;
	}
	.seg.z1 {
		background: var(--zone-1);
	}
	.seg.z2 {
		background: var(--zone-2);
	}
	.seg.z3 {
		background: var(--zone-3);
	}
	.seg.z4 {
		background: var(--zone-4);
	}
	.seg.z5 {
		background: var(--zone-5);
	}
	.suggest {
		margin: 12px var(--gutter) 0;
		padding: 16px 16px 8px;
		border-radius: 12px;
		border: 1px solid var(--s-graphite);
		background: var(--s-carbon);
	}
	.suggest p {
		display: flex;
		gap: 8px;
		align-items: center;
		flex-wrap: wrap;
	}
	.suggest p :global(.icon) {
		color: var(--zone-5);
	}
	.suggest-acts {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 8px;
	}

	/* phases */
	.phases {
		list-style: none;
		margin: 4px 0 12px;
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		position: relative;
	}
	.phases li {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		text-align: center;
		color: var(--md-on-surface-variant);
		position: relative;
	}
	.phases li + li::before {
		content: '';
		position: absolute;
		top: 15px;
		right: 50%;
		width: 100%;
		height: 2px;
		background: var(--md-outline-variant);
		z-index: 0;
	}
	.phases li.past + li::before,
	.phases li.past + li.on::before {
		background: var(--s-grey-1);
	}
	.dot {
		position: relative;
		z-index: 1;
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: var(--shape-full);
		background: var(--md-surface-container-highest);
		font-size: 14px;
		font-weight: 500;
	}
	.phases li.past .dot {
		background: var(--s-grey-1);
		color: var(--s-abyss);
	}
	.phases li.on .dot {
		background: var(--s-abyss);
		color: var(--s-chalk);
		outline: 1px solid var(--s-mint);
	}
	.plabel {
		font-size: 11px;
		line-height: 16px;
		font-weight: 500;
		letter-spacing: 0.2px;
		max-width: 100%;
		overflow-wrap: anywhere;
	}
	.phases li.on {
		color: var(--md-on-surface);
	}
	.phases li.on .plabel {
		font-weight: 500;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-top: 16px;
	}
	.row.end {
		justify-content: flex-end;
	}

	.sheetform {
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding-top: 12px;
	}

	.fab {
		position: fixed;
		right: max(16px, calc((100% - 640px) / 2 + 16px));
		bottom: calc(var(--nav-h) + 16px + env(safe-area-inset-bottom));
		z-index: 25;
		display: grid;
		place-items: center;
		width: 56px;
		height: 56px;
		border: 1px solid var(--s-grey-3);
		border-radius: var(--shape-btn);
		background: var(--s-abyss);
		color: var(--s-chalk);
		cursor: pointer;
	}
</style>
