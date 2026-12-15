<script lang="ts">
import { untrack } from "svelte";
import Breadcrumbs from "#lib/Breadcrumbs.svelte";
import CopyButton from "#lib/CopyButton.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import Dialog from "#lib/Dialog.svelte";
import { PROJECT_TABS, projectTab } from "#lib/project-tab.js";
import { slugify } from "#lib/slugify.js";
import { enhance } from "$app/forms";
import { page } from "$app/state";

let { data, form } = $props();

// The slug follows the name until the developer types in the slug field (or clears it again).
// Seeded once from a failed no-JS submission; afterwards the input owns it.
let slug = $state(untrack(() => form?.slug ?? ""));
let slugEdited = untrack(() => slug !== "");

const tab = $derived(projectTab(page.url.searchParams, form?.action));
const TAB_LABELS = { bars: "Bars", keys: "Keys", settings: "Settings" };

const deleteError = $derived(
	form?.action === "deleteProject" ? form.error : undefined,
);
const restrictError = $derived(
	form?.action === "restrict" ? form.error : undefined,
);
const barError = $derived(form?.action ? undefined : form?.error);
const originsError = $derived(
	form?.action === "origins" ? form.error : undefined,
);
const saved = (action: string) => form?.action === action && "saved" in form;
// Saves keep what was typed in the form.
const keep =
	() =>
	async ({ update }: { update: (o: { reset: boolean }) => Promise<void> }) =>
		update({ reset: false });
</script>

<svelte:head><title>{data.project.name} · Crowdbar</title></svelte:head>

<Breadcrumbs items={[{ href: "/projects", label: "Projects" }, { label: data.project.name }]} />
<h1 class="mb-6 text-4xl font-medium">{data.project.name}</h1>

<nav aria-label="Project sections" class="border-border mb-8 flex gap-1 border-b">
	{#each PROJECT_TABS as t (t)}
		<a
			href="?tab={t}"
			aria-current={tab === t ? "page" : undefined}
			class="text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground -mb-px border-b-2 border-transparent px-3 py-2 text-sm transition-colors"
		>{TAB_LABELS[t]}</a>
	{/each}
</nav>

{#if tab === "bars"}
	<section class="space-y-6" aria-label="Bars">
		<form method="POST" action="?/createBar" use:enhance class="panel space-y-3 p-5">
			<h2 class="text-lg font-medium">New bar</h2>
			<div class="grid gap-3 sm:grid-cols-2">
				<label class="space-y-1.5">
					<span class="block text-sm">Name</span>
					<!-- defaultValue, not value: a value bound to `form` would be re-applied, wiping what was typed, whenever the slug updates. -->
					<input name="name" required maxlength="100" placeholder="Video export" defaultValue={form?.name ?? ""} oninput={(e) => { if (!slugEdited) slug = slugify(e.currentTarget.value); }} class="field" />
				</label>
				<label class="space-y-1.5">
					<span class="block text-sm">Slug, used in the SDK</span>
					<input name="slug" required maxlength="64" pattern="[a-z0-9][a-z0-9_\-]*" placeholder="video-export" value={slug} oninput={(e) => { slug = e.currentTarget.value; slugEdited = slug !== ""; }} class="field font-mono" aria-invalid={barError ? "true" : undefined} aria-describedby={barError ? "bar-error" : undefined} />
					{#if barError}<span id="bar-error" class="text-destructive block text-sm">{barError}</span>{/if}
				</label>
			</div>
			<Button type="submit">Add bar</Button>
		</form>

		{#if data.bars.length === 0}
			<div class="border-border rounded-xl border border-dashed p-8 text-center">
				<p class="font-medium">No bars yet</p>
				<p class="text-muted-foreground text-sm">A bar is one progress bar in your app, made of ordered phases.</p>
			</div>
		{:else}
			<ul class="panel divide-border divide-y">
				{#each data.bars as bar (bar.id)}
					<li>
						<a href="/projects/{data.project.id}/bars/{bar.slug}" class="hover:bg-foreground/5 flex items-center justify-between gap-4 px-5 py-4 transition-colors">
							<span class="font-medium">{bar.name}</span>
							<code class="text-muted-foreground font-mono text-sm">{bar.slug}</code>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{:else if tab === "keys"}
	<div class="space-y-10">
		<section class="space-y-3">
			<h2 class="text-lg font-medium">Public key</h2>
			<p class="text-muted-foreground text-sm">Use it in the SDK. It ships inside your app, so it is not a secret.</p>
			<div class="bg-muted flex items-center rounded-md py-1 pr-1 pl-3">
				<code class="min-w-0 flex-1 overflow-x-auto font-mono text-sm whitespace-nowrap">{data.project.publicKey}</code>
				<CopyButton text={data.project.publicKey} />
			</div>
		</section>

		<section class="space-y-3">
			<h2 class="text-lg font-medium">Secret key</h2>
			<p class="text-muted-foreground text-sm">For your own servers only; never put it in an app. Crowdbar keeps only a hash, so it is shown once.</p>
			{#if form?.action === "secretKey" && form.secretKey}
				<div role="status" class="border-primary/60 bg-primary/10 space-y-2 rounded-lg border p-4">
					<p class="text-sm font-medium">Copy it now: it will not be shown again.</p>
					<div class="bg-background flex items-center rounded-md py-1 pr-1 pl-3">
						<code class="min-w-0 flex-1 overflow-x-auto font-mono text-sm whitespace-nowrap">{form.secretKey}</code>
						<CopyButton text={form.secretKey} />
					</div>
				</div>
			{/if}
			{#if data.project.hasSecretKey}
				<Dialog id="rotate-dialog" title="Rotate the secret key?" label="Rotate secret key">
					{#snippet children(cancel)}
					<p class="text-muted-foreground text-sm">The current secret key stops working at once. Servers using it need the new one.</p>
					<form method="POST" action="?/secretKey" use:enhance={() => async ({ update }) => { (document.getElementById("rotate-dialog") as HTMLDialogElement | null)?.close(); await update(); }}>
						<div class="flex gap-2"><Button type="submit" variant="destructive">Rotate</Button>{@render cancel()}</div>
					</form>
					{/snippet}
				</Dialog>
			{:else}
				<form method="POST" action="?/secretKey" use:enhance>
					<Button type="submit" variant="outline">Create secret key</Button>
				</form>
			{/if}
		</section>
	</div>
{:else}
	<div class="space-y-10">
		<section class="space-y-3">
			<h2 class="text-lg font-medium">Restrict estimates</h2>
			<form method="POST" action="?/restrict" use:enhance={keep} class="space-y-3">
				<label class="flex items-center gap-2">
					<input type="checkbox" name="restrict" class="accent-primary size-4" checked={data.project.restrictEstimates} aria-describedby="restrict-help" />
					<span>Only the secret key can read estimates</span>
				</label>
				<p id="restrict-help" class="text-muted-foreground text-sm">
					The public key can still report runs. Browser and mobile apps then cannot read estimates themselves: fetch them from your own backend with the secret key and pass them on.
				</p>
				<div class="flex items-center gap-3">
					<Button type="submit" variant="outline">Save</Button>
					{#if saved("restrict")}<span role="status" class="text-primary text-sm">Saved</span>{/if}
				</div>
				{#if restrictError}<p class="text-destructive text-sm">{restrictError}</p>{/if}
			</form>
		</section>

		<section class="space-y-3">
			<h2 class="text-lg font-medium">Allowed origins</h2>
			<p class="text-muted-foreground text-sm">
				Websites allowed to report runs with this key, one per line, like <code class="font-mono">https://app.example.com</code>. Leave empty to allow any.
				Requests without an origin (servers, desktop and mobile apps) are always accepted.
			</p>
			<form method="POST" action="?/origins" use:enhance={keep} class="space-y-3">
				<label class="block">
					<span class="sr-only">Allowed origins</span>
					<textarea name="origins" rows="3" class="field font-mono" aria-invalid={originsError ? "true" : undefined} aria-describedby={originsError ? "origins-error" : undefined}>{form?.action === "origins" && "origins" in form ? form.origins : data.project.allowedOrigins.join("\n")}</textarea>
				</label>
				{#if originsError}<p id="origins-error" class="text-destructive text-sm">{originsError}</p>{/if}
				<div class="flex items-center gap-3">
					<Button type="submit" variant="outline">Save</Button>
					{#if saved("origins")}<span role="status" class="text-primary text-sm">Saved</span>{/if}
				</div>
			</form>
		</section>

		<section class="border-destructive/40 space-y-3 rounded-xl border p-5">
			<h2 class="text-lg font-medium">Delete project</h2>
			<p class="text-muted-foreground text-sm">Removes the project, its bars and every stored timing. Both keys stop working at once. This cannot be undone.</p>
			<Dialog id="delete-dialog" title="Delete {data.project.name}?" label="Delete project" variant="destructive" open={!!deleteError}>
				{#snippet children(cancel)}
				<form method="POST" action="?/deleteProject" class="space-y-3">
					<label class="block space-y-1.5">
						<span class="block text-sm">Type <strong class="font-medium">{data.project.name}</strong> to confirm</span>
						<input name="confirmName" required autocomplete="off" class="field" aria-invalid={deleteError ? "true" : undefined} aria-describedby={deleteError ? "delete-error" : undefined} />
					</label>
					{#if deleteError}<p id="delete-error" class="text-destructive text-sm">{deleteError}</p>{/if}
					<div class="flex gap-2"><Button type="submit" variant="destructive">Delete project</Button>{@render cancel()}</div>
				</form>
				{/snippet}
			</Dialog>
		</section>
	</div>
{/if}
