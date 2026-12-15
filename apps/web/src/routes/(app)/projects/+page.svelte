<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import { enhance } from "$app/forms";

let { data, form } = $props();
</script>

<svelte:head><title>Projects · Crowdbar</title></svelte:head>

<h1 class="mb-8 text-4xl font-medium">Projects</h1>

<form method="POST" action="?/create" use:enhance class="panel mb-10 space-y-3 p-5">
	<label for="name" class="block text-sm font-medium">New project</label>
	<div class="flex flex-col gap-3 sm:flex-row">
		<input id="name" name="name" required maxlength="100" placeholder="My app" value={form?.name ?? ""} class="field" aria-invalid={form?.error ? "true" : undefined} aria-describedby={form?.error ? "name-error" : "name-help"} />
		<Button type="submit" class="shrink-0">Create project</Button>
	</div>
	{#if form?.error}
		<p id="name-error" class="text-destructive text-sm">{form.error}</p>
	{:else}
		<p id="name-help" class="text-muted-foreground text-sm">One project per app. It gets its own keys and bars.</p>
	{/if}
</form>

{#if data.projects.length === 0}
	<div class="border-border rounded-xl border border-dashed p-8 text-center">
		<p class="font-medium">No projects yet</p>
		<p class="text-muted-foreground text-sm">Create one above to get a key for the SDK.</p>
	</div>
{:else}
	<ul class="grid gap-4 sm:grid-cols-2">
		{#each data.projects as project (project.id)}
			<li>
				<a href="/projects/{project.id}" class="panel hover:border-foreground/30 block space-y-1 p-5 transition-colors">
					<span class="block text-lg font-medium">{project.name}</span>
					<code class="text-muted-foreground block truncate font-mono text-xs">{project.publicKey}</code>
				</a>
			</li>
		{/each}
	</ul>
{/if}
