<script lang="ts">
	import { enhance } from '$app/forms';
	import { generateRamp, addDays, weekdayOf } from '$lib/engine';

	let { data, form } = $props();

	const goalLabels: Record<string, string> = {
		strength: 'Strength',
		hypertrophy: 'Size',
		general: 'General',
		hockey: 'Hockey support'
	};
	const phaseLabels: Record<string, string> = {
		onramp: 'On-Ramp',
		accumulation: 'Accumulation',
		intensification: 'Intensification',
		deload: 'Deload'
	};
	const splitLabels: Record<string, string> = {
		auto: 'Auto split',
		fullbody: 'Full body',
		upper_lower: 'Upper / Lower',
		ppl: 'Push / Pull / Legs'
	};
	const checkinLabels: Record<string, string> = {
		tired: 'Tired',
		short: 'Short on time',
		skip: 'Can’t today',
		sore: 'Sore legs'
	};

	const goalLabel = $derived(goalLabels[data.profile.currentGoal] ?? data.profile.currentGoal);

	const todayLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

	function ramp(ex: (typeof data.exercises)[number]) {
		return generateRamp(ex.topWeight, ex.repMax, ex.sets, ex.perSetIncrement ?? ex.increment, ex.increment);
	}

	function dayName(date: string) {
		return new Date(date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
	}

	const fmtS = (s: number) => (s % 60 === 0 ? `${s / 60} min` : s > 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} s`);

	/** The 7 days of the planning week with sessions, games and busy evenings. */
	const days = $derived.by(() => {
		if (!data.weekStart) return [];
		const games = new Set(data.games.filter((g) => g.type === 'game').map((g) => g.date));
		const fixed = new Set(data.fixedGameDays);
		return Array.from({ length: 7 }, (_, i) => {
			const date = addDays(data.weekStart!, i);
			return {
				date,
				game: games.has(date) || fixed.has(weekdayOf(date)),
				busy: data.busy.filter((b) => b.date === date).map((b) => b.label),
				sessions: data.week.filter((w) => w.date === date && w.status !== 'skipped')
			};
		});
	});
	const unplaced = $derived(data.week.filter((w) => w.status === 'skipped'));
	const nextSession = $derived(data.week.find((w) => w.date > (data.today ?? '') && w.status === 'planned'));

	/** Compact step list: collapses work/recover pairs into "3 × 3 min (3 min easy)". */
	const stepSummary = $derived.by(() => {
		if (!data.ride) return [];
		const steps = data.ride.rx.steps;
		const work = steps.filter((s) => s.type === 'work');
		const rec = steps.find((s) => s.type === 'recover');
		const out: { label: string; detail: string }[] = [];
		let workShown = false;
		for (const s of steps) {
			if (s.type === 'work' || s.type === 'recover') {
				if (workShown) continue;
				workShown = true;
				out.push({
					label: `${work.length} × ${fmtS(work[0].seconds)} hard`,
					detail: `${s.hrLow ? `HR ${s.hrLow}+ · ` : ''}RPE ${s.rpe}${rec ? ` · ${fmtS(rec.seconds)} easy between` : ''}`
				});
				continue;
			}
			out.push({
				label: `${s.label} · ${fmtS(s.seconds)}`,
				detail: `${s.hrLow && s.hrHigh ? `HR ${s.hrLow}–${s.hrHigh} · ` : s.hrHigh ? `HR under ${s.hrHigh + 1} · ` : ''}RPE ${s.rpe}`
			});
		}
		return out;
	});

	const wahooHref = $derived(
		`intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${data.profile.wahooPackage};S.browser_fallback_url=${encodeURIComponent(
			`https://play.google.com/store/apps/details?id=${data.profile.wahooPackage}`
		)};end`
	);
</script>

{#snippet checkinBar()}
	{#if data.session && data.session.status !== 'completed'}
		<section class="card checkin">
			<p class="ck-q">How are you today?</p>
			<div class="ck-row">
				{#each [['planned', 'As planned'], ['tired', 'Tired'], ['short', 'Short on time'], ['skip', 'Can’t today'], ...(data.session.kind === 'lift' || data.ride?.kind !== 'z2' ? [['sore', 'Sore legs']] : [])] as [level, label]}
					<form method="POST" action="?/checkin" use:enhance>
						<input type="hidden" name="sessionId" value={data.session.id} />
						<input type="hidden" name="level" value={level} />
						<button
							type="submit"
							class="ck"
							class:on={(data.session.checkin ?? 'planned') === level}
							aria-pressed={(data.session.checkin ?? 'planned') === level}>{label}</button
						>
					</form>
				{/each}
			</div>
			{#if form?.checkinMsg}<p class="tweakmsg">{form.checkinMsg}</p>{/if}
		</section>
	{/if}
{/snippet}

{#snippet weekBox()}
	{#if days.length}
		<section class="card">
			<h2>This week</h2>
			<ul class="week">
				{#each days as d}
					<li class:isToday={d.date === data.today} class:game={d.game}>
						<span class="wday">{dayName(d.date)}</span>
						<span class="witems">
							{#if d.game}<span class="tag gametag">Hockey</span>{/if}
							{#each d.sessions as s}
								<a class="tag" class:wdone={s.status === 'completed'} class:ride={s.kind === 'cardio'} href={s.kind === 'lift' ? `/workout?session=${s.id}` : '/'}>
									{s.label}{s.status === 'completed' ? ' ✓' : ''}{s.checkin ? ` · ${checkinLabels[s.checkin]}` : ''}
								</a>
							{/each}
							{#if d.busy.length}<span class="tag busytag" title={d.busy.join(', ')}>Busy evening</span>{/if}
							{#if !d.game && !d.sessions.length && !d.busy.length}<span class="rest">Rest</span>{/if}
						</span>
					</li>
				{/each}
			</ul>
			{#if unplaced.length}
				<p class="hint warn">
					Couldn’t fit this week: {unplaced.map((u) => u.label).join(', ')}. The phase extends rather than skipping the work.
				</p>
			{/if}
		</section>
	{/if}
{/snippet}

{#snippet zonesBox()}
	{#if data.zones}
		<section class="card">
			<div class="ex-head">
				<h2>Heart-rate zones</h2>
				<span class="target">{data.zones.estimated ? 'estimated from age' : `from your zone test · LTHR ${data.zones.lthr}`}</span>
			</div>
			<div class="zones">
				<span class="z z1">Z1 &lt;{data.zones.z2[0]}</span>
				<span class="z z2">Z2 {data.zones.z2[0]}–{data.zones.z2[1]}</span>
				<span class="z z3">Z3 {data.zones.z3[0]}–{data.zones.z3[1]}</span>
				<span class="z z4">Z4 {data.zones.z4[0]}–{data.zones.z4[1]}</span>
				<span class="z z5">Z5 {data.zones.z5[0]}+</span>
			</div>
			<p class="hint">Enter these in the Wahoo app’s heart-rate zones so its colours match.{#if data.zones.estimated} A 30-minute zone test replaces the estimate.{/if}</p>
			{#if data.hrmaxSuggestion}
				<form method="POST" action="?/hrmax" use:enhance class="suggest">
					<input type="hidden" name="value" value={data.hrmaxSuggestion} />
					<span>New max heart rate seen: <b>{data.hrmaxSuggestion}</b>. Use it for your zones?</span>
					<button class="primary" name="accept" value="1">Use it</button>
					<button name="accept" value="0">Ignore</button>
				</form>
			{/if}
		</section>
	{:else}
		<section class="card">
			<h2>Heart-rate zones</h2>
			<p class="hint">Add your age in <a href="/setup">setup</a> to get heart-rate targets for your rides.</p>
		</section>
	{/if}
{/snippet}

{#snippet adjustBox()}
	<section class="card">
		<form method="POST" action="?/tweak" use:enhance class="tweak">
			<input name="tweak" placeholder="Adjust your plan — e.g. “my shoulder's tweaky”" autocomplete="off" />
			<button class="primary adjust" type="submit">Adjust</button>
		</form>
		{#if form?.tweak}<p class="tweakmsg">{form.tweak.summary}</p>{/if}
		<form method="POST" action="?/advance" use:enhance>
			<button type="submit" class="linkbtn">Advance to next week ›</button>
		</form>
	</section>
{/snippet}

{#snippet gamesBox()}
	<section class="card">
		<h2>Hockey games</h2>
		<p class="hint">
			Games from your calendar show up here automatically. Add one by hand if it isn’t in the calendar.
			{#if data.calendar.configured}
				{#if data.calendar.error}<br /><span class="calerr">Calendar sync failed: {data.calendar.error}</span>
				{:else if data.calendar.lastSync}<br />Calendar synced {Math.max(0, Math.round((Date.now() - data.calendar.lastSync) / 60000))} min ago.{/if}
			{:else}<br /><a href="/setup">Connect your calendar</a> to pick up games automatically.{/if}
		</p>
		{#if data.games?.length}
			<ul class="games">
				{#each data.games as g}
					<li>
						<span>{dayName(g.date)} — {g.label}{g.source === 'calendar' ? ' 📅' : ''}</span>
						{#if g.source !== 'calendar'}
							<form method="POST" action="?/removeGame" use:enhance>
								<input type="hidden" name="id" value={g.id} />
								<button class="rm" type="submit" aria-label="remove">×</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		<form method="POST" action="?/addGame" use:enhance class="addgame">
			<input type="date" name="date" required />
			<button class="primary adjust" type="submit">Add</button>
		</form>
		{#if form?.gameError}<p class="errmsg" role="alert">{form.gameError}</p>{/if}
		{#if form?.gameNote}<p class="tweakmsg">{form.gameNote}</p>{/if}
	</section>
{/snippet}

{#snippet rideCard()}
	{#if data.ride && data.session}
		{@const rx = data.ride.rx}
		<section class="card ridecard">
			<div class="ex-head">
				<h2>{rx.title}</h2>
				<span class="target">{rx.minutes} min</span>
			</div>
			<p class="ridetarget">{rx.targetLabel}</p>
			<ul class="steps">
				{#each stepSummary as s}
					<li><b>{s.label}</b><span>{s.detail}</span></li>
				{/each}
			</ul>
			{#each rx.notes as n}<p class="hint">{n}</p>{/each}
		</section>
		{#if data.session.status === 'completed'}
			<div class="done-banner">Ride complete ✓</div>
		{:else}
			<a class="primary big startlink" href={wahooHref}>Start ride in Wahoo</a>
			<a class="big startlink secondary" href="/ride?session={data.session.id}">Ride timer &amp; log</a>
			{#if data.ride.kind === 'z2' && data.zones?.estimated}
				<form method="POST" action="?/zoneTest" use:enhance>
					<input type="hidden" name="sessionId" value={data.session.id} />
					<button class="linkbtn" type="submit">Do the 30-min zone test instead ›</button>
				</form>
			{/if}
			<details class="card manual">
				<summary>Log this ride by hand</summary>
				<form method="POST" action="?/logRide" use:enhance class="logform">
					<input type="hidden" name="sessionId" value={data.session.id} />
					<label><span>Minutes</span><input type="number" name="minutes" min="1" max="600" value={rx.minutes} required /></label>
					<label><span>Avg HR</span><input type="number" name="avgHr" min="40" max="230" /></label>
					<label><span>Max HR</span><input type="number" name="maxHr" min="40" max="230" /></label>
					{#if rx.kind === 'z2'}
						<label><span>2nd-half avg HR</span><input type="number" name="secondHalfAvgHr" min="40" max="230" /></label>
					{:else if rx.kind === 'lthr_test'}
						<label><span>Avg HR, last 20 min</span><input type="number" name="testAvgHr" min="40" max="230" /></label>
					{:else}
						<label class="cb"><input type="checkbox" name="completedAllReps" checked /> <span>Finished every rep</span></label>
					{/if}
					<label>
						<span>How hard (1–10)</span>
						<select name="rpe">
							<option value="">–</option>
							{#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as r}<option value={r}>{r}</option>{/each}
						</select>
					</label>
					<button class="primary" type="submit">Save ride</button>
				</form>
			</details>
		{/if}
		{#if form?.rideMsg}<p class="tweakmsg">{form.rideMsg}</p>{/if}
	{/if}
{/snippet}

<main>
	{#if form?.error}<p class="errbanner" role="alert">{form.error}</p>{/if}
	{#if !data.block}
		<!-- No plan yet -->
		<header><h1>Ready when you are</h1></header>
		<section class="card">
			<p class="lead">Your settings are saved. Generate your first block and the engine will lay out this week around your schedule, anchored to your real working weights.</p>
			<ul class="summary">
				<li><span>Goal</span><b>{goalLabel}</b></li>
				<li><span>Structure</span><b>{splitLabels[data.profile.splitType]}</b></li>
				<li><span>Lift days / week</span><b>{data.profile.sessionsPerWeek}</b></li>
				<li><span>Bike rides / week</span><b>{data.profile.ridesPerWeek}</b></li>
				<li><span>Time / session</span><b>{data.profile.timeBudgetMin} min</b></li>
			</ul>
			<form method="POST" action="?/generate" use:enhance>
				<button class="primary big" type="submit">Generate my plan</button>
			</form>
			<a class="muted-link" href="/setup">Edit setup</a>
		</section>
	{:else if data.session}
		<header>
			<div>
				<h1>Today</h1>
				<p class="sub">{todayLabel}</p>
			</div>
			<span class="phase">{goalLabel} · {phaseLabels[data.block.currentPhase]} Wk {data.block.currentWeekIndex + 1}</span>
		</header>

		{@render checkinBar()}

		{#if data.session.kind === 'cardio'}
			{@render rideCard()}
		{:else}
			{#each data.liftNotes as n}<p class="notebar">{n}</p>{/each}
			{#each data.exercises as ex}
				<section class="card">
					<div class="ex-head">
						<h2>{ex.name}</h2>
						<span class="target">
							{#if ex.type === 'ramp'}top set · {ex.repMax} reps{:else}{ex.sets} × {ex.repMin}–{ex.repMax}{/if}
						</span>
					</div>
					{#if ex.type === 'ramp'}
						<div class="ramp">
							{#each ramp(ex).sets as s, i}
								<span class="set" class:top={i === ex.sets - 1}>{s.weight}<small>×{s.repTarget}</small></span>
							{/each}
						</div>
					{:else}
						<div class="ramp">
							<span class="set">{ex.topWeight} lb</span>
							<span class="straight">{ex.sets} sets · {ex.repMin}–{ex.repMax} reps</span>
						</div>
					{/if}
				</section>
			{/each}

			{#if data.session.status === 'completed'}
				<div class="done-banner">Workout complete ✓</div>
			{:else}
				<a class="primary big startlink" href="/workout?session={data.session.id}">Start workout</a>
			{/if}
		{/if}
		{@render weekBox()}
		{@render zonesBox()}
		{@render gamesBox()}
		{@render adjustBox()}
		<p class="note">
			Engine-generated from your real weights. <a href="/history">History</a> ·
			<a href="/setup">Edit setup</a>
		</p>
	{:else}
		<!-- Rest day -->
		<header>
			<div>
				<h1>Rest day</h1>
				<p class="sub">{todayLabel}</p>
			</div>
			<span class="phase">{goalLabel} · {phaseLabels[data.block.currentPhase]}</span>
		</header>
		<section class="card">
			{#if nextSession}
				<p class="lead">Nothing scheduled today.</p>
				<p class="muted">Next: <b>{nextSession.label}</b> on <b>{dayName(nextSession.date)}</b></p>
				{#if nextSession.kind === 'lift'}
					<a class="primary big startlink" href="/workout?session={nextSession.id}">Start it now</a>
				{/if}
			{:else}
				<p class="lead">All sessions done this week 💪</p>
				<p class="muted">Nice work — the next week starts when this one wraps.</p>
			{/if}
		</section>
		{@render weekBox()}
		{@render zonesBox()}
		{@render gamesBox()}
		{@render adjustBox()}
		<p class="note"><a href="/history">History</a> · <a href="/setup">Edit setup</a></p>
	{/if}
</main>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: 20px 16px 40px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
	}
	h1 {
		font-size: 28px;
	}
	.sub {
		margin: 4px 0 0;
		color: var(--muted);
		font-size: 14px;
	}
	.phase {
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--accent-2);
		font-size: 12px;
		font-weight: 600;
		padding: 6px 10px;
		border-radius: 999px;
		white-space: nowrap;
	}
	.card {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: 16px;
	}
	.lead {
		margin: 0 0 14px;
		line-height: 1.5;
	}
	.summary {
		list-style: none;
		margin: 0 0 16px;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.summary li {
		display: flex;
		justify-content: space-between;
		border-bottom: 1px solid var(--border);
		padding-bottom: 8px;
	}
	.summary span {
		color: var(--muted);
	}
	.ex-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
	}
	h2 {
		font-size: 17px;
		font-weight: 600;
	}
	.target {
		color: var(--muted);
		font-size: 13px;
		white-space: nowrap;
	}
	.ramp {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 12px;
		align-items: center;
	}
	.set {
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 8px 10px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.set small {
		color: var(--muted);
		font-weight: 500;
		margin-left: 2px;
	}
	.set.top {
		border-color: var(--success);
		color: var(--success);
	}
	.straight {
		color: var(--muted);
		font-size: 13px;
	}
	.big {
		height: 56px;
		font-size: 17px;
		margin-top: 4px;
	}
	.startlink {
		display: flex;
		align-items: center;
		justify-content: center;
		text-decoration: none;
		border-radius: 12px;
	}
	a.primary {
		background: var(--accent);
		color: white;
		font-weight: 600;
	}
	.secondary {
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--text);
		font-weight: 600;
	}
	.done-banner {
		height: 56px;
		display: flex;
		align-items: center;
		justify-content: center;
		margin-top: 4px;
		border-radius: 12px;
		background: color-mix(in srgb, var(--success) 18%, var(--surface));
		border: 1px solid var(--success);
		color: var(--success);
		font-weight: 700;
	}
	.tweak {
		display: flex;
		gap: 8px;
	}
	.tweak input {
		flex: 1;
		min-width: 0;
		min-height: var(--tap);
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 10px;
		color: var(--text);
		padding: 0 12px;
		font: inherit;
	}
	.adjust {
		flex: 0 0 auto;
	}
	.tweakmsg {
		margin: 10px 0 0;
		color: var(--accent-2);
		font-size: 13px;
	}
	.errbanner {
		margin: 0;
		padding: 12px 14px;
		border-radius: 10px;
		background: color-mix(in srgb, var(--danger) 16%, var(--surface));
		border: 1px solid var(--danger);
		color: var(--text);
		font-size: 14px;
	}
	.errmsg {
		margin: 10px 0 0;
		color: var(--danger);
		font-size: 13px;
	}
	.linkbtn {
		margin-top: 12px;
		width: 100%;
		height: 40px;
		background: transparent;
		border-color: var(--border);
		color: var(--accent-2);
		font-size: 13px;
	}
	.games {
		list-style: none;
		margin: 0 0 12px;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.games li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 10px;
		font-size: 14px;
	}
	.rm {
		min-height: 32px;
		width: 32px;
		padding: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
		font-size: 18px;
		line-height: 1;
	}
	.addgame {
		display: flex;
		gap: 8px;
	}
	.addgame input {
		flex: 1;
		min-width: 0;
		min-height: var(--tap);
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 10px;
		color: var(--text);
		padding: 0 12px;
		font: inherit;
	}
	.note,
	.muted {
		color: var(--muted);
		font-size: 13px;
	}
	.note {
		text-align: center;
		font-size: 12px;
		margin: 6px 0 0;
	}
	.muted-link {
		display: block;
		text-align: center;
		margin-top: 12px;
		font-size: 13px;
	}
	.hint {
		color: var(--muted);
		font-size: 13px;
		margin: 10px 0 0;
		line-height: 1.45;
	}
	.hint.warn {
		color: var(--warning);
	}
	/* week */
	.week {
		list-style: none;
		margin: 12px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.week li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		min-height: 44px;
	}
	.week li.isToday {
		border-color: var(--accent);
	}
	.wday {
		flex: 0 0 92px;
		font-size: 13px;
		color: var(--muted);
	}
	.witems {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
	.tag {
		font-size: 13px;
		padding: 4px 8px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		text-decoration: none;
	}
	.tag.ride {
		border-color: color-mix(in srgb, var(--accent) 50%, var(--border));
	}
	.tag.wdone {
		color: var(--success);
		border-color: var(--success);
	}
	.gametag {
		color: var(--warning);
		border-color: var(--warning);
	}
	.busytag {
		color: var(--muted);
		border-style: dashed;
	}
	.rest {
		color: var(--muted);
		font-size: 13px;
	}
	/* check-in */
	.checkin {
		padding: 12px;
	}
	.ck-q {
		margin: 0 0 8px;
		font-size: 13px;
		color: var(--muted);
	}
	.ck-row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.ck {
		min-height: 40px;
		padding: 0 12px;
		font-size: 14px;
		border-radius: 999px;
	}
	.ck.on {
		background: color-mix(in srgb, var(--accent) 22%, var(--surface-2));
		border-color: var(--accent);
		color: var(--accent-2);
		font-weight: 600;
	}
	.notebar {
		margin: 0;
		padding: 10px 12px;
		border-radius: 10px;
		background: color-mix(in srgb, var(--accent) 12%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
		font-size: 14px;
	}
	/* ride */
	.ridetarget {
		margin: 6px 0 0;
		font-size: 22px;
		font-weight: 700;
		color: var(--accent-2);
		font-variant-numeric: tabular-nums;
	}
	.steps {
		list-style: none;
		margin: 12px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.steps li {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 8px 10px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 10px;
		font-size: 14px;
	}
	.steps span {
		color: var(--muted);
		font-size: 12px;
	}
	.manual summary {
		cursor: pointer;
		color: var(--accent-2);
		font-size: 14px;
	}
	.logform {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
		margin-top: 12px;
	}
	.logform label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--muted);
	}
	.logform label.cb {
		flex-direction: row;
		align-items: center;
		gap: 8px;
		grid-column: span 2;
	}
	.logform input,
	.logform select {
		min-height: 44px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 10px;
		color: var(--text);
		padding: 0 10px;
		font: inherit;
	}
	.logform button {
		grid-column: span 2;
	}
	/* zones */
	.zones {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 12px;
	}
	.z {
		font-size: 13px;
		padding: 6px 8px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		font-variant-numeric: tabular-nums;
	}
	.z.z2 {
		border-color: var(--success);
		color: var(--success);
		font-weight: 600;
	}
	.z.z5 {
		border-color: var(--danger);
	}
	.suggest {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-top: 12px;
		font-size: 14px;
	}
	.calerr {
		color: var(--danger);
	}
</style>
