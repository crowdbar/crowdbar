<script lang="ts">
import "./layout.css";
import favicon from "#lib/assets/favicon.svg";
import type { LayoutProps } from "./$types";

let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}

<footer class="mx-auto max-w-2xl p-6 text-sm text-gray-700"><a href="/privacy" class="underline">Privacy</a></footer>
