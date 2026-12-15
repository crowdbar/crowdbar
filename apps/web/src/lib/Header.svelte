<script lang="ts">
import { authClient } from "#lib/auth-client.js";
import { Button } from "#lib/components/ui/button/index.js";
import Logo from "#lib/Logo.svelte";
import { goto } from "$app/navigation";
import { page } from "$app/state";

let { user }: { user: { email: string } | null } = $props();

const links = $derived([
	{ href: "/docs", label: "Docs" },
	{ href: "/demo", label: "Demo" },
	...(user ? [{ href: "/projects", label: "Projects" }] : []),
]);
const current = (href: string) =>
	page.url.pathname === href || page.url.pathname.startsWith(`${href}/`)
		? "page"
		: undefined;

async function signOut() {
	await authClient.signOut();
	await goto("/sign-in", { invalidateAll: true });
}
</script>

<header class="border-border bg-background/90 sticky top-0 z-40 border-b backdrop-blur-sm">
	<nav class="mx-auto flex h-14 max-w-5xl items-center gap-0.5 px-3 sm:gap-4 sm:px-6" aria-label="Main">
		<a href="/" class="mr-auto rounded-md" aria-label="Crowdbar home"><Logo /></a>
		{#each links as link (link.href)}
			<a
				href={link.href}
				aria-current={current(link.href)}
				class="text-muted-foreground hover:text-foreground aria-[current=page]:text-foreground rounded-md px-2 py-1 text-sm transition-colors"
			>{link.label}</a>
		{/each}
		{#if user}
			<a href="/account" aria-current={current("/account")} class="text-muted-foreground hover:text-foreground aria-[current=page]:text-foreground hidden max-w-48 truncate rounded-md px-2 py-1 text-sm sm:block">{user.email}</a>
			<Button variant="ghost" size="sm" onclick={signOut}>Sign out</Button>
		{:else}
			<a href="/sign-in" aria-current={current("/sign-in")} class="hover:text-foreground aria-[current=page]:text-foreground rounded-md px-2 py-1 text-sm font-medium transition-colors">Sign in</a>
		{/if}
	</nav>
</header>
