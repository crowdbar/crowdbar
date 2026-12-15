<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import Dialog from "#lib/Dialog.svelte";

let { data, form } = $props();
</script>

<svelte:head><title>Account · Crowdbar</title></svelte:head>

<h1 class="mb-3 text-4xl font-medium">Account</h1>
<p class="text-muted-foreground mb-10">Signed in as {data.user.name} ({data.user.email}).</p>

<section class="border-destructive/40 space-y-3 rounded-xl border p-5">
	<h2 class="text-lg font-medium">Delete account</h2>
	<p class="text-muted-foreground text-sm">Removes your account, every project with its bars and stored timings, and your sign-in links. All your keys stop working at once. This cannot be undone.</p>
	<Dialog id="delete-account-dialog" title="Delete your account?" label="Delete account" variant="destructive" open={!!form?.error}>
		{#snippet children(cancel)}
			<form method="POST" action="?/deleteAccount" class="space-y-3">
				<label class="block space-y-1.5">
					<span class="block text-sm">Type <strong class="font-medium">{data.user.email}</strong> to confirm</span>
					<input name="confirmEmail" required autocomplete="off" class="field" aria-invalid={form?.error ? "true" : undefined} aria-describedby={form?.error ? "delete-error" : undefined} />
				</label>
				{#if form?.error}<p id="delete-error" class="text-destructive text-sm">{form.error}</p>{/if}
				<div class="flex gap-2">
					<Button type="submit" variant="destructive">Delete account</Button>
					{@render cancel()}
				</div>
			</form>
		{/snippet}
	</Dialog>
</section>
