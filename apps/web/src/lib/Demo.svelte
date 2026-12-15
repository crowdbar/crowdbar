<script lang="ts">
import { Crowdbar } from "crowdbar";
import { Button } from "#lib/components/ui/button/index.js";
import { localApi } from "#lib/local-api.js";
import {
	compareRun,
	type Mode,
	naiveRemaining,
	PHASES,
	planRun,
	type Tick,
} from "#lib/simulated-job.js";

// Unset means the SDK default, the production API; the preview and local dev set their own.
const API = import.meta.env.VITE_CROWDBAR_API;
// A public key, baked in at build time; the project needs the bars listed in the notice below.
const KEY = import.meta.env.VITE_CROWDBAR_KEY ?? "";
const MODES: Mode[] = ["normal", "high-variance", "independent"];
const MODE_LABELS: Record<Mode, { title: string; detail: string }> = {
	normal: {
		title: "Normal",
		detail: "Every run draws each phase from the same range",
	},
	"high-variance": {
		title: "High variance",
		detail: "Half the runs are on a hidden slow device, 3× slower",
	},
	independent: {
		title: "Independent phases",
		detail: "Each phase is 3× slower on its own, half the time",
	},
};
// Fill and figure colours per bar; the blue only ever on large text (it is 4:1 on the background).
const BAR_FILL: Record<Bar, string> = {
	naive: "bg-destructive",
	crowdbar: "bg-primary shadow-[0_0_16px_var(--primary)]",
	segmented: "bg-glow-from shadow-[0_0_16px_var(--glow-from)]",
};
const BAR_TEXT: Record<Bar, string> = {
	naive: "text-destructive",
	crowdbar: "text-primary",
	segmented: "text-glow-from",
};
const TICK_MS = 100;
const FAST_FORWARD = 5;

// Every bar the demo scores; "segmented" only exists where the app could know the hidden factor.
const BARS = {
	naive: "Naive bar",
	crowdbar: "Crowdbar",
	segmented: "Crowdbar + segments",
} as const;
type Bar = keyof typeof BARS;

type Result = {
	hidden: string;
	seconds: number;
	errors: Partial<Record<Bar, number>> | null;
};

let mode = $state<Mode>("normal");
// "local" starts every visitor from zero, so the bar visibly learns; "shared" uses everyone's runs.
let source = $state<"local" | "shared">("local");
let running = $state(false);
let remainingRuns = $state(0);
let current = $state<{
	phase: string;
	bars: { bar: Bar; progress: number; eta: number | null }[];
} | null>(null);
let results = $state<Record<Mode, Result[]>>({
	normal: [],
	"high-variance": [],
	independent: [],
});

const scored = $derived(results[mode].filter((r) => r.errors !== null));
const scoredBars = $derived(
	(Object.keys(BARS) as Bar[]).filter(
		(b) => scored[0]?.errors?.[b] !== undefined,
	),
);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (x: number | undefined) =>
	x === undefined ? "—" : `${Math.round(x * 100)}%`;
const secs = (ms: number | null) =>
	ms === null ? "—" : `${(ms / 1000).toFixed(1)} s`;

// speed > 1 fast-forwards: all durations stay in job time, only the wait is shorter.
async function runOnce(m: Mode, speed: number) {
	const plan = planRun(m);
	const clock = () => performance.now() * speed;
	const options =
		source === "local"
			? { key: "local", fetch: localApi(localStorage).fetch, now: clock }
			: { key: KEY, baseUrl: API, now: clock };
	const bar = `demo-${m}`;
	// New clients per run, so each run picks up the estimate that the previous runs produced.
	const [crowdbar, segmented] = await Promise.all([
		new Crowdbar(options).start(bar),
		plan.segment === undefined
			? undefined
			: new Crowdbar(options).start(bar, { segment: plan.segment }),
	]);
	const runs = { crowdbar, ...(segmented && { segmented }) };
	const ticks: Tick[] = [];
	let phasesDone = 0;
	const start = clock();
	const snapshot = () => {
		const elapsedMs = clock() - start;
		return [
			{
				bar: "naive" as Bar,
				progress: phasesDone / PHASES.length,
				eta: naiveRemaining(elapsedMs, phasesDone, PHASES.length),
			},
			...Object.entries(runs).map(([bar, run]) => {
				const p = run.progress();
				return { bar: bar as Bar, progress: p.progress, eta: p.remainingMs };
			}),
		];
	};
	// Score once per 100 ms of job time (faster in real time when fast-forwarding); draw every frame so the bars move smoothly.
	const timer = setInterval(() => {
		const elapsedMs = clock() - start;
		ticks.push({
			elapsedMs,
			etas: Object.fromEntries(snapshot().map((b) => [b.bar, b.eta])),
		});
	}, TICK_MS / speed);
	let frame = 0;
	const draw = () => {
		current = {
			phase: PHASES[Math.min(phasesDone, PHASES.length - 1)].phase,
			bars: snapshot(),
		};
		frame = requestAnimationFrame(draw);
	};
	draw();
	try {
		for (const { phase, ms } of plan.durations) {
			for (const run of Object.values(runs)) run.phase(phase);
			await sleep(ms / speed);
			phasesDone++;
		}
	} finally {
		clearInterval(timer);
		cancelAnimationFrame(frame);
		// Only one run reports, so each simulated job counts once. The segmented one also feeds the global estimate.
		(segmented ?? crowdbar).finish();
	}
	const totalMs = clock() - start;
	const slow = plan.durations.filter((d) => d.slow).map((d) => d.phase);
	results[m].push({
		hidden:
			m === "high-variance"
				? slow.length > 0
					? "slow device"
					: "—"
				: slow.join(", ") || "—",
		seconds: Math.round(totalMs / 100) / 10,
		errors: compareRun(ticks, totalMs),
	});
	current = null;
}

function clearResults() {
	results = { normal: [], "high-variance": [], independent: [] };
}

function resetLocal() {
	localApi(localStorage).reset();
	clearResults();
}

async function runMany(n: number, speed = 1) {
	running = true;
	remainingRuns = n;
	const m = mode;
	try {
		while (remainingRuns > 0) {
			await runOnce(m, speed);
			remainingRuns--;
			// The SDK reports without waiting; give the report time to land before the next run reads the estimate.
			if (remainingRuns > 0) await sleep(500);
		}
	} finally {
		running = false;
		remainingRuns = 0;
	}
}
</script>

<div class="glass space-y-8 p-5 sm:p-8">
	<div class="grid gap-6 md:grid-cols-2">
		<fieldset class="space-y-2" disabled={running}>
			<legend class="mb-2 text-sm font-semibold">Runs used for estimates</legend>
			<label class="border-border hover:border-foreground/30 has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-ring flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:focus-visible]:ring-2">
				<input type="radio" class="accent-primary mt-0.5" bind:group={source} value="local" onchange={clearResults} />
				<span><span class="block font-medium">Just yours</span><span class="text-muted-foreground">Stored in this browser, so you watch it learn from zero</span></span>
			</label>
			<label class="border-border hover:border-foreground/30 has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-ring flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:focus-visible]:ring-2">
				<input type="radio" class="accent-primary mt-0.5" bind:group={source} value="shared" onchange={clearResults} disabled={!KEY} />
				<span><span class="block font-medium">Everyone's</span><span class="text-muted-foreground">The live Crowdbar API, fed by every visitor</span></span>
			</label>
			{#if source === "local"}<Button variant="ghost" size="sm" onclick={resetLocal}>Forget my runs</Button>{/if}
		</fieldset>

		<fieldset class="space-y-2" disabled={running}>
			<legend class="mb-2 text-sm font-semibold">Mode</legend>
			{#each MODES as m (m)}
				<label class="border-border hover:border-foreground/30 has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-ring flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:focus-visible]:ring-2">
					<input type="radio" class="accent-primary mt-0.5" bind:group={mode} value={m} />
					<span><span class="block font-medium">{MODE_LABELS[m].title}</span><span class="text-muted-foreground">{MODE_LABELS[m].detail}</span></span>
				</label>
			{/each}
		</fieldset>
	</div>

	{#if source === "shared" && !KEY}
		<p role="alert" class="rounded-lg border border-amber-400/50 bg-amber-400/10 p-3 text-sm">
			No project key set, so the Crowdbar bars never get an estimate. Create a project with the bars
			{MODES.map((m) => `demo-${m}`).join(", ")}, each with the phases {PHASES.map((p) => p.phase).join(", ")}, then build with
			<code>VITE_CROWDBAR_KEY=&lt;its public key&gt;</code>.
		</p>
	{/if}

	<div class="flex flex-wrap gap-3">
		<Button size="lg" disabled={running} onclick={() => runMany(1)}>Run the job</Button>
		<Button size="lg" variant="outline" disabled={running} onclick={() => runMany(10, FAST_FORWARD)}>Run 10 times ({FAST_FORWARD}× speed)</Button>
		{#if remainingRuns > 1}<Button size="lg" variant="ghost" onclick={() => (remainingRuns = 1)}>Stop after this run</Button>{/if}
	</div>

	<section class="space-y-5" aria-live="polite">
		{#each current?.bars ?? [{ bar: "naive" as Bar, progress: 0, eta: null }, { bar: "crowdbar" as Bar, progress: 0, eta: null }] as bar (bar.bar)}
			<div>
				<div class="mb-1.5 flex justify-between text-sm">
					<span class="font-medium">{BARS[bar.bar]}</span>
					<span class="text-muted-foreground tabular-nums">{pct(bar.progress)} · ETA {secs(bar.eta)}</span>
				</div>
				<div class="bg-foreground/5 border-border h-3 overflow-hidden rounded-full border" role="progressbar" aria-label={BARS[bar.bar]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(bar.progress * 100)}>
					<div class="h-full rounded-full {BAR_FILL[bar.bar]}" style:width={`${bar.progress * 100}%`}></div>
				</div>
			</div>
		{/each}
		<p class="text-muted-foreground min-h-5 text-sm">{#if current}Running phase: <span class="text-foreground font-mono">{current.phase}</span>{/if}</p>
	</section>

	<section class="space-y-3">
		<h3 class="text-lg font-semibold">Mean ETA error <span class="text-muted-foreground font-normal">({MODE_LABELS[mode].title.toLowerCase()})</span></h3>
		{#if scored.length === 0}
			<p class="text-muted-foreground text-sm">Shown from the run after Crowdbar has data for this mode. Run the job at least twice.</p>
		{:else}
			<dl class="grid grid-cols-2 gap-3 sm:grid-cols-3">
				{#each scoredBars as bar (bar)}
					<div class="border-border bg-foreground/5 rounded-lg border p-4">
						<dt class="text-muted-foreground text-sm">{BARS[bar]}</dt>
						<dd class="font-display text-4xl font-bold {BAR_TEXT[bar]}">{pct(mean(scored.map((r) => r.errors?.[bar] ?? 0)))}</dd>
					</div>
				{/each}
			</dl>
			<p class="text-muted-foreground text-sm">
				Over {scored.length} scored run{scored.length === 1 ? "" : "s"}. Error is |predicted − actual remaining time| as a share of the run's duration, averaged
				from the end of the first phase (before that the naive bar has no ETA). Segments use estimates from runs on the same kind of device.
			</p>
		{/if}
	</section>

	{#if results[mode].length > 0}
		<section>
			<h3 class="mb-2 text-lg font-semibold">Runs</h3>
			<div class="border-border overflow-x-auto rounded-lg border">
				<table class="w-full text-left text-sm tabular-nums">
					<thead class="bg-foreground/5 text-muted-foreground"><tr><th class="px-3 py-2 font-medium">#</th><th class="px-3 py-2 font-medium">Duration</th>{#if mode !== "normal"}<th class="px-3 py-2 font-medium">Slow</th>{/if}{#each scoredBars as bar (bar)}<th class="px-3 py-2 font-medium">{BARS[bar]}</th>{/each}</tr></thead>
					<tbody class="divide-border divide-y">
						{#each results[mode] as r, i (i)}
							<tr>
								<td class="px-3 py-2">{i + 1}</td>
								<td class="px-3 py-2">{r.seconds} s</td>
								{#if mode !== "normal"}<td class="px-3 py-2">{r.hidden}</td>{/if}
								{#if r.errors === null}<td class="text-muted-foreground px-3 py-2" colspan={Math.max(1, scoredBars.length)}>no Crowdbar estimate yet</td>{:else}{#each scoredBars as bar (bar)}<td class="px-3 py-2">{pct(r.errors[bar])}</td>{/each}{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/if}
</div>
