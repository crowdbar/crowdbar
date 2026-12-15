<script lang="ts">
import Demo from "#lib/Demo.svelte";
</script>

<svelte:head><title>Crowdbar · accurate progress bars</title></svelte:head>

<main class="mx-auto max-w-2xl space-y-8 p-6">
	<header class="space-y-3">
		<h1 class="text-3xl font-bold">Crowdbar</h1>
		<p class="text-lg">Progress bars that know how long each step really takes.</p>
		<p class="text-muted-foreground">Your app reports how long each phase of a job took; Crowdbar learns from every run and tells the next one its progress and time left. TypeScript and Python SDKs, MIT licensed; you draw the bar.</p>
		<p class="flex gap-4">
			<a class="text-primary underline" href="/docs">Quickstart</a>
			<!-- /projects sends signed-out visitors to /sign-in and signed-in ones straight to the dashboard -->
			<a class="text-primary underline" href="/projects">Sign in</a>
		</p>
	</header>

	<section class="space-y-2">
		<h2 class="text-xl font-semibold">Try it</h2>
		<p class="text-muted-foreground">A fake three-phase job, timed by a naive bar and by Crowdbar side by side.</p>
		<Demo />
	</section>
</main>
