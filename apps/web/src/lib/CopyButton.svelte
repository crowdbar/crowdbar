<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import Copy from "@lucide/svelte/icons/copy";

let { text, class: className = "" }: { text: string; class?: string } =
	$props();
let copied = $state(false);

async function copy() {
	await navigator.clipboard.writeText(text);
	copied = true;
	setTimeout(() => (copied = false), 2000);
}
</script>

<button
	type="button"
	onclick={copy}
	aria-label={copied ? "Copied" : "Copy to clipboard"}
	title={copied ? "Copied" : "Copy"}
	class="text-muted-foreground hover:text-foreground focus-visible:ring-ring shrink-0 rounded-md p-1.5 focus-visible:ring-2 focus-visible:outline-none {className}"
>
	{#if copied}<Check class="text-primary size-4" />{:else}<Copy class="size-4" />{/if}
</button>
<span class="sr-only" aria-live="polite">{copied ? "Copied" : ""}</span>
