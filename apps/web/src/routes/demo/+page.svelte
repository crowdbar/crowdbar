<script lang="ts">
import Demo from "#lib/Demo.svelte";
import { PHASES } from "#lib/simulated-job.js";
</script>

<svelte:head><title>Crowdbar demo</title></svelte:head>

<main class="mx-auto max-w-3xl space-y-8 px-4 py-10 sm:px-6">
	<header class="space-y-2">
		<h1 class="text-4xl font-medium">Crowdbar demo</h1>
		<p class="text-muted-foreground">
			A fake job runs three phases ({PHASES.map((p) => `${p.phase} ${p.min / 1000}–${p.max / 1000} s`).join(", ")}). The naive bar gives each
			phase an equal share and extrapolates its ETA. The Crowdbar bar uses durations reported by previous runs: by default only yours, stored in this browser, so you can watch it learn from zero.
		</p>
	</header>
	<Demo />
</main>
