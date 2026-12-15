<script lang="ts">
import "./layout.css";
import favicon from "#lib/assets/favicon.svg";
import Header from "#lib/Header.svelte";
import type { LayoutProps } from "./$types";

let { data, children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="flex min-h-dvh flex-col">
	<Header user={data.user} />
	<div class="flex-1">{@render children()}</div>
	<footer class="border-border/60 border-t">
		<div class="text-muted-foreground mx-auto flex max-w-5xl flex-wrap gap-x-6 gap-y-2 px-4 py-6 text-sm sm:px-6">
			<span>Crowdbar</span>
			<a href="/privacy" class="hover:text-foreground">Privacy</a>
			<a href="https://github.com/crowdbar/crowdbar" class="hover:text-foreground">GitHub</a>
			<a href="https://www.npmjs.com/package/crowdbar" class="hover:text-foreground">npm</a>
			<a href="https://pypi.org/project/crowdbar/" class="hover:text-foreground">PyPI</a>
		</div>
	</footer>
</div>
