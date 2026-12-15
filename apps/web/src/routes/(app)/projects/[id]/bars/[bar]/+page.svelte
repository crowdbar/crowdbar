<script lang="ts">
import { untrack } from "svelte";
import Breadcrumbs from "#lib/Breadcrumbs.svelte";
import {
	formatMs,
	type PhaseRow,
	phaseRows,
	runsNeeded,
} from "#lib/bar-stats.js";
import { sdkSnippet } from "#lib/sdk-snippet.js";
import { slugify } from "#lib/slugify.js";
import { enhance } from "$app/forms";

let { data, form } = $props();

// The new phase's slug follows its name until the developer types in the slug field (or clears it again).
// Seeded once from a failed no-JS submission; afterwards the input owns it.
let phaseSlug = $state(
	untrack(() => (form?.action === "addPhase" ? form.slug : "")),
);
let phaseSlugEdited = untrack(() => phaseSlug !== "");

const snippet = $derived(
	sdkSnippet(
		data.project.publicKey,
		data.bar.slug,
		data.bar.phases.map((p) => p.slug),
	),
);
let copied = $state(false);

const rows = $derived(
	data.stats && phaseRows(data.bar.phases, data.stats.phases),
);
const needed = $derived(rows ? runsNeeded(rows, data.bar.minRuns) : 0);
const hasRuns = $derived(
	!!data.stats &&
		(data.stats.phases.length > 0 || data.stats.segments.length > 0),
);

async function copy() {
	await navigator.clipboard.writeText(snippet);
	copied = true;
	setTimeout(() => (copied = false), 2000);
}

const errorFor = (action: string) =>
	form?.action === action ? form.error : undefined;
</script>

<svelte:head><title>{data.bar.name} · {data.project.name} · Crowdbar</title></svelte:head>

<Breadcrumbs items={[{ href: "/projects", label: "Projects" }, { href: `/projects/${data.project.id}`, label: data.project.name }, { label: data.bar.name }]} />
<h1 class="text-2xl font-medium">{data.bar.name}</h1>
<p class="mb-6 font-mono text-sm text-muted-foreground">{data.bar.slug}</p>

{#snippet statsTable(caption: string, tableRows: PhaseRow[])}
	<table class="w-full rounded border text-sm">
		<caption class="sr-only">{caption}</caption>
		<thead class="bg-muted/50 text-left">
			<tr><th scope="col" class="p-2">Phase</th><th scope="col" class="p-2 text-right">Runs</th><th scope="col" class="p-2 text-right">p50</th><th scope="col" class="p-2 text-right">p90</th></tr>
		</thead>
		<tbody class="divide-y">
			{#each tableRows as row (row.name)}
				<tr><th scope="row" class="p-2 text-left font-normal">{row.name}</th><td class="p-2 text-right">{row.samples}</td><td class="p-2 text-right">{formatMs(row.p50)}</td><td class="p-2 text-right">{formatMs(row.p90)}</td></tr>
			{/each}
		</tbody>
	</table>
{/snippet}

<section class="mb-8 space-y-3">
	<h2 class="font-semibold">Stats</h2>
	{#if !data.stats || !rows}
		<p class="text-muted-foreground">Stats are unavailable here. Previews have no link to the API; locally, start the API with <code>wrangler dev</code>.</p>
	{:else if !hasRuns}
		<p class="text-muted-foreground">No runs yet. Report runs from your app with the <a href="#sdk-snippet" class="underline">SDK snippet</a> below.</p>
	{:else}
		{#if needed > 0}
			<p class="text-sm">{needed} more {needed === 1 ? "run" : "runs"} needed before estimates are served (minimum {data.bar.minRuns}).</p>
		{/if}
		{@render statsTable("All runs", rows)}
		{#each data.stats.segments as seg (seg.segment)}
			<h3 class="pt-2 text-sm font-semibold">
				Segment <code>{seg.segment}</code>
				<span class="font-normal text-muted-foreground">· {seg.served ? "served directly" : "falls back to all runs"}</span>
			</h3>
			{@render statsTable(`Segment ${seg.segment}`, phaseRows(data.bar.phases, seg.phases))}
		{/each}
	{/if}
</section>

<section class="mb-8 space-y-3">
	<h2 class="font-semibold">Phases</h2>
	{#if data.bar.phases.length === 0}
		<p class="text-muted-foreground">No phases yet. Add them in the order your job runs them.</p>
	{:else}
		<ol class="divide-y rounded border">
			{#each data.bar.phases as phase, i (phase.id)}
				<li class="flex flex-wrap items-center gap-2 p-3">
					<form method="POST" action="?/renamePhase" use:enhance={() => ({ update }) => update({ reset: false })} class="flex flex-1 items-center gap-2">
						<input type="hidden" name="id" value={phase.id} />
						<label class="flex-1">
							<span class="sr-only">Name of phase {phase.slug}</span>
							<input name="name" required maxlength="100" value={phase.name} class="w-full rounded border px-2 py-1" />
						</label>
						<code class="text-sm text-muted-foreground">{phase.slug}</code>
						<button class="rounded border px-2 py-1 text-sm">Rename</button>
					</form>
					<form method="POST" action="?/movePhase" use:enhance class="flex gap-1">
						<input type="hidden" name="id" value={phase.id} />
						<button name="direction" value="up" disabled={i === 0} class="rounded border px-2 py-1 text-sm disabled:opacity-40" aria-label="Move {phase.name} up">↑</button>
						<button name="direction" value="down" disabled={i === data.bar.phases.length - 1} class="rounded border px-2 py-1 text-sm disabled:opacity-40" aria-label="Move {phase.name} down">↓</button>
					</form>
				</li>
			{/each}
		</ol>
	{/if}
	{#if errorFor("renamePhase")}<p class="text-sm text-destructive">{errorFor("renamePhase")}</p>{/if}

	<form
		method="POST"
		action="?/addPhase"
		use:enhance={() =>
			async ({ result, update }) => {
				if (result.type === "success") {
					phaseSlug = "";
					phaseSlugEdited = false;
				}
				await update();
			}}
		class="flex flex-wrap items-end gap-3">
		<label class="flex-1">
			<span class="block text-sm">Phase name</span>
			<input name="name" required maxlength="100" placeholder="Decode" value={form?.action === "addPhase" ? form.name : ""} oninput={(e) => { if (!phaseSlugEdited) phaseSlug = slugify(e.currentTarget.value); }} class="w-full rounded border px-3 py-2" />
		</label>
		<label class="flex-1">
			<span class="block text-sm">Slug (used in the SDK)</span>
			<input name="slug" required maxlength="64" pattern="[a-z0-9][a-z0-9_\-]*" placeholder="decode" value={phaseSlug} oninput={(e) => { phaseSlug = e.currentTarget.value; phaseSlugEdited = phaseSlug !== ""; }} class="w-full rounded border px-3 py-2 font-mono" aria-invalid={errorFor("addPhase") ? "true" : undefined} aria-describedby={errorFor("addPhase") ? "phase-error" : undefined} />
		</label>
		<button class="rounded bg-primary px-4 py-2 text-primary-foreground">Add phase</button>
	</form>
	{#if errorFor("addPhase")}<p id="phase-error" class="text-sm text-destructive">{errorFor("addPhase")}</p>{/if}
</section>

<section class="mb-8 space-y-2">
	<h2 class="font-semibold">Minimum runs before serving an estimate</h2>
	<form method="POST" action="?/minRuns" use:enhance={() => ({ update }) => update({ reset: false })} class="flex items-end gap-3">
		<label>
			<span class="sr-only">Minimum runs</span>
			<input name="minRuns" type="number" required min="1" max="10000" step="1" value={data.bar.minRuns} class="w-32 rounded border px-3 py-2" aria-invalid={errorFor("minRuns") ? "true" : undefined} />
		</label>
		<button class="rounded border px-4 py-2">Save</button>
	</form>
	{#if errorFor("minRuns")}<p class="text-sm text-destructive">{errorFor("minRuns")}</p>{/if}
</section>

<section id="sdk-snippet" class="space-y-2">
	<div class="flex items-center justify-between">
		<h2 class="font-semibold">SDK snippet</h2>
		<button onclick={copy} class="rounded border px-3 py-1 text-sm">{copied ? "Copied" : "Copy"}</button>
	</div>
	<pre class="overflow-x-auto rounded bg-muted p-3 text-sm"><code>{snippet}</code></pre>
	<p class="text-sm text-muted-foreground">Install with <code>bun add crowdbar</code> (or your package manager).</p>
</section>

<section class="mt-8 space-y-2">
	<h2 class="font-semibold">Delete bar</h2>
	<p class="text-sm text-muted-foreground">Removes the bar, its phases and every stored timing. Apps still reporting to it get an unknown-bar error.</p>
	<form method="POST" action="?/deleteBar" onsubmit={(e) => { if (!confirm(`Delete ${data.bar.name} and all its timings?`)) e.preventDefault(); }}>
		<button class="rounded border border-destructive px-4 py-2 text-destructive">Delete bar</button>
	</form>
</section>
