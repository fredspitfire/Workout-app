<script lang="ts">
	/**
	 * Simple line over time: white stroke, last point dotted, the range's low and
	 * high on the axis row. Used for body weight and per-lift progress.
	 */
	let {
		points,
		fmt,
		unit,
		label
	}: {
		points: { date: string; value: number }[];
		fmt: (v: number) => string;
		unit: string;
		/** what the line shows, for screen readers ("Body weight") */
		label: string;
	} = $props();

	const W = 320;
	const H = 120;
	const day = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

	const chart = $derived.by(() => {
		if (points.length < 2) return null;
		const t = (d: string) => new Date(d + 'T00:00:00').getTime();
		const t0 = t(points[0].date);
		const t1 = t(points[points.length - 1].date);
		const vals = points.map((p) => p.value);
		let lo = Math.min(...vals);
		let hi = Math.max(...vals);
		const pad = Math.max(1, (hi - lo) * 0.04);
		if (hi - lo < 2) {
			const mid = (hi + lo) / 2;
			lo = mid - 1;
			hi = mid + 1;
		}
		const x = (d: string) => (t1 === t0 ? W / 2 : ((t(d) - t0) / (t1 - t0)) * W);
		const y = (v: number) => 8 + (1 - (v - lo + pad / 2) / (hi - lo + pad)) * (H - 16);
		const line = points.map((p) => `${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
		const last = points[points.length - 1];
		return { line, lo, hi, lastX: x(last.date), lastY: y(last.value), from: points[0].date, to: last.date };
	});
</script>

{#if chart}
	<div class="wrap">
		<svg class="chart" viewBox="0 0 {W} {H}" preserveAspectRatio="none" role="img" aria-label="{label} from {day(chart.from)} to {day(chart.to)}, between {fmt(chart.lo)} and {fmt(chart.hi)} {unit}">
			<line class="grid" x1="0" x2={W} y1="8" y2="8" />
			<line class="grid" x1="0" x2={W} y1={H - 8} y2={H - 8} />
			<polyline points={chart.line} />
		</svg>
		<!-- the last point, as HTML so the stretched SVG can't squash it into an oval -->
		<span class="dot" style="left: {(chart.lastX / W) * 100}%; top: {(chart.lastY / H) * 100}%"></span>
	</div>
	<div class="axis body-s variant num">
		<span>{day(chart.from)}</span>
		<span>{fmt(chart.lo)}–{fmt(chart.hi)} {unit}</span>
		<span>{day(chart.to)}</span>
	</div>
{:else}
	<p class="body-m variant few">Log this a couple more times to see a trend line.</p>
{/if}

<style>
	.wrap {
		position: relative;
		margin-top: 20px;
	}
	.chart {
		display: block;
		width: 100%;
		height: 140px;
		overflow: visible;
	}
	.dot {
		position: absolute;
		width: 8px;
		height: 8px;
		margin: -4px 0 0 -4px;
		border-radius: 50%;
		background: var(--c-ink);
	}
	.chart polyline {
		fill: none;
		stroke: var(--c-ink);
		stroke-width: 2;
		stroke-linejoin: round;
		stroke-linecap: round;
		vector-effect: non-scaling-stroke;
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
	.few {
		margin-top: 16px;
	}
</style>
