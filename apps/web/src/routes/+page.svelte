<script lang="ts">
import Demo from "#lib/Demo.svelte";
import Hero from "#lib/hero/Hero.svelte";
</script>

<svelte:head><title>Crowdbar · accurate progress bars</title></svelte:head>

<Hero />

<main class="mx-auto max-w-2xl space-y-8 p-6">
	<section class="space-y-2">
		<h2 class="text-xl font-semibold">Try it</h2>
		<p class="text-muted-foreground">A fake three-phase job, timed by a naive bar and by Crowdbar side by side.</p>
		<Demo />
	</section>
</main>
