<script lang="ts">
import type { Snippet } from "svelte";
import CopyButton from "#lib/CopyButton.svelte";

// The header holds a label or tabs; the copy button always copies exactly `code`.
let { code, header }: { code: string; header?: Snippet } = $props();
</script>

<figure class="panel min-w-0">
	<figcaption class="border-border text-muted-foreground flex min-h-10 items-center justify-between gap-2 border-b py-1 pr-1 pl-4 text-sm">
		{@render header?.()}
		<CopyButton text={code} class="ml-auto" />
	</figcaption>
	<pre class="overflow-x-auto p-4 font-mono text-sm leading-6"><code>{code}</code></pre>
</figure>
