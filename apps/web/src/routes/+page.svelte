<script lang="ts">
import CopyButton from "#lib/CopyButton.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import Hero from "#lib/hero/Hero.svelte";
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
const installs = [
	{
		lang: "TypeScript",
		cmds: {
			npm: "npm install crowdbar",
			bun: "bun add crowdbar",
			pnpm: "pnpm add crowdbar",
			yarn: "yarn add crowdbar",
			deno: "deno add npm:crowdbar",
		},
	},
	{
		lang: "Python",
		cmds: {
			pip: "pip install crowdbar",
			uv: "uv add crowdbar",
			poetry: "poetry add crowdbar",
		},
	},
] as const;
const sample = sdkSnippet("cb_pub_…", "video-export", [
	"decode",
	"encode",
	"upload",
]);
// The picked package manager per language, starting on the most common one.
const picked: Record<string, string> = $state({
	TypeScript: "npm",
	Python: "pip",
});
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
			{#each installs as install (install.lang)}
				{@const cmd = install.cmds[picked[install.lang] as keyof typeof install.cmds]}
				<fieldset class="panel min-w-0 space-y-3 p-4">
					<legend class="sr-only">{install.lang} package manager</legend>
					<div class="flex flex-wrap items-center gap-1 text-sm">
						<span class="text-muted-foreground mr-2">{install.lang}</span>
						{#each Object.keys(install.cmds) as tool (tool)}
							<label class="has-[:checked]:bg-foreground/10 has-[:checked]:text-foreground hover:text-foreground text-muted-foreground has-[:focus-visible]:ring-ring cursor-pointer rounded-md px-2 py-0.5 has-[:focus-visible]:ring-2">
								<input type="radio" class="sr-only" name="install-{install.lang}" value={tool} bind:group={picked[install.lang]} />
								{tool}
							</label>
						{/each}
					</div>
					<div class="bg-muted flex items-center rounded-md py-1 pr-1 pl-3">
						<code class="min-w-0 flex-1 overflow-x-auto font-mono text-sm whitespace-nowrap">{cmd}</code>
						<CopyButton text={cmd} />
					</div>
				</fieldset>
			{/each}
		</div>
		<figure class="panel min-w-0">
			<figcaption class="border-border text-muted-foreground flex items-center justify-between border-b py-1 pr-1 pl-4 text-sm">
				<span class="font-mono">app.ts</span>
				<CopyButton text={sample} />
			</figcaption>
			<pre class="overflow-x-auto p-4 font-mono text-sm leading-6"><code>{sample}</code></pre>
		</figure>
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
