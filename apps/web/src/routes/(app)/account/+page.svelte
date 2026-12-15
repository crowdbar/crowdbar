<script lang="ts">
let { data, form } = $props();
</script>

<svelte:head><title>Account · Crowdbar</title></svelte:head>

<h1 class="mb-6 text-2xl font-medium">Account</h1>
<p class="mb-8 text-muted-foreground">Signed in as {data.user.name} ({data.user.email}).</p>

<section class="space-y-2">
	<h2 class="font-semibold">Delete account</h2>
	<p class="text-sm text-muted-foreground">Removes your account, every project with its bars and stored timings, and your sign-in links. All your keys stop working at once. This cannot be undone.</p>
	<form method="POST" action="?/deleteAccount" class="flex flex-wrap items-end gap-3">
		<label class="flex-1">
			<span class="block text-sm">Type <strong>{data.user.email}</strong> to confirm</span>
			<input name="confirmEmail" required autocomplete="off" class="w-full rounded border px-3 py-2" aria-invalid={form?.error ? "true" : undefined} aria-describedby={form?.error ? "delete-error" : undefined} />
		</label>
		<button class="rounded border border-destructive px-4 py-2 text-destructive">Delete account</button>
	</form>
	{#if form?.error}<p id="delete-error" class="text-sm text-destructive">{form.error}</p>{/if}
</section>
