<script lang="ts">
	import AppBar from '#lib/ui/AppBar.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import { PR_LABEL, fmtLb, fmt1rm } from '#lib/progress.ts';

	let { data } = $props();

	const dayShort = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const dayNoYear = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	const monthName = (ym: string) => new Date(ym + '-01T00:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
	const monthOnly = (ym: string) => new Date(ym + '-01T00:00:00').toLocaleDateString('en-US', { month: 'long' });
	const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
	const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

	// ---- sets per muscle ------------------------------------------------------
	const GROWTH = 12; // low end of 12–20 sets/muscle/week for trained lifters (PLAN.md research, Baz-Valle 2022)
	const scale = $derived(Math.max(20, ...data.week.rows.map((r) => Math.max(r.done, r.planned))));
	const pct = (v: number) => `${Math.min(100, (v / scale) * 100)}%`;

	// ---- recovery --------------------------------------------------------------
	const readyText = (h: number) => (h < 24 ? `~${h} h` : `~${Math.round(h / 24)} day${Math.round(h / 24) === 1 ? '' : 's'}`);

	// ---- records --------------------------------------------------------------
	type Pr = (typeof data.prs)[number];
	const setText = (w: number, r: number, timed: boolean) => (w > 0 ? `${fmtLb(w)} × ${r}` : timed ? `${r} s` : `${plural(r, 'rep')}`);
	const prLine = (p: Pr) =>
		[
			setText(p.set.weight, p.set.weight > 0 ? p.set.reps : p.bwReps, p.timed),
			p.kinds.includes('e1rm') ? `est. 1RM ${fmt1rm(p.e1rm)} lb` : null,
			dayNoYear(p.date)
		]
			.filter(Boolean)
			.join(' · ');

	// ---- lifts ---------------------------------------------------------------
	let showAllLifts = $state(false);
	const yearAgo = $derived(String(Number(data.today.slice(0, 4)) - 1) + data.today.slice(4));
	const recentLifts = $derived(data.lifts.filter((l) => l.lastDate >= yearAgo));
	const shownLifts = $derived(showAllLifts ? data.lifts : recentLifts.length ? recentLifts : data.lifts.slice(0, 12));
</script>

<svelte:head><title>Progress · Coach</title></svelte:head>

<AppBar title="Progress" />

<main>
	<!-- Consistency: streak and calendar -->
	<section class="surface-card hero">
		<div class="streak">
			<p class="figure num">{data.streak.current}</p>
			<div class="streak-text">
				<p class="title-m">week{data.streak.current === 1 ? '' : 's'} in a row</p>
				<p class="body-m variant num">Best {plural(data.streak.best, 'week')} · {data.inYear} sessions this year</p>
			</div>
		</div>

		<div class="calhead">
			<a class="icon-btn" href="?m={data.prevMonth}" aria-label="Previous month" data-sveltekit-reset="false" data-sveltekit-replacestate><Icon name="chevron_left" /></a>
			<p class="title-m">{monthName(data.month)} <span class="variant num">· {plural(data.inMonth, 'day')}</span></p>
			{#if data.nextMonth}
				<a class="icon-btn" href="?m={data.nextMonth}" aria-label="Next month" data-sveltekit-reset="false" data-sveltekit-replacestate><Icon name="chevron" /></a>
			{:else}
				<span class="icon-btn ghost" aria-hidden="true"></span>
			{/if}
		</div>
		<div class="cal" role="grid" aria-label="Training days in {monthName(data.month)}">
			<div class="calrow" role="row">
				{#each WEEKDAYS as w}<span class="wd label-m variant" role="columnheader">{w}</span>{/each}
			</div>
			{#each data.calendar as week}
				<div class="calrow" role="row">
					{#each week as d}
						{#if d}
							<span
								class="cell num"
								class:trained={d.lift || d.ride}
								class:today={d.date === data.today}
								class:future={d.date > data.today}
								role="gridcell"
								aria-label="{dayShort(d.date)}{d.lift ? ', lift' : ''}{d.ride ? ', ride' : ''}{d.game ? ', hockey game' : ''}"
							>
								<span class="n">{Number(d.date.slice(8))}</span>
								<span class="dots">
									{#if d.lift}<i class="dot lift"></i>{/if}
									{#if d.ride}<i class="dot ride"></i>{/if}
									{#if d.game}<i class="dot game"></i>{/if}
								</span>
							</span>
						{:else}
							<span class="cell" role="gridcell"></span>
						{/if}
					{/each}
				</div>
			{/each}
		</div>
		<p class="legend body-s variant"><i class="dot lift"></i>Lift <i class="dot ride"></i>Ride <i class="dot game"></i>Hockey</p>
	</section>

	<!-- Recovery map -->
	<h2 class="section-title">Recovery</h2>
	<section class="surface-card pad">
		<ul class="rmap">
			{#each data.recovery.muscles as m}
				<li class="rtile" class:low={m.pct < 80} aria-label="{m.muscle}: {m.pct}% recovered{m.readyInH ? `, ready in about ${readyText(m.readyInH)}` : ''}">
					<span class="body-s rname">{m.muscle}</span>
					<span class="rpct num">{m.pct}<span class="rsign">%</span></span>
					<span class="rbar" aria-hidden="true"><span style="width: {m.pct}%"></span></span>
					<span class="body-s variant num rready">{m.readyInH ? `in ${readyText(m.readyInH)}` : 'ready'}</span>
				</li>
			{/each}
		</ul>
		<p class="body-s variant note">
			An estimate from your last few days of sets, hockey and rides: hard work fades over about 3 days for big muscles and 2 for small
			ones.{data.recovery.checkin ? ` Counting your “${data.recovery.checkin}” check-in, so a bit slower today.` : ''}
		</p>
	</section>

	<!-- Sets per muscle this week -->
	<h2 class="section-title">Sets per muscle</h2>
	<section class="surface-card pad">
		<p class="body-m variant num">This plan week, {dayNoYear(data.week.from)} – {dayNoYear(data.week.to)}</p>
		{#if data.week.rows.length}
			<ul class="bars">
				{#each data.week.rows as r}
					<li class="bar-row">
						<span class="body-m mname">{r.muscle}</span>
						<span class="track" aria-hidden="true">
							{#if r.planned}<span class="planned" style="width: {pct(r.planned)}"></span>{/if}
							<span class="done" style="width: {pct(r.done)}"></span>
							<span class="growth" style="left: {pct(GROWTH)}"></span>
						</span>
						<span class="title-s num mval" aria-label="{r.done} of {r.planned} planned sets">{r.done}{#if r.planned}<span class="variant">{` / ${r.planned}`}</span>{/if}</span>
					</li>
				{/each}
			</ul>
			<p class="legend body-s variant"><i class="sw done"></i>Done <i class="sw planned"></i>Planned <i class="sw growth"></i>{GROWTH} sets</p>
			<p class="body-s variant note">{GROWTH}–20 hard sets a week per muscle is the usual range for growth in trained lifters. Strength and hockey-season weeks can sit lower on purpose: much less still maintains muscle.</p>
		{:else}
			<p class="body-m variant note">Nothing planned or logged yet this week.</p>
		{/if}
		{#if data.week.untouched.length && data.week.rows.length}
			<p class="body-s variant note">Not trained this week: {data.week.untouched.join(', ')}.</p>
		{/if}
	</section>

	<!-- Records -->
	<h2 class="section-title">Records</h2>
	{#if data.prs.length}
		<ul class="surface-card list rows">
			{#each data.prs as p}
				<li>
					<a class="list-item" href="/progress/lift/{p.id}">
						<span class="lead"><Icon name="trophy" size={20} /></span>
						<span class="li-text">
							<span class="li-head">{p.name}</span>
							<span class="li-sup num">{prLine(p)}</span>
						</span>
						<span class="badges">
							{#each p.kinds as k}<span class="badge label-m">{PR_LABEL[k]}</span>{/each}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="body-m variant pad">Beat a weight or an estimated 1RM and it shows up here.</p>
	{/if}

	<!-- Lifts -->
	<h2 class="section-title">Lifts</h2>
	<ul class="surface-card list rows">
		{#each shownLifts as l}
			<li>
				<a class="list-item" href="/progress/lift/{l.id}">
					<span class="li-text">
						<span class="li-head">{l.name}</span>
						<span class="li-sup num">{[l.muscle, plural(l.sessions, 'session'), `last ${dayShort(l.lastDate)}`].filter(Boolean).join(' · ')}</span>
					</span>
					{#if l.e1rm}
						<span class="trail num"><span class="tfig">{fmt1rm(l.e1rm)}</span><span class="tcap">est. 1RM</span></span>
					{:else if l.bwReps}
						<span class="trail num"><span class="tfig">{l.bwReps}</span><span class="tcap">{l.timed ? 'best s' : 'best reps'}</span></span>
					{/if}
					<Icon name="chevron" size={20} />
				</a>
			</li>
		{/each}
	</ul>
	{#if !showAllLifts && shownLifts.length < data.lifts.length}
		<div class="more">
			<button class="btn tonal" type="button" onclick={() => (showAllLifts = true)}>Show all {data.lifts.length} lifts</button>
		</div>
	{/if}

	<!-- Reviews -->
	<h2 class="section-title">Reviews</h2>
	<ul class="surface-card list rows">
		{#each [{ p: data.reviews.thisMonth, label: `${monthOnly(data.reviews.thisMonth)} so far` }, { p: data.reviews.lastMonth, label: monthName(data.reviews.lastMonth) }, { p: data.reviews.thisYear, label: `${data.reviews.thisYear} so far` }, { p: data.reviews.lastYear, label: data.reviews.lastYear }] as r}
			<li>
				<a class="list-item" href="/progress/review?p={r.p}">
					<span class="li-text"><span class="li-head">{r.label}</span></span>
					<Icon name="chevron" size={20} />
				</a>
			</li>
		{/each}
	</ul>

	<!-- Body -->
	<h2 class="section-title">Body</h2>
	<a class="surface-card bodycard" href="/body">
		<span class="lead"><Icon name="scale" size={20} /></span>
		<span class="li-text">
			<span class="li-head">Weight and measurements</span>
			<span class="li-sup num">{data.body ? `${fmtLb(data.body.value)} lb · ${dayShort(data.body.date)}` : 'Nothing logged yet'}</span>
		</span>
		<Icon name="chevron" size={20} />
	</a>
</main>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: 0 var(--gutter) 32px;
	}
	.hero {
		margin-top: 8px;
		padding: 20px 16px 16px;
	}
	.pad {
		padding: 20px;
	}
	.streak {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 0 4px;
	}
	.figure {
		font-size: 56px;
		line-height: 1;
		font-weight: 600;
		letter-spacing: -0.02em;
		color: var(--c-ink);
	}
	.streak-text {
		min-width: 0;
	}

	/* ---- calendar ---- */
	.calhead {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 20px;
	}
	.icon-btn.ghost {
		visibility: hidden;
	}
	.cal {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin-top: 4px;
	}
	.calrow {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
	}
	.wd {
		text-align: center;
		padding: 4px 0;
	}
	.cell {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		height: 46px;
		padding-top: 4px;
		color: var(--c-muted);
		font-size: 15px;
	}
	.cell .n {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
	}
	.cell.trained {
		color: var(--c-ink);
		font-weight: 600;
	}
	.cell.today .n {
		border: 1.5px solid var(--c-ink);
	}
	.cell.future {
		opacity: 0.45;
	}
	.dots {
		display: flex;
		gap: 3px;
		height: 6px;
	}
	.dot {
		display: inline-block;
		width: 6px;
		height: 6px;
		border-radius: 50%;
	}
	.dot.lift {
		background: var(--c-ink);
	}
	.dot.ride {
		background: var(--c-metric);
	}
	.dot.game {
		background: var(--c-orange);
	}
	.legend {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 12px;
	}
	.legend .dot,
	.legend .sw {
		margin-left: 8px;
	}
	.legend :first-child {
		margin-left: 0;
	}
	.hero .legend {
		justify-content: center;
	}

	/* ---- recovery ---- */
	.rmap {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
	}
	.rtile {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		padding: 10px 12px 12px;
		border-radius: var(--shape-md);
		background: var(--c-raised);
	}
	.rname {
		color: var(--c-ink-2);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.rpct {
		font-size: 24px;
		line-height: 1.15;
		font-weight: 600;
		color: var(--c-ink);
	}
	.rsign {
		font-size: 15px;
		color: var(--c-muted);
	}
	.rtile:not(.low) .rpct {
		color: var(--c-muted);
	}
	.rbar {
		position: relative;
		height: 4px;
		margin: 4px 0 2px;
		border-radius: var(--shape-full);
		background: var(--c-control);
		overflow: hidden;
	}
	.rbar > span {
		position: absolute;
		inset: 0 auto 0 0;
		border-radius: var(--shape-full);
		background: var(--c-ink);
	}
	.rready {
		white-space: nowrap;
	}

	/* ---- sets per muscle ---- */
	.bars {
		list-style: none;
		margin: 16px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.bar-row {
		display: grid;
		grid-template-columns: 96px 1fr 56px;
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
	.track > span {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 0;
		border-radius: var(--shape-full);
	}
	.track .planned {
		background: var(--c-control);
	}
	.track .done {
		background: var(--c-ink);
	}
	.track .growth {
		left: auto;
		width: 0;
		top: -4px;
		bottom: -4px;
		border-left: 1.5px dashed var(--c-muted);
		border-radius: 0;
	}
	.sw {
		display: inline-block;
		width: 14px;
		height: 8px;
		border-radius: var(--shape-full);
	}
	.sw.done {
		background: var(--c-ink);
	}
	.sw.planned {
		background: var(--c-control);
	}
	.sw.growth {
		width: 0;
		height: 14px;
		border-radius: 0;
		border-left: 1.5px dashed var(--c-muted);
	}
	.note {
		margin-top: 12px;
	}

	/* ---- lists ---- */
	.rows {
		padding: 8px 0;
	}
	.rows li + li {
		border-top: 1px solid var(--c-line);
	}
	.rows .list-item {
		min-height: 64px;
		border-radius: 0;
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
	.trail {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1.1;
	}
	.tfig {
		font-size: 22px;
		font-weight: 600;
		color: var(--c-ink);
	}
	.tcap {
		font-size: 12px;
		color: var(--c-muted);
	}
	.more {
		display: flex;
		justify-content: center;
		padding: 16px 0 0;
	}
	.bodycard {
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 72px;
		padding: 8px 16px;
		color: var(--c-ink);
		text-decoration: none;
	}
	.bodycard:active {
		background: var(--c-raised);
	}
</style>
