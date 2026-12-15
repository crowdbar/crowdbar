<script lang="ts">
import type { EstimatePhase } from "crowdbar";
import { onMount } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { scoreOffline } from "#lib/simulated-job.js";
import { page } from "$app/state";
import type { HeroFrame } from "./timeline.js";

// Same build-time settings as the demo: unset API means the SDK default, production.
const API = import.meta.env.VITE_CROWDBAR_API ?? "https://api.crowdbar.dev/v1";
const KEY = import.meta.env.VITE_CROWDBAR_KEY ?? "";
// Simulated jobs scored for the live figure: about 30 ms of work.
const PROOF_RUNS = 200;

let canvas: HTMLCanvasElement;
let mode = $state<"loading" | "3d" | "still">("loading");
// Also the still version's fixed picture: Crowdbar ahead and sure, the naive bar stuck at a third.
let bars = $state<HeroFrame>({
	crowdbar: { progress: 0.45, eta: 4.6 },
	naive: { progress: 1 / 3, eta: 6.8 },
});
let proof = $state<{ naive: number; crowdbar: number; runs: number } | null>(
	null,
);
// Space is kept for the figure only while it may still arrive, so a failure leaves no empty band.
let proofPending = $state(true);

const pct = (x: number) => `${Math.round(x * 100)}%`;

// Scores simulated jobs against the production demo bar's current estimate, so the figure is
// as live as the runs visitors have reported. No figure rather than a stale one on any failure.
async function loadProof() {
	try {
		if (!KEY) return;
		const res = await fetch(`${API}/bars/demo-normal/estimate`, {
			headers: { Authorization: `Bearer ${KEY}` },
		});
		const body = (await res.json()) as {
			ready?: boolean;
			phases?: EstimatePhase[];
		};
		if (!res.ok || !body.ready || !body.phases?.length) return;
		const score = await scoreOffline("normal", body.phases, PROOF_RUNS);
		proof = { ...score, runs: body.phases[0].samples };
	} catch {
		// Leave the figure out.
	} finally {
		proofPending = false;
	}
}

onMount(() => {
	loadProof();
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
		mode = "still";
		return;
	}
	let stop: (() => void) | undefined;
	let lastLabel = 0;
	// After first paint and idle time, so three.js never delays the page itself.
	const id = setTimeout(async () => {
		try {
			const { startScene } = await import("./scene.js");
			stop = startScene(canvas, {
				lowDetail: innerWidth < 640,
				onFrame: (state) => {
					const now = performance.now();
					if (now - lastLabel < 100) return;
					lastLabel = now;
					bars = state;
				},
			});
			mode = "3d";
		} catch {
			mode = "still";
		}
	}, 300);
	return () => {
		clearTimeout(id);
		stop?.();
	};
});
</script>

{#snippet eta(x: number | null)}
	{#if x === null}—{:else}<span class="font-mono tabular-nums">{x.toFixed(1)}</span> s left{/if}
{/snippet}

<section class="relative mx-auto grid max-w-5xl items-center gap-6 px-4 pt-10 pb-6 sm:px-6 md:grid-cols-[1fr_1.15fr] md:pt-20">
	<div class="relative z-10 space-y-6">
		<h1 class="font-display text-4xl leading-[1.05] font-medium sm:text-5xl lg:text-6xl">
			Progress bars that know how long the job really takes
		</h1>
		<p class="text-muted-foreground max-w-xl text-lg">
			Your app reports how long each phase took. Crowdbar learns from every run and gives the next one an accurate progress and time left.
			TypeScript and Python SDKs, MIT licensed.
		</p>
		<div class="flex flex-wrap gap-3">
			<Button href="/docs" size="lg">Get started</Button>
			<Button href={page.data.user ? "/projects" : "/sign-in"} variant="outline" size="lg">
				{page.data.user ? "Open dashboard" : "Sign in"}
			</Button>
		</div>
		<!-- Under the buttons; space kept while it loads, none once it cannot. -->
		<div aria-live="polite" class={proofPending ? "min-h-[9.5rem] sm:min-h-32" : ""}>
			{#if proof}
				<div class="border-border space-y-1 border-t pt-6">
					<p class="flex items-baseline gap-3 tabular-nums">
						<span class="font-display text-destructive text-3xl font-medium line-through decoration-2">{pct(proof.naive)}</span>
						<span class="text-muted-foreground" aria-hidden="true">→</span>
						<span class="font-display text-primary text-4xl font-medium">{pct(proof.crowdbar)}</span>
					</p>
					<p class="text-muted-foreground text-sm">
						Mean ETA error, naive bar → Crowdbar. Live: scored against the estimate learned from {proof.runs} real runs of the <a href="/demo" class="hover:text-foreground underline">demo</a>.
					</p>
				</div>
			{/if}
		</div>
	</div>

	<div class="relative h-72 sm:h-96 md:h-[30rem]" role="img" aria-label="Two progress bars running the same job: Crowdbar's fills smoothly with an accurate time left, the naive bar stalls and jumps.">
		<canvas bind:this={canvas} class="absolute inset-0 h-full w-full [mask-image:linear-gradient(to_right,transparent,black_10%)] transition-opacity duration-700 {mode === '3d' ? 'opacity-100' : 'opacity-0'}"></canvas>
		{#if mode === "still"}
			<!-- The scene's still version: reduced motion, no WebGL, or the scene failed. -->
			<div class="absolute inset-0 flex flex-col justify-center gap-10 px-6">
				{#each [{ name: "Crowdbar", bar: bars.crowdbar, color: "bg-primary" }, { name: "Naive bar", bar: bars.naive, color: "bg-destructive" }] as b (b.name)}
					<div class="bg-foreground/5 border-border h-5 overflow-hidden rounded-full border">
						<div class="h-full rounded-full {b.color}" style:width={pct(b.bar.progress)}></div>
					</div>
				{/each}
			</div>
		{/if}
		<dl class="panel absolute right-2 bottom-2 grid grid-cols-[auto_auto] gap-x-4 gap-y-1 px-4 py-3 text-sm" aria-hidden="true">
			<dt class="flex items-center gap-2"><span class="bg-primary size-2 rounded-full"></span>Crowdbar</dt>
			<dd class="text-right">{@render eta(bars.crowdbar.eta)}</dd>
			<dt class="flex items-center gap-2"><span class="bg-destructive size-2 rounded-full"></span>Naive bar</dt>
			<dd class="text-right">{@render eta(bars.naive.eta)}</dd>
		</dl>
	</div>
</section>
