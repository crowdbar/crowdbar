<script lang="ts">
import Demo from "#lib/Demo.svelte";
import Hero from "#lib/hero/Hero.svelte";

const steps = [
	{
		title: "Report phases",
		body: "Your app marks each phase of a job as it starts. The SDK times them and sends the durations when the job finishes.",
	},
	{
		title: "Crowdbar learns",
		body: "Every run from every user feeds a per-phase estimate, split by segment when you know what makes runs slower.",
	},
	{
		title: "The next bar is right",
		body: "The next run gets its progress and time left from what really happened, not from an equal share per step.",
	},
];
const installs = [
	{ lang: "TypeScript", cmd: "bun add crowdbar" },
	{ lang: "Python", cmd: "uv add crowdbar" },
];
</script>

<svelte:head><title>Crowdbar · accurate progress bars</title></svelte:head>

<Hero />

<main class="mx-auto max-w-5xl space-y-20 px-4 pt-10 pb-20 sm:px-6">
	<section aria-labelledby="how" class="space-y-6">
		<h2 id="how" class="text-3xl font-bold">How it works</h2>
		<ol class="grid gap-4 md:grid-cols-3">
			{#each steps as step, i (step.title)}
				<li class="glass space-y-2 p-6">
					<span class="font-display text-glow text-4xl font-bold" aria-hidden="true">{i + 1}</span>
					<h3 class="text-lg font-semibold">{step.title}</h3>
					<p class="text-muted-foreground text-sm">{step.body}</p>
				</li>
			{/each}
		</ol>
		<div class="flex flex-wrap gap-3">
			{#each installs as install (install.lang)}
				<p class="glass flex items-center gap-3 px-4 py-2 text-sm">
					<span class="text-muted-foreground">{install.lang}</span>
					<code class="font-mono">{install.cmd}</code>
				</p>
			{/each}
			<a href="/docs" class="text-primary self-center text-sm underline-offset-4 hover:underline">Read the quickstart →</a>
		</div>
	</section>

	<section aria-labelledby="try" class="mx-auto max-w-3xl space-y-6">
		<div class="space-y-2">
			<h2 id="try" class="text-3xl font-bold">Try it</h2>
			<p class="text-muted-foreground">A fake three-phase job, timed by a naive bar and by Crowdbar side by side. Run it a few times and watch Crowdbar learn.</p>
		</div>
		<Demo />
	</section>
</main>
