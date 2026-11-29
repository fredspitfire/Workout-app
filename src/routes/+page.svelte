<script lang="ts">
	import { enhance } from '$app/forms';
	import { generateRamp } from '$lib/engine';
	import AppBar from '$lib/ui/AppBar.svelte';
	import Icon from '$lib/ui/Icon.svelte';
	import Sheet from '$lib/ui/Sheet.svelte';
	import WeekStrip from '$lib/ui/WeekStrip.svelte';
	import AdjustSheet from '$lib/ui/AdjustSheet.svelte';
	import { buildWeek, phaseLabel, GOAL_LABELS, CHECKIN_LABELS, dayLong, wdShort, wahooIntent } from '$lib/ui/week';

	let { data } = $props();

	const splitLabels: Record<string, string> = {
		auto: 'Auto split',
		fullbody: 'Full body',
		upper_lower: 'Upper / Lower',
		ppl: 'Push / Pull / Legs'
	};

	const days = $derived(buildWeek({ ...data, week: data.week }));
	const subtitle = $derived(
		[dayLong(data.today), data.block ? `${phaseLabel(data.block.currentPhase)}, week ${data.block.currentWeekIndex + 1}` : null]
			.filter(Boolean)
			.join(' · ')
	);
	const nextSession = $derived(data.week.find((w) => w.date > data.today && w.status === 'planned'));
	const todayGame = $derived(days.find((d) => d.isToday)?.game ?? null);
	const kind = $derived(data.session ? (data.session.kind === 'lift' ? 'lift' : 'ride') : todayGame ? 'game' : 'rest');

	function ramp(ex: (typeof data.exercises)[number]) {
		return generateRamp(ex.topWeight, ex.repMax, ex.sets, ex.perSetIncrement ?? ex.increment, ex.increment);
	}
	const fmtS = (s: number) =>
		s % 60 === 0 ? `${s / 60} min` : s > 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} s`;

	/** Ride steps, with the work/recover pairs collapsed into one line. */
	const steps = $derived.by(() => {
		if (!data.ride) return [];
		const all = data.ride.rx.steps;
		const work = all.filter((s) => s.type === 'work');
		const rec = all.find((s) => s.type === 'recover');
		const out: { label: string; detail: string; zone: number }[] = [];
		let shown = false;
		for (const s of all) {
			if (s.type === 'work' || s.type === 'recover') {
				if (shown) continue;
				shown = true;
				out.push({
					label: `${work.length} × ${fmtS(work[0].seconds)} hard`,
					detail: `${s.hrLow ? `HR ${s.hrLow}+ · ` : ''}RPE ${s.rpe}${rec ? ` · ${fmtS(rec.seconds)} easy between` : ''}`,
					zone: 4
				});
				continue;
			}
			out.push({
				label: s.label,
				detail: `${fmtS(s.seconds)} · ${s.hrLow && s.hrHigh ? `HR ${s.hrLow}–${s.hrHigh}` : s.hrHigh ? `HR under ${s.hrHigh + 1}` : ''}${s.hrLow || s.hrHigh ? ' · ' : ''}RPE ${s.rpe}`,
				zone: s.type === 'steady' ? 2 : s.type === 'test' ? 4 : 1
			});
		}
		return out;
	});

	let logSheet = $state<Sheet>();
	let adjust = $state<AdjustSheet>();

	const checkins = $derived([
		['planned', 'As planned'],
		['tired', 'Tired'],
		['short', 'Short on time'],
		['skip', 'Can’t today'],
		...(data.session?.kind === 'lift' || data.ride?.kind !== 'z2' ? [['sore', 'Sore legs']] : [])
	]);
	let pendingCheckin = $state<string | null>(null);
</script>

<svelte:head><title>Today · Coach</title></svelte:head>

<AppBar title="Today" {subtitle} />

<main>
	{#if !data.block}
		<section class="hero kind-lift">
			<span class="hero-icon"><Icon name="lift" size={28} /></span>
			<h2 class="headline-s">Ready when you are</h2>
			<p class="body-m">Generate your first block. The engine lays out this week around your games, starting from your real working weights.</p>
			<ul class="list facts">
				<li class="list-item"><span class="li-text"><span class="li-sup">Goal</span><span class="li-head">{GOAL_LABELS[data.profile.currentGoal] ?? data.profile.currentGoal}</span></span></li>
				<li class="list-item"><span class="li-text"><span class="li-sup">Structure</span><span class="li-head">{splitLabels[data.profile.splitType]}</span></span></li>
				<li class="list-item"><span class="li-text"><span class="li-sup">Each week</span><span class="li-head">{data.profile.sessionsPerWeek} lifts · {data.profile.ridesPerWeek} rides</span></span></li>
			</ul>
			<form method="POST" action="?/generate" use:enhance>
				<button class="btn filled large block k" type="submit">Generate my plan</button>
			</form>
		</section>
	{:else}
		<WeekStrip {days} />

		{#if data.session && data.session.status !== 'completed'}
			<section class="checkin" aria-label="How are you today?">
				<div class="chips" role="group">
					{#each checkins as [level, label], i}
						{#if i === 1}
							<button type="button" class="chip tall with-lead" onclick={() => adjust?.open()}>
								<Icon name="sparkle" size={18} />Something else…
							</button>
						{/if}
						{@const on = (pendingCheckin ?? data.session.checkin ?? 'planned') === level}
						<form
							method="POST"
							action="?/checkin"
							use:enhance={() => {
								pendingCheckin = level;
								return async ({ update }) => {
									await update();
									pendingCheckin = null;
								};
							}}
						>
							<input type="hidden" name="sessionId" value={data.session.id} />
							<input type="hidden" name="level" value={level} />
							<button type="submit" class="chip tall" class:selected={on} aria-pressed={on}>
								<span class="chip-check"><Icon name="check" size={18} /></span>{label}
							</button>
						</form>
					{/each}
				</div>
			</section>
		{/if}

		{#if data.session?.kind === 'lift'}
			{@const done = data.session.status === 'completed'}
			<section class="hero kind-lift" class:live={!done}>
				<div class="hero-head">
					<span class="hero-icon"><Icon name={done ? 'check' : 'lift'} size={28} /></span>
					<div>
						<h2 class="headline-s">{data.session.template ?? 'Lift'}</h2>
						<p class="body-m meta">{data.exercises.length} exercises{data.session.checkin ? ` · ${CHECKIN_LABELS[data.session.checkin]}` : ''}</p>
					</div>
				</div>
				{#each data.liftNotes as n}<p class="note body-m"><Icon name="info" size={20} />{n}</p>{/each}
				<ul class="list exlist">
					{#each data.exercises as ex}
						{@const r = ex.type === 'ramp' ? ramp(ex) : null}
						<li class="list-item">
							<span class="li-text">
								<span class="li-head">{ex.name}</span>
								<span class="li-sup num">
									{#if r}{r.sets[0].weight} → {r.topWeight} × {ex.repMax} · {r.sets.length} sets{:else}{ex.sets} × {ex.repMin}–{ex.repMax}{/if}
								</span>
							</span>
							<span class="li-trail num weight">{ex.topWeight}<small> lb</small></span>
						</li>
					{/each}
				</ul>
				{#if done}
					<p class="donebar title-m"><Icon name="check_circle" />Workout complete</p>
				{/if}
			</section>
		{:else if data.session && data.ride}
			{@const rx = data.ride.rx}
			{@const done = data.session.status === 'completed'}
			<section class="hero kind-ride" class:live={!done}>
				<div class="hero-head">
					<span class="hero-icon"><Icon name={done ? 'check' : 'ride'} size={28} /></span>
					<div>
						<h2 class="headline-s">{rx.title}</h2>
						<p class="body-m meta">{rx.minutes} min{data.session.checkin ? ` · ${CHECKIN_LABELS[data.session.checkin]}` : ''}</p>
					</div>
				</div>
				<p class="target num"><Icon name="heart" size={22} />{rx.targetLabel}</p>
				<ol class="steps">
					{#each steps as s}
						<li>
							<span class="zchip z{s.zone}">Z{s.zone}</span>
							<span class="li-text"><span class="title-s">{s.label}</span><span class="body-s meta">{s.detail}</span></span>
						</li>
					{/each}
				</ol>
				{#each rx.notes as n}<p class="note body-m"><Icon name="info" size={20} />{n}</p>{/each}
				{#if done}
					<p class="donebar title-m"><Icon name="check_circle" />Ride complete</p>
				{:else}
					<div class="textacts">
						<a class="btn text k-text with-icon" href={wahooIntent(data.profile.wahooPackage)}><Icon name="open" size={18} />Open Wahoo</a>
						<button class="btn text k-text" type="button" onclick={() => logSheet?.open()}>Log by hand</button>
						{#if data.ride.kind === 'z2' && data.zones?.estimated}
							<form method="POST" action="?/zoneTest" use:enhance>
								<input type="hidden" name="sessionId" value={data.session.id} />
								<button class="btn text k-text" type="submit">Do the zone test instead</button>
							</form>
						{/if}
					</div>
				{/if}
			</section>
		{:else}
			<section class="hero kind-{kind}">
				<div class="hero-head">
					<span class="hero-icon"><Icon name={kind === 'game' ? 'game' : 'rest'} size={28} /></span>
					<div>
						<h2 class="headline-s">{kind === 'game' ? todayGame : 'Rest day'}</h2>
						<p class="body-m meta">{kind === 'game' ? 'Game day — no training planned.' : 'Nothing planned today.'}</p>
					</div>
				</div>
				{#if nextSession}
					<a class="next list-item" href={nextSession.kind === 'lift' ? `/workout?session=${nextSession.id}` : '/plan'}>
						<Icon name={nextSession.kind === 'lift' ? 'lift' : 'ride'} />
						<span class="li-text"><span class="li-sup">Next</span><span class="li-head">{nextSession.label} · {wdShort(nextSession.date)}</span></span>
						{#if nextSession.kind === 'lift'}<span class="label-l">Start now</span>{/if}
						<Icon name="chevron" />
					</a>
				{:else}
					<p class="body-m">Every session this week is done. The next week starts when this one wraps.</p>
				{/if}
			</section>
		{/if}
	{/if}
</main>

{#if data.block}
	{#if data.session && data.session.status !== 'completed'}
		<!-- The primary action of the day is the FAB, always in reach. -->
		{#if data.session.kind === 'lift'}
			<a class="fab kind-lift" href="/workout?session={data.session.id}"><Icon name="play" /><span class="label-l">Start workout</span></a>
		{:else}
			<a class="fab kind-ride" href="/ride?session={data.session.id}"><Icon name="play" /><span class="label-l">Start ride</span></a>
		{/if}
	{:else}
		<button class="fab" type="button" onclick={() => adjust?.open()}>
			<Icon name="sparkle" />
			<span class="label-l">Adjust</span>
		</button>
	{/if}
	<AdjustSheet bind:this={adjust} />
{/if}

{#if data.session && data.ride}
	{@const rx = data.ride.rx}
	<Sheet bind:this={logSheet} title="Log this ride">
		<form
			method="POST"
			action="?/logRide"
			class="logform"
			use:enhance={() =>
				async ({ update, result }) => {
					await update();
					if (result.type === 'success') logSheet?.close();
				}}
		>
			<input type="hidden" name="sessionId" value={data.session.id} />
			<label class="field"><input type="number" inputmode="numeric" name="minutes" min="1" max="600" value={rx.minutes} required /><span class="label">Minutes</span></label>
			<label class="field"><input type="number" inputmode="numeric" name="avgHr" min="40" max="230" /><span class="label">Average HR</span></label>
			<label class="field"><input type="number" inputmode="numeric" name="maxHr" min="40" max="230" /><span class="label">Max HR</span></label>
			{#if rx.kind === 'z2'}
				<label class="field"><input type="number" inputmode="numeric" name="secondHalfAvgHr" min="40" max="230" /><span class="label">2nd-half average HR</span></label>
			{:else if rx.kind === 'lthr_test'}
				<label class="field"><input type="number" inputmode="numeric" name="testAvgHr" min="40" max="230" /><span class="label">Average HR, last 20 min</span></label>
			{:else}
				<label class="check"><input type="checkbox" name="completedAllReps" checked /><span class="body-l">Finished every rep</span></label>
			{/if}
			<fieldset class="rpe">
				<legend class="title-s">How hard was it? (1–10)</legend>
				<div class="rpe-row">
					{#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as r}
						<label><input class="chip-input" type="radio" name="rpe" value={r} /><span class="chip rpe-chip">{r}</span></label>
					{/each}
				</div>
			</fieldset>
			<button class="btn filled large block" type="submit">Save ride</button>
		</form>
	</Sheet>
{/if}

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-top: 4px;
		padding-bottom: 72px; /* clear the Adjust FAB */
	}
	.checkin {
		padding: 0 var(--gutter);
	}
	.chips {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		scrollbar-width: none;
		margin: 0 calc(-1 * var(--gutter));
		padding: 0 var(--gutter) 2px;
	}
	.chips > :global(*) {
		flex: 0 0 auto;
	}
	.chips::-webkit-scrollbar {
		display: none;
	}

	/* hero: tonight's session — a carbon card, its kind a faint tint; the live card gets the mint border */
	.hero {
		margin: 0 var(--gutter);
		padding: 20px;
		border-radius: var(--shape-lg);
		background: var(--k-c);
		color: var(--k-on-c);
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.hero-head {
		display: flex;
		align-items: center;
		gap: 16px;
	}

	.hero-icon {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		flex: 0 0 auto;
		border-radius: 50%;
		background: var(--k-c);
		color: var(--k);
	}
	.kind-lift .hero-icon {
		background: var(--c-control);
	}
	.kind-ride .hero-icon {
		background: color-mix(in srgb, var(--c-metric) 16%, transparent);
	}
	.kind-game .hero-icon {
		background: color-mix(in srgb, var(--c-orange) 30%, transparent);
	}
	.kind-rest .hero-icon,
	.kind-busy .hero-icon {
		background: var(--c-control);
		color: var(--c-muted);
	}
	.meta {
		opacity: 0.8;
	}
	.note {
		display: flex;
		gap: 12px;
		align-items: flex-start;
	}
	.note :global(.icon) {
		margin-top: -1px;
		opacity: 0.8;
	}
	.hero .list-item {
		padding-left: 0;
		padding-right: 0;
		min-height: 48px;
		padding-top: 4px;
		padding-bottom: 4px;
		border-top: 1px solid color-mix(in srgb, var(--k-on-c) 14%, transparent);
	}
	.hero .li-sup {
		color: inherit;
		opacity: 0.78;
	}
	.hero .li-trail.weight {
		color: inherit;
		font-size: 28px;
		line-height: 1.14;
		font-weight: 600;
		letter-spacing: -0.005em;
	}
	.hero .weight small {
		margin-left: 2px;
		font-size: 14px;
		font-weight: 400;
		opacity: 0.75;
	}
	.facts .list-item {
		min-height: 56px;
	}
	.target {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 36px;
		line-height: 1.1;
		font-weight: 600;
		letter-spacing: -0.005em;
		color: var(--k-on-c);
	}
	.target :global(.icon) {
		color: var(--k);
	}
	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.steps li {
		display: flex;
		gap: 12px;
		align-items: center;
	}
	.steps .li-text {
		display: flex;
		flex-direction: column;
	}
	/* zone chip: teaches the colour-to-zone map the ride timer floods with */
	.zchip {
		display: grid;
		place-items: center;
		flex: 0 0 auto;
		width: 38px;
		height: 26px;
		border-radius: var(--shape-full);
		color: var(--on-zone);
		font-size: 13px;
		font-weight: 500;
		background: var(--zone-2);
	}
	.zchip.z1 {
		background: var(--zone-1);
	}
	.zchip.z4 {
		background: var(--zone-4);
	}
	.btn.k {
		background: var(--k);
		color: var(--k-on);
	}
	.btn.k-text {
		color: var(--k-on-c);
	}
	.chip.with-lead {
		padding-left: 8px;
	}
	.textacts {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin: -8px -12px -8px;
	}
	.donebar {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 56px;
		border-radius: var(--shape-full);
		background: color-mix(in srgb, var(--k) 20%, transparent);
	}
	.next {
		margin: 0 -8px;
		padding: 10px 18px;
		border-radius: var(--shape-lg);
		background: var(--md-surface-container-high);
		color: var(--md-on-surface);
	}
	.next::after {
		border-radius: inherit;
	}

	/* extended FAB */
	.fab {
		position: fixed;
		right: max(16px, calc((100% - 640px) / 2 + 16px));
		bottom: calc(var(--nav-h) + 16px + env(safe-area-inset-bottom));
		z-index: 25;
		display: inline-flex;
		align-items: center;
		gap: 12px;
		height: 56px;
		padding: 0 20px 0 16px;
		border: none;
		border-radius: var(--shape-btn);
		background: var(--c-control);
		color: var(--c-ink);
		cursor: pointer;
		isolation: isolate;
		overflow: hidden;
	}
	a.fab {
		text-decoration: none;
	}
	/* the day's main action: the only mint fill on the screen */
	.fab.kind-lift,
	.fab.kind-ride {
		background: var(--c-action);
		color: var(--c-on-action);
		font-weight: 600;
	}
	.fab::after {
		content: '';
		position: absolute;
		inset: 0;
		background: currentColor;
		opacity: 0;
		z-index: -1;
		transition: opacity 0.15s;
	}
	.fab:hover::after {
		opacity: 0.08;
	}
	.fab:active::after {
		opacity: 0.12;
	}

	/* log ride sheet */
	.logform {
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding-top: 12px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
	}
	.check input {
		width: 20px;
		height: 20px;
	}
	.rpe {
		border: none;
		margin: 0;
		padding: 0;
	}
	.rpe legend {
		padding: 0;
		margin-bottom: 8px;
	}
	.rpe-row {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 8px;
	}
	.rpe-row label {
		display: contents;
	}
	.rpe-chip {
		justify-content: center;
		min-height: 48px;
		padding: 0;
		font-variant-numeric: tabular-nums;
	}
	input:checked + .rpe-chip {
		padding-left: 0;
	}
</style>
