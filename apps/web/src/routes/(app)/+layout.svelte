<script lang="ts">
let { children } = $props();
</script>

<div class="mx-auto max-w-3xl px-4 py-10 sm:px-6">
	{@render children()}
</div>
