<script lang="ts">
import CodeBlock from "#lib/CodeBlock.svelte";
import InstallPicker from "#lib/InstallPicker.svelte";

const SECTIONS = [
	{ id: "project", title: "Create a project and a bar" },
	{ id: "install", title: "Install the SDK" },
	{ id: "time", title: "Time your job" },
	{ id: "segments", title: "Segments" },
	{ id: "keys", title: "Keys" },
	{ id: "api", title: "API reference" },
];
const LANGS = [
	{ id: "ts", label: "TypeScript" },
	{ id: "py", label: "Python" },
] as const;
// One choice for the whole page: every tab group shows the same language.
let lang = $state<"ts" | "py">("ts");

// Code samples as strings, so braces need no escaping; keep them in step with SPEC.md and both SDKs.
const ts = `import { Crowdbar } from "crowdbar";

const crowdbar = new Crowdbar({ key: "cb_pub_..." });
const run = await crowdbar.start("video-export", { segment: "mobile" });

const stop = run.onProgress(({ ready, progress, remainingMs }) => {
	// draw your bar: progress goes from 0 to 1, remainingMs is null until ready
});

run.phase("decode"); // starts decode
run.phase("encode"); // ends decode, starts encode
run.phase("upload");
run.finish(); // ends upload, sends the timings and stops the updates
// if the job fails instead: call stop() and never finish(), and nothing is sent`;

const py = `from crowdbar import Crowdbar

crowdbar = Crowdbar(key="cb_pub_...")

with crowdbar.run("video-export", segment="mobile") as run:
    with run.phase("decode"):
        decode()  # run.progress and run.remaining_ms are live: read them when you redraw
    with run.phase("encode"):
        encode()
    with run.phase("upload"):
        upload()
# leaving the block sends the timings; an exception inside it sends nothing`;

const runBody = `POST https://api.crowdbar.dev/v1/runs
Authorization: Bearer cb_pub_...

{
	"bar": "video-export",
	"segment": "mobile",
	"phases": [
		{ "phase": "decode", "ms": 1240 },
		{ "phase": "encode", "ms": 8730 },
		{ "phase": "upload", "ms": 2105 }
	]
}

→ 202 { "ignored": [] }`;

const estimate = `GET https://api.crowdbar.dev/v1/bars/video-export/estimate?segment=mobile
Authorization: Bearer cb_pub_...

→ 200 {
	"bar": "video-export",
	"segment": "mobile",
	"fallback": false,
	"ready": true,
	"phases": [
		{ "phase": "decode", "p50": 1200, "p90": 2100, "samples": 57 },
		{ "phase": "encode", "p50": 8400, "p90": 13900, "samples": 57 },
		{ "phase": "upload", "p50": 2000, "p90": 4800, "samples": 57 }
	]
}`;
</script>

<svelte:head><title>Quickstart · Crowdbar</title></svelte:head>

{#snippet langTabs(group: string)}
	<div role="radiogroup" aria-label="Language" class="flex gap-1">
		{#each LANGS as l (l.id)}
			<label class="has-[:checked]:bg-foreground/10 has-[:checked]:text-foreground hover:text-foreground has-[:focus-visible]:ring-ring cursor-pointer rounded-md px-2 py-0.5 has-[:focus-visible]:ring-2">
				<input type="radio" class="sr-only" name="lang-{group}" value={l.id} bind:group={lang} />
				{l.label}
			</label>
		{/each}
	</div>
{/snippet}

<div class="mx-auto max-w-5xl px-4 py-10 sm:px-6 md:grid md:grid-cols-[11rem_minmax(0,1fr)] md:gap-12">
	<nav aria-label="On this page" class="mb-8 md:mb-0">
		<div class="space-y-2 text-sm md:sticky md:top-24">
			<p class="text-muted-foreground">On this page</p>
			<ol class="space-y-1">
				{#each SECTIONS as section (section.id)}
					<li><a href="#{section.id}" class="text-muted-foreground hover:text-foreground transition-colors">{section.title}</a></li>
				{/each}
			</ol>
		</div>
	</nav>

	<main class="doc min-w-0 max-w-2xl space-y-12">
		<header class="space-y-3">
			<h1 class="text-4xl font-medium">Quickstart</h1>
			<p class="text-muted-foreground text-lg">From a new project to a progress bar that learns, in three steps.</p>
		</header>

		<section id="project" class="space-y-3">
			<h2 class="text-2xl font-medium"><span class="text-muted-foreground mr-2 font-mono text-base">01</span>Create a project and a bar</h2>
			<p><a href="/projects" class="underline underline-offset-4">Sign in</a>, create a project, then a bar (for example <code>video-export</code>) with its phases in the order your job runs them (<code>decode</code>, <code>encode</code>, <code>upload</code>). The bar's page gives you a ready-to-copy snippet with your key.</p>
		</section>

		<section id="install" class="space-y-3">
			<h2 class="text-2xl font-medium"><span class="text-muted-foreground mr-2 font-mono text-base">02</span>Install the SDK</h2>
			<p>TypeScript, for browsers and servers: <a href="https://www.npmjs.com/package/crowdbar" class="underline underline-offset-4">crowdbar on npm</a>. Python 3.10 or later, standard library only: <a href="https://pypi.org/project/crowdbar/" class="underline underline-offset-4">crowdbar on PyPI</a>. Both are MIT licensed.</p>
			<div class="grid gap-4">
				<InstallPicker lang="TypeScript" />
				<InstallPicker lang="Python" />
			</div>
		</section>

		<section id="time" class="space-y-3">
			<h2 class="text-2xl font-medium"><span class="text-muted-foreground mr-2 font-mono text-base">03</span>Time your job</h2>
			<p>Both SDKs are headless: they tell you the progress and the time left, and you draw the bar. They never throw into your app; without an estimate yet, <code>ready</code> is false and the job runs as usual.</p>
			<CodeBlock code={lang === "ts" ? ts : py}>
				{#snippet header()}{@render langTabs("time")}{/snippet}
			</CodeBlock>
			<p class="text-muted-foreground text-sm">The first runs report timings; estimates start once a bar has its minimum number of runs (1 by default, set per bar). A failed job should report nothing, so it does not skew the estimate: in TypeScript, never call <code>finish()</code>; in Python, an exception inside <code>with crowdbar.run(...)</code> does it for you.</p>
			<p class="text-muted-foreground text-sm">In TypeScript, <code>onProgress</code> calls you on every phase change and every 100 ms until <code>finish()</code>, and returns a function that stops the updates (until then its timer keeps a script running). In Python, read the properties whenever you redraw. Progress stays below 100% until the run finishes, and moves ahead when a phase ends sooner than expected.</p>
			<p class="text-muted-foreground text-sm"><code>start()</code> and <code>run()</code> wait at most 3 seconds for the estimate (<code>timeoutMs</code> in TypeScript, <code>timeout</code> in seconds in Python). Without one in time (a slow network, a wrong key or bar name, or too few runs yet), the run goes on with <code>ready</code> false and still reports.</p>
		</section>

		<section id="segments" class="space-y-3">
			<h2 class="text-2xl font-medium">Segments</h2>
			<p>Pass one whenever you know what makes runs slower. If some runs are slower for a reason your app knows (device class, file size bucket, region), pass that as a segment: <code>{'{ segment: "mobile" }'}</code> in TypeScript, <code>segment="mobile"</code> in Python. Each segment gets its own estimate, and falls back to the bar's overall estimate until it has enough runs.</p>
			<p>To see the difference, run the <a href="/demo" class="underline underline-offset-4">demo</a> in its high-variance mode, where a hidden factor slows whole runs: a third bar uses a segment, and the demo shows the mean ETA error of each bar from real runs. Keep labels short (1 to 64 characters, up to 100 per bar) and never put personal data in them.</p>
		</section>

		<section id="keys" class="space-y-3">
			<h2 class="text-2xl font-medium">Keys</h2>
			<p>The <strong class="font-medium">public key</strong> (<code>cb_pub_…</code>) ships inside your app and can report runs and read estimates. The <strong class="font-medium">secret key</strong> (<code>cb_sec_…</code>) is for your servers only. Turn on <em>Restrict estimates</em> in the project to make estimates readable with the secret key only; your apps then fetch them through your backend. You can also limit which websites may report runs with an allowed-origins list.</p>
		</section>

		<section id="api" class="space-y-3">
			<h2 class="text-2xl font-medium">API reference</h2>
			<p>Base URL <code>https://api.crowdbar.dev/v1</code>, JSON in and out, CORS open, the key in <code>Authorization: Bearer &lt;key&gt;</code>.</p>
			<h3 class="pt-2 text-lg font-medium">Report a run</h3>
			<CodeBlock code={runBody}>
				{#snippet header()}<span class="font-mono">POST /runs</span>{/snippet}
			</CodeBlock>
			<ul class="text-muted-foreground list-disc space-y-1 pl-6 text-sm">
				<li>A run may skip phases. Phases the bar does not define are ignored, listed in <code>ignored</code>, and logged once per bar by the SDKs.</li>
				<li>Each duration must be from 0 ms to 7 days.</li>
				<li>Errors: <code>400</code> malformed body, <code>401</code> unknown key, <code>403</code> browser origin not allowed, <code>404</code> unknown bar, <code>422</code> no known phase or a duration out of bounds, <code>429</code> over 30 runs a minute from one client or 1,000 for the bar.</li>
			</ul>
			<h3 class="pt-2 text-lg font-medium">Read an estimate</h3>
			<CodeBlock code={estimate}>
				{#snippet header()}<span class="font-mono">GET /bars/:bar/estimate</span>{/snippet}
			</CodeBlock>
			<ul class="text-muted-foreground list-disc space-y-1 pl-6 text-sm">
				<li><code>ready</code> is false, with no phases, until the bar has its minimum number of runs. <code>fallback</code> is true when the segment had too few runs and the overall estimate was served.</li>
				<li>Estimates are cached for 60 seconds (<code>Cache-Control: max-age=60</code>); new runs show up within that time. A bar that is not ready yet is never cached, so its first estimate arrives as soon as it has enough runs.</li>
				<li>Errors: <code>400</code> invalid segment, <code>401</code> unknown key, <code>403</code> public key on a project that restricts estimates, <code>404</code> unknown bar.</li>
			</ul>
		</section>
	</main>
</div>
