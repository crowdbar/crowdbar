<script lang="ts">
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import ChevronUp from "@lucide/svelte/icons/chevron-up";
import { untrack } from "svelte";
import Breadcrumbs from "#lib/Breadcrumbs.svelte";
import {
	formatMs,
	type PhaseRow,
	phaseRows,
	runsNeeded,
} from "#lib/bar-stats.js";
import CodeBlock from "#lib/CodeBlock.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import Dialog from "#lib/Dialog.svelte";
import { sdkSnippet } from "#lib/sdk-snippet.js";
import { slugify } from "#lib/slugify.js";
import { enhance } from "$app/forms";

let { data, form } = $props();

// The new phase's slug follows its name until the developer types in the slug field (or clears it again).
// Seeded once from a failed no-JS submission; afterwards the input owns it.
let phaseSlug = $state(
	untrack(() =>
		form?.action === "addPhase" && "slug" in form ? String(form.slug) : "",
	),
);
let phaseSlugEdited = untrack(() => phaseSlug !== "");

const snippet = $derived(
	sdkSnippet(
		data.project.publicKey,
		data.bar.slug,
		data.bar.phases.map((p) => p.slug),
	),
);

const rows = $derived(
	data.stats && phaseRows(data.bar.phases, data.stats.phases),
);
const needed = $derived(rows ? runsNeeded(rows, data.bar.minRuns) : 0);
const hasRuns = $derived(
	!!data.stats &&
		(data.stats.phases.length > 0 || data.stats.segments.length > 0),
);

const errorFor = (action: string) =>
	form?.action === action && "error" in form ? form.error : undefined;
const saved = (action: string) => form?.action === action && "saved" in form;
// Saves keep what was typed in the form.
const keep =
	() =>
	async ({ update }: { update: (o: { reset: boolean }) => Promise<void> }) =>
		update({ reset: false });
</script>

<svelte:head><title>{data.bar.name} · {data.project.name} · Crowdbar</title></svelte:head>

<Breadcrumbs items={[{ href: "/projects", label: "Projects" }, { href: `/projects/${data.project.id}`, label: data.project.name }, { label: data.bar.name }]} />
<h1 class="text-4xl font-medium">{data.bar.name}</h1>
<p class="text-muted-foreground mb-10 font-mono text-sm">{data.bar.slug}</p>

{#snippet statsTable(caption: string, tableRows: PhaseRow[])}
	<div class="panel overflow-x-auto">
		<table class="w-full min-w-[22rem] text-sm">
			<caption class="sr-only">{caption}</caption>
			<thead class="text-muted-foreground border-border border-b text-left">
				<tr><th scope="col" class="px-4 py-2 font-normal">Phase</th><th scope="col" class="px-4 py-2 text-right font-normal">Runs</th><th scope="col" class="px-4 py-2 text-right font-normal">p50</th><th scope="col" class="px-4 py-2 text-right font-normal">p90</th></tr>
			</thead>
			<tbody class="divide-border divide-y">
				{#each tableRows as row (row.name)}
					<tr><th scope="row" class="px-4 py-2.5 text-left font-normal">{row.name}</th><td class="px-4 py-2.5 text-right font-mono tabular-nums">{row.samples}</td><td class="px-4 py-2.5 text-right font-mono tabular-nums">{formatMs(row.p50)}</td><td class="px-4 py-2.5 text-right font-mono tabular-nums">{formatMs(row.p90)}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}

<div class="space-y-12">
	<section class="space-y-4">
		<h2 class="text-2xl font-medium">Stats</h2>
		{#if !data.stats || !rows}
			<p class="text-muted-foreground">Stats are unavailable here. Previews have no link to the API; locally, start the API with <code class="font-mono">wrangler dev</code>.</p>
		{:else if !hasRuns}
			<p class="text-muted-foreground">No runs yet. Report runs from your app with the <a href="#sdk-snippet" class="underline underline-offset-4">SDK snippet</a> below.</p>
		{:else}
			{#if needed > 0}
				<p role="status" class="border-border bg-muted rounded-lg border px-4 py-3 text-sm">
					<span class="font-mono tabular-nums">{needed}</span> more {needed === 1 ? "run" : "runs"} needed before estimates are served (minimum {data.bar.minRuns}).
				</p>
			{/if}
			{@render statsTable("All runs", rows)}
			{#each data.stats.segments as seg (seg.segment)}
				<h3 class="pt-2 text-sm font-medium">
					Segment <code class="font-mono">{seg.segment}</code>
					<span class="text-muted-foreground font-normal">· {seg.served ? "served directly" : "falls back to all runs"}</span>
				</h3>
				{@render statsTable(`Segment ${seg.segment}`, phaseRows(data.bar.phases, seg.phases))}
			{/each}
		{/if}
	</section>

	<section class="space-y-4">
		<h2 class="text-2xl font-medium">Phases</h2>
		<p class="text-muted-foreground text-sm">In the order your job runs them. The slug is what the SDK sends; the name is only for this dashboard.</p>
		{#if data.bar.phases.length === 0}
			<div class="border-border rounded-xl border border-dashed p-6 text-center">
				<p class="text-muted-foreground text-sm">No phases yet. Add them in the order your job runs them.</p>
			</div>
		{:else}
			<ol class="panel divide-border divide-y">
				{#each data.bar.phases as phase, i (phase.id)}
					<li class="flex flex-wrap items-center gap-3 px-4 py-3">
						<span class="text-muted-foreground w-5 font-mono text-sm tabular-nums" aria-hidden="true">{i + 1}</span>
						<form method="POST" action="?/renamePhase" use:enhance={keep} class="flex min-w-0 flex-1 items-center gap-2">
							<input type="hidden" name="id" value={phase.id} />
							<label class="min-w-0 flex-1">
								<span class="sr-only">Name of phase {phase.slug}</span>
								<input name="name" required maxlength="100" value={phase.name} class="field py-1.5" />
							</label>
							<code class="text-muted-foreground hidden font-mono text-sm sm:inline">{phase.slug}</code>
							<Button type="submit" variant="outline" size="sm">Rename</Button>
						</form>
						<form method="POST" action="?/movePhase" use:enhance class="flex gap-1">
							<input type="hidden" name="id" value={phase.id} />
							<Button type="submit" variant="ghost" size="icon-sm" name="direction" value="up" disabled={i === 0} aria-label="Move {phase.name} up"><ChevronUp /></Button>
							<Button type="submit" variant="ghost" size="icon-sm" name="direction" value="down" disabled={i === data.bar.phases.length - 1} aria-label="Move {phase.name} down"><ChevronDown /></Button>
						</form>
					</li>
				{/each}
			</ol>
		{/if}
		{#if errorFor("renamePhase")}<p class="text-destructive text-sm">{errorFor("renamePhase")}</p>{/if}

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
			class="panel space-y-3 p-5">
			<h3 class="font-medium">Add a phase</h3>
			<div class="grid gap-3 sm:grid-cols-2">
				<label class="space-y-1.5">
					<span class="block text-sm">Name</span>
					<input name="name" required maxlength="100" placeholder="Decode" defaultValue={form?.action === "addPhase" && "name" in form ? form.name : ""} oninput={(e) => { if (!phaseSlugEdited) phaseSlug = slugify(e.currentTarget.value); }} class="field" />
				</label>
				<label class="space-y-1.5">
					<span class="block text-sm">Slug, used in the SDK</span>
					<input name="slug" required maxlength="64" pattern="[a-z0-9][a-z0-9_\-]*" placeholder="decode" value={phaseSlug} oninput={(e) => { phaseSlug = e.currentTarget.value; phaseSlugEdited = phaseSlug !== ""; }} class="field font-mono" aria-invalid={errorFor("addPhase") ? "true" : undefined} aria-describedby={errorFor("addPhase") ? "phase-error" : undefined} />
					{#if errorFor("addPhase")}<span id="phase-error" class="text-destructive block text-sm">{errorFor("addPhase")}</span>{/if}
				</label>
			</div>
			<Button type="submit">Add phase</Button>
		</form>
	</section>

	<section class="space-y-4">
		<h2 class="text-2xl font-medium">Minimum runs</h2>
		<form method="POST" action="?/minRuns" use:enhance={keep} class="space-y-3">
			<label class="block space-y-1.5">
				<span class="text-muted-foreground block text-sm">Runs needed before an estimate is served.</span>
				<input name="minRuns" type="number" required min="1" max="10000" step="1" value={data.bar.minRuns} class="field w-32 font-mono" aria-invalid={errorFor("minRuns") ? "true" : undefined} aria-describedby={errorFor("minRuns") ? "minruns-error" : undefined} />
			</label>
			{#if errorFor("minRuns")}<p id="minruns-error" class="text-destructive text-sm">{errorFor("minRuns")}</p>{/if}
			<div class="flex items-center gap-3">
				<Button type="submit" variant="outline">Save</Button>
				{#if saved("minRuns")}<span role="status" class="text-primary text-sm">Saved</span>{/if}
			</div>
		</form>
	</section>

	<section id="sdk-snippet" class="space-y-4">
		<h2 class="text-2xl font-medium">SDK snippet</h2>
		<p class="text-muted-foreground text-sm">With this bar's key and phases filled in. Install the SDK first: see the <a href="/docs#install" class="underline underline-offset-4">quickstart</a>.</p>
		<CodeBlock code={snippet}>
			{#snippet header()}<span class="font-mono">TypeScript</span>{/snippet}
		</CodeBlock>
	</section>

	<section class="border-destructive/40 space-y-3 rounded-xl border p-5">
		<h2 class="text-lg font-medium">Delete bar</h2>
		<p class="text-muted-foreground text-sm">Removes the bar, its phases and every stored timing. Apps still reporting to it get an unknown-bar error.</p>
		<Dialog id="delete-bar-dialog" title="Delete {data.bar.name}?" label="Delete bar" variant="destructive">
			{#snippet children(cancel)}
				<p class="text-muted-foreground text-sm">Its phases and every stored timing go with it. This cannot be undone.</p>
				<form method="POST" action="?/deleteBar" class="flex gap-2">
					<Button type="submit" variant="destructive">Delete bar</Button>
					{@render cancel()}
				</form>
			{/snippet}
		</Dialog>
	</section>
</div>
