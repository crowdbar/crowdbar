<script lang="ts">
import { authClient } from "#lib/auth-client.js";
import { Button } from "#lib/components/ui/button/index.js";

let { data } = $props();
// The provider whose redirect is under way: only its button changes.
let pending = $state<"github" | "google" | null>(null);
const labels = { github: "GitHub", google: "Google" };

async function signIn(provider: "github" | "google") {
	pending = provider;
	await authClient.signIn.social({ provider, callbackURL: data.redirectTo });
	pending = null;
}
</script>

<svelte:head><title>Sign in · Crowdbar</title></svelte:head>

<main class="mx-auto max-w-sm space-y-6 p-6">
	<h1 class="text-3xl font-medium">Sign in</h1>
	{#if data.providers.length === 0}
		<p class="text-muted-foreground">No sign-in provider is configured.</p>
	{/if}
	<div class="flex flex-col gap-3">
		{#each data.providers as provider (provider)}
			<Button size="lg" disabled={pending === provider} onclick={() => signIn(provider)}>
				{pending === provider ? `Opening ${labels[provider]}…` : `Continue with ${labels[provider]}`}
			</Button>
		{/each}
	</div>
</main>
