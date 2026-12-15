<script lang="ts">
// The last item is the current page, so it gets no link.
let { items }: { items: { href?: string; label: string }[] } = $props();
</script>

<nav aria-label="Breadcrumb" class="mb-4 text-sm">
	<ol class="text-muted-foreground flex flex-wrap items-center gap-1.5">
		{#each items as item, i (i)}
			<li class="flex items-center gap-1.5">
				{#if i > 0}<span aria-hidden="true">›</span>{/if}
				{#if item.href && i < items.length - 1}
					<a href={item.href} class="hover:text-foreground transition-colors">{item.label}</a>
				{:else}
					<span aria-current="page" class="text-foreground">{item.label}</span>
				{/if}
			</li>
		{/each}
	</ol>
</nav>
