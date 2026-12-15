<script lang="ts">
import type { Snippet } from "svelte";
import { Button, type ButtonVariant } from "#lib/components/ui/button/index.js";

// A native <dialog> opened and closed by invoker commands, so it works without JavaScript in
// current browsers; the click handlers only stand in where commands are not supported.
// `open` renders it already open, for a form that came back with an error inside it.
// The content gets the Cancel button, to place next to its own submit button.
let {
	id,
	title,
	label,
	variant = "outline",
	open = false,
	children,
}: {
	id: string;
	title: string;
	label: string;
	variant?: ButtonVariant;
	open?: boolean;
	children: Snippet<[Snippet]>;
} = $props();

let dialog: HTMLDialogElement;
const noCommands = () => !("command" in HTMLButtonElement.prototype);
</script>

<Button {variant} command="show-modal" commandfor={id} onclick={() => noCommands() && dialog.showModal()}>{label}</Button>
<dialog bind:this={dialog} {id} {open} aria-labelledby="{id}-title" class="panel text-foreground m-auto w-[min(28rem,calc(100%-2rem))] space-y-4 p-6 backdrop:bg-black/60">
	<h2 id="{id}-title" class="text-lg font-medium">{title}</h2>
	{@render children(cancel)}
</dialog>

{#snippet cancel()}
	<Button variant="ghost" command="close" commandfor={id} onclick={() => noCommands() && dialog.close()}>Cancel</Button>
{/snippet}
