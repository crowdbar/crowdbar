import { llmsTxt } from "#lib/docs-samples.js";

export const prerender = true;

export const GET = () =>
	new Response(llmsTxt(), {
		headers: { "Content-Type": "text/markdown; charset=utf-8" },
	});
