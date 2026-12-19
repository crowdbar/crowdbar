<svelte:head><title>Privacy · Crowdbar</title></svelte:head>

<!-- Keep in step with the code: apps/api (what a run stores), the auth config (what an account stores), both wrangler.jsonc (no request logging). -->
<main class="doc mx-auto max-w-2xl space-y-12 px-4 py-10 sm:px-6">
	<h1 class="text-4xl font-medium">Privacy</h1>

	<section class="space-y-3">
		<h2 class="text-2xl font-medium">What apps send us</h2>
		<p>An app using Crowdbar reports, for each run of a progress bar, how long each phase took and, optionally, a segment label chosen by its developer (for example <code>mobile</code>).</p>
		<p>We keep only aggregates: per phase and per segment, a histogram of durations. Individual runs are not stored, so a run cannot be traced back later.</p>
	</section>

	<section class="space-y-3">
		<h2 class="text-2xl font-medium">What we never store</h2>
		<ul class="list-disc space-y-1 pl-6">
			<li>IP addresses. To rate-limit, the API hashes the caller's IP with the project and keeps that hash in memory for at most a minute; it is never written to disk.</li>
			<li>User agents, device identifiers or anything that identifies the people using an app.</li>
			<li>Request logs: the API and the dashboard have no request logging enabled.</li>
		</ul>
		<p>Developers: do not put personal data, such as user ids or emails, in segment labels.</p>
	</section>

	<section class="space-y-3">
		<h2 class="text-2xl font-medium">Developer accounts</h2>
		<p>Signing in to the dashboard with GitHub or Google stores your name, email address and avatar URL from that provider, plus the tokens it returns, used only for sign-in. Sessions do not record your IP address or user agent.</p>
		<p>Your projects store their name, bars, phases, settings and keys. Secret keys are stored only as a hash.</p>
	</section>

	<section class="space-y-3">
		<h2 class="text-2xl font-medium">Deletion</h2>
		<p>Deleting a bar or a project in the dashboard erases its timings and settings at once, and its keys stop working. Deleting your account, from the Account page, also erases all your projects and your sign-in links.</p>
	</section>

	<section class="space-y-3">
		<h2 class="text-2xl font-medium">Where it runs</h2>
		<p>Crowdbar runs on Cloudflare Workers, Durable Objects and D1. Cloudflare processes requests on our behalf.</p>
	</section>

	<section class="space-y-3">
		<h2 class="text-2xl font-medium">Contact</h2>
		<p>Questions about your data, or a request to see or erase it: <a href="mailto:contact@crowdbar.dev" class="underline underline-offset-4">contact@crowdbar.dev</a>.</p>
	</section>
</main>
