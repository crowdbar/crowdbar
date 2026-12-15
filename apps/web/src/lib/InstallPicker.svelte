<script lang="ts">
import CopyButton from "#lib/CopyButton.svelte";

let { lang }: { lang: "TypeScript" | "Python" } = $props();

const COMMANDS: Record<typeof lang, Record<string, string>> = {
	TypeScript: {
		npm: "npm install crowdbar",
		bun: "bun add crowdbar",
		pnpm: "pnpm add crowdbar",
		yarn: "yarn add crowdbar",
		deno: "deno add npm:crowdbar",
	},
	Python: {
		pip: "pip install crowdbar",
		uv: "uv add crowdbar",
		poetry: "poetry add crowdbar",
	},
};
// The picked package manager per language, starting on the most common one.
const picked = $state({ TypeScript: "npm", Python: "pip" });
const cmd = $derived(COMMANDS[lang][picked[lang]]);
</script>

<fieldset class="panel min-w-0 space-y-3 p-4">
	<legend class="sr-only">{lang} package manager</legend>
	<div class="flex flex-wrap items-center gap-1 text-sm">
		<span class="text-muted-foreground mr-2">{lang}</span>
		{#each Object.keys(COMMANDS[lang]) as tool (tool)}
			<label class="has-[:checked]:bg-foreground/10 has-[:checked]:text-foreground hover:text-foreground text-muted-foreground has-[:focus-visible]:ring-ring cursor-pointer rounded-md px-2 py-0.5 has-[:focus-visible]:ring-2">
				<input type="radio" class="sr-only" name="install-{lang}" value={tool} bind:group={picked[lang]} />
				{tool}
			</label>
		{/each}
	</div>
	<div class="bg-muted flex items-center rounded-md py-1 pr-1 pl-3">
		<code class="min-w-0 flex-1 overflow-x-auto font-mono text-sm whitespace-nowrap">{cmd}</code>
		<CopyButton text={cmd} />
	</div>
</fieldset>
