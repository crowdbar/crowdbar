<script lang="ts">
import CodeBlock from "#lib/CodeBlock.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import Hero from "#lib/hero/Hero.svelte";
import InstallPicker from "#lib/InstallPicker.svelte";
import { sdkSnippet } from "#lib/sdk-snippet.js";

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
const sample = sdkSnippet("cb_pub_…", "video-export", [
	"decode",
	"encode",
	"upload",
]);
</script>

<svelte:head><title>Crowdbar · accurate progress bars</title></svelte:head>

<Hero />

<main class="mx-auto max-w-5xl space-y-20 px-4 pt-10 pb-20 sm:px-6">
	<section aria-labelledby="how" class="space-y-6">
		<h2 id="how" class="text-3xl font-medium">How it works</h2>
		<ol class="grid gap-8 md:grid-cols-3">
			{#each steps as step, i (step.title)}
				<li class="border-border space-y-2 border-t pt-4">
					<h3 class="flex items-baseline gap-3 text-lg font-medium"><span class="text-muted-foreground font-mono text-sm" aria-hidden="true">0{i + 1}</span>{step.title}</h3>
					<p class="text-muted-foreground text-sm">{step.body}</p>
				</li>
			{/each}
		</ol>
	</section>

	<section aria-labelledby="add" class="space-y-6">
		<div class="space-y-2">
			<h2 id="add" class="text-3xl font-medium">Add it to your app</h2>
			<p class="text-muted-foreground">Install the SDK, create a project for its public key, then mark each phase of the job.</p>
		</div>
		<div class="grid gap-4 md:grid-cols-2">
			<InstallPicker lang="TypeScript" />
			<InstallPicker lang="Python" />
		</div>
		<CodeBlock code={sample}>
			{#snippet header()}<span class="font-mono">app.ts</span>{/snippet}
		</CodeBlock>
		<a href="/docs" class="text-foreground inline-block text-sm underline underline-offset-4">Read the quickstart, with Python →</a>
	</section>

	<section aria-labelledby="try" class="panel flex flex-col items-start gap-4 p-8 sm:flex-row sm:items-center sm:justify-between">
		<div class="space-y-2">
			<h2 id="try" class="text-3xl font-medium">Try it</h2>
			<p class="text-muted-foreground">Run a fake three-phase job, timed by a naive bar and by Crowdbar side by side, and watch Crowdbar learn.</p>
		</div>
		<Button href="/demo" size="lg" class="shrink-0">Open the demo</Button>
	</section>
</main>
