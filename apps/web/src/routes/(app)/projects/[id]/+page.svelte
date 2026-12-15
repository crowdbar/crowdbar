<script lang="ts">
import { untrack } from "svelte";
import { slugify } from "#lib/slugify.js";
import { enhance } from "$app/forms";

let { data, form } = $props();

// The slug follows the name until the developer types in the slug field (or clears it again).
// Seeded once from a failed no-JS submission; afterwards the input owns it.
let slug = $state(untrack(() => form?.slug ?? ""));
let slugEdited = untrack(() => slug !== "");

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
</script>

<svelte:head><title>{data.project.name} · Crowdbar</title></svelte:head>

<p class="mb-2 text-sm"><a href="/projects" class="underline">← Projects</a></p>
<h1 class="mb-6 text-2xl font-medium">{data.project.name}</h1>
<section class="mb-8 space-y-2">
	<h2 class="font-semibold">Public key</h2>
	<p class="text-sm text-muted-foreground">Use it in the SDK. It ships inside your app, so it is not a secret.</p>
	<code class="block rounded bg-muted p-3">{data.project.publicKey}</code>
</section>

<section class="mb-8 space-y-2">
	<h2 class="font-semibold">Secret key</h2>
	<p class="text-sm text-muted-foreground">For your own servers only; never put it in an app. It is shown once: Crowdbar keeps only a hash.</p>
	{#if form?.action === "secretKey"}
		<p class="text-sm font-medium">Copy it now, it will not be shown again:</p>
		<code class="block rounded bg-muted p-3">{form.secretKey}</code>
	{/if}
	<form method="POST" action="?/secretKey" use:enhance onsubmit={(e) => { if (data.project.hasSecretKey && !confirm("The current secret key will stop working at once. Continue?")) e.preventDefault(); }}>
		<button class="rounded border px-4 py-2">{data.project.hasSecretKey ? "Rotate secret key" : "Create secret key"}</button>
	</form>
</section>

<section class="mb-8 space-y-2">
	<h2 class="font-semibold">Restrict estimates</h2>
	<form method="POST" action="?/restrict" use:enhance={() => ({ update }) => update({ reset: false })} class="space-y-2">
		<label class="flex items-center gap-2">
			<input type="checkbox" name="restrict" checked={data.project.restrictEstimates} aria-describedby="restrict-help" />
			<span>Only the secret key can read estimates</span>
		</label>
		<p id="restrict-help" class="text-sm text-muted-foreground">
			The public key can still report runs. Browser and mobile apps then cannot read estimates themselves: fetch them from your own backend with the secret key and pass them on.
		</p>
		<button class="rounded border px-4 py-2">Save</button>
	</form>
	{#if restrictError}<p class="text-sm text-destructive">{restrictError}</p>{/if}
</section>

<section class="mb-8 space-y-2">
	<h2 class="font-semibold">Allowed origins</h2>
	<p class="text-sm text-muted-foreground">
		Websites allowed to report runs with this key, one per line, like <code>https://app.example.com</code>. Leave empty to allow any.
		Requests without an origin (servers, desktop and mobile apps) are always accepted.
	</p>
	<form method="POST" action="?/origins" use:enhance={() => ({ update }) => update({ reset: false })} class="space-y-2">
		<label>
			<span class="sr-only">Allowed origins</span>
			<textarea name="origins" rows="3" class="w-full rounded border px-3 py-2 font-mono text-sm" aria-invalid={originsError ? "true" : undefined} aria-describedby={originsError ? "origins-error" : undefined}>{form?.action === "origins" ? form.origins : data.project.allowedOrigins.join("\n")}</textarea>
		</label>
		<button class="rounded border px-4 py-2">Save</button>
	</form>
	{#if originsError}<p id="origins-error" class="text-sm text-destructive">{originsError}</p>{/if}
</section>

<section class="space-y-4">
	<h2 class="font-semibold">Bars</h2>
	<form method="POST" action="?/createBar" use:enhance class="flex flex-wrap items-end gap-3">
		<label class="flex-1">
			<span class="block text-sm">Name</span>
			<input name="name" required maxlength="100" placeholder="Video export" value={form?.name ?? ""} oninput={(e) => { if (!slugEdited) slug = slugify(e.currentTarget.value); }} class="w-full rounded border px-3 py-2" />
		</label>
		<label class="flex-1">
			<span class="block text-sm">Slug (used in the SDK)</span>
			<input name="slug" required maxlength="64" pattern="[a-z0-9][a-z0-9_\-]*" placeholder="video-export" value={slug} oninput={(e) => { slug = e.currentTarget.value; slugEdited = slug !== ""; }} class="w-full rounded border px-3 py-2 font-mono" aria-invalid={barError ? "true" : undefined} aria-describedby={barError ? "bar-error" : undefined} />
		</label>
		<button class="rounded bg-primary px-4 py-2 text-primary-foreground">Add bar</button>
	</form>
	{#if barError}<p id="bar-error" class="text-sm text-destructive">{barError}</p>{/if}

	{#if data.bars.length === 0}
		<p class="text-muted-foreground">No bars yet. A bar is one progress bar in your app, made of ordered phases.</p>
	{:else}
		<ul class="divide-y rounded border">
			{#each data.bars as bar (bar.id)}
				<li class="flex items-center justify-between gap-4 p-4">
					<a href="/projects/{data.project.id}/bars/{bar.slug}" class="font-medium underline">{bar.name}</a>
					<code class="text-sm text-muted-foreground">{bar.slug}</code>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<section class="mt-8 space-y-2">
	<h2 class="font-semibold">Delete project</h2>
	<p class="text-sm text-muted-foreground">Removes the project, its bars and every stored timing. Both keys stop working at once. This cannot be undone.</p>
	<form method="POST" action="?/deleteProject" class="flex flex-wrap items-end gap-3">
		<label class="flex-1">
			<span class="block text-sm">Type <strong>{data.project.name}</strong> to confirm</span>
			<input name="confirmName" required autocomplete="off" class="w-full rounded border px-3 py-2" aria-invalid={deleteError ? "true" : undefined} aria-describedby={deleteError ? "delete-error" : undefined} />
		</label>
		<button class="rounded border border-destructive px-4 py-2 text-destructive">Delete project</button>
	</form>
	{#if deleteError}<p id="delete-error" class="text-sm text-destructive">{deleteError}</p>{/if}
</section>
