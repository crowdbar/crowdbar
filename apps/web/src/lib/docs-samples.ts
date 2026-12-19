// The code samples shown on /docs, also served in /llms.txt and required verbatim in both SDK
// READMEs (test/docs-samples.test.ts). Keep them in step with SPEC.md and both SDKs.
export const SAMPLES = {
	ts: `import { Crowdbar } from "crowdbar";

const crowdbar = new Crowdbar({ key: "cb_pub_..." });
const run = await crowdbar.start("video-export", { segment: "mobile" });

const stop = run.onProgress(({ ready, progress, remainingMs }) => {
	// draw your bar: progress goes from 0 to 1, remainingMs is null until ready
});

run.phase("decode"); // starts decode
run.phase("encode"); // ends decode, starts encode
run.phase("upload");
run.finish(); // ends upload, sends the timings and stops the updates
// if the job fails instead: call stop() and never finish(), and nothing is sent`,

	py: `from crowdbar import Crowdbar

crowdbar = Crowdbar(key="cb_pub_...")

with crowdbar.run("video-export", segment="mobile") as run:
    with run.phase("decode"):
        decode()  # run.progress and run.remaining_ms are live: read them when you redraw
    with run.phase("encode"):
        encode()
    with run.phase("upload"):
        upload()
# leaving the block sends the timings; an exception inside it sends nothing`,

	pyRedraw: `import threading


def redraw(run, done):
    while not done.wait(0.1):  # every 100 ms until the job ends
        left = "?" if run.remaining_ms is None else f"{run.remaining_ms / 1000:.1f} s"
        print(f"\\r{run.progress:4.0%}  {left} left", end="", flush=True)


with crowdbar.run("video-export") as run:
    done = threading.Event()
    threading.Thread(target=redraw, args=(run, done), daemon=True).start()
    try:
        with run.phase("decode"):
            decode()
        with run.phase("encode"):
            encode()
    finally:
        done.set()`,
	runBody: `POST https://api.crowdbar.dev/v1/runs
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

→ 202 { "ignored": [] }`,

	estimate: `GET https://api.crowdbar.dev/v1/bars/video-export/estimate?segment=mobile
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
}`,
};

// /llms.txt: the quickstart and API reference as Markdown for coding agents (llmstxt.org).
// It carries the same facts as /docs; update both together.
export function llmsTxt() {
	return `# Crowdbar

> Crowdsourced timing for progress bars. Your app reports how long each phase of a job took; the API returns per-phase duration estimates, learned from every run, so the next progress bar shows accurate progress and time left. TypeScript SDK on npm and Python SDK on PyPI, both named \`crowdbar\`, MIT licensed, headless (you draw the bar).

## Quickstart

1. Sign in at https://crowdbar.dev/projects, create a project, then a bar (for example \`video-export\`) with its phases in the order your job runs them (\`decode\`, \`encode\`, \`upload\`). The bar's page shows a ready-to-copy snippet with the project's public key.
2. Install: \`npm install crowdbar\` (TypeScript, browsers and servers, no dependencies) or \`pip install crowdbar\` (Python 3.10 or later, standard library only).
3. Time the job:

\`\`\`ts
${SAMPLES.ts}
\`\`\`

\`\`\`python
${SAMPLES.py}
\`\`\`

In Python, nothing redraws while a phase blocks: read the run from your own thread or UI loop, for example:

\`\`\`python
${SAMPLES.pyRedraw}
\`\`\`

## Options

- TypeScript: \`new Crowdbar({ key, baseUrl, timeoutMs })\`. \`baseUrl\` defaults to \`https://api.crowdbar.dev/v1\`; \`timeoutMs\` (default 3000) is how long \`start()\` waits for an estimate. \`crowdbar.start(bar, { segment })\`.
- Python: \`Crowdbar(key, base_url="https://api.crowdbar.dev/v1", timeout=3.0)\`, \`timeout\` in seconds. \`crowdbar.run(bar, segment=None)\`.
- Create one client per app or process and reuse it, so estimates stay cached.

## Behaviour to rely on

- The SDKs never throw or raise into your app. Without an estimate (too few runs yet, a slow network, a wrong key or bar name), \`ready\` is false, \`remainingMs\` / \`remaining_ms\` is null, and the run still reports its timings.
- \`start()\` (TypeScript) and \`run()\` (Python) wait at most 3 seconds for the estimate: \`timeoutMs\` in TypeScript, \`timeout\` in seconds in Python.
- A failed job must report nothing, so it does not skew the estimate: in TypeScript, never call \`finish()\` (call the function returned by \`onProgress\` to stop the updates); in Python, an exception inside \`with crowdbar.run(...)\` sends nothing.
- \`phase(name)\` ends the current phase and starts the next; \`finish()\` ends the last one and sends the report. Phase names are the slugs defined on the bar; unknown ones are ignored and logged once per bar.
- Progress goes from 0 to 1, never backwards, stays below 1 until the run finishes, and moves ahead when a phase ends sooner than expected. A phase that runs longer than its estimate holds just short of its end.
- In TypeScript, \`onProgress\` calls you on every phase change and every 100 ms until \`finish()\`; until then its timer keeps a Node or Bun script running, so call \`finish()\` or the returned \`stop()\`. In Python, read \`run.progress\` and \`run.remaining_ms\` whenever you redraw; after a failure they stay where the job stopped.
- In Python, \`with run.phase(...)\` ends the phase when its block exits, so time between blocks is not counted; \`run.phase(name)\` without \`with\` runs until the next phase, like TypeScript.
- A script may exit right after \`finish()\`: in TypeScript the report is sent with \`keepalive\` (it survives a page change) and the pending request keeps Node or Bun running until it is sent; in Python the interpreter waits up to \`timeout\` seconds at exit for reports still in flight.
- Estimates are cached for 60 seconds, by the API and by the SDK.

## Segments

When some runs are slower for a reason your app knows (device class, file size bucket, region), pass it as a segment: \`{ segment: "mobile" }\` in TypeScript, \`segment="mobile"\` in Python. Each segment gets its own estimate and falls back to the bar's overall estimate until it has enough runs. Labels are 1 to 64 characters, up to 100 per bar. Never put personal data in them.

## Keys

- Public key (\`cb_pub_…\`): ships inside your app; reports runs and reads estimates.
- Secret key (\`cb_sec_…\`): for your servers only. With "Restrict estimates" on in the project, only the secret key can read estimates, and apps fetch them through your backend.
- A project can limit which websites may report runs with an allowed-origins list. Requests without an origin (servers, desktop and mobile apps) are always accepted.

## API reference

Base URL \`https://api.crowdbar.dev/v1\`, JSON in and out, CORS open, the key in \`Authorization: Bearer <key>\`.

### Report a run

\`\`\`http
${SAMPLES.runBody}
\`\`\`

- A run may skip phases. Phases the bar does not define are ignored and listed in \`ignored\`.
- Each duration must be from 0 ms to 7 days.
- Errors: 400 malformed body, 401 unknown key, 403 browser origin not allowed, 404 unknown bar, 422 no known phase or a duration out of bounds, 429 over 30 runs a minute from one client or 1,000 for the bar.

### Read an estimate

\`\`\`http
${SAMPLES.estimate}
\`\`\`

- \`ready\` is false, with no phases, until the bar has its minimum number of runs (1 by default, set per bar). \`fallback\` is true when the segment had too few runs and the overall estimate was served.
- Cached for 60 seconds (\`Cache-Control: max-age=60\`). A bar that is not ready yet is never cached.
- Errors: 400 invalid segment, 401 unknown key, 403 public key on a project that restricts estimates, 404 unknown bar.

## Links

- Docs: https://crowdbar.dev/docs
- Live demo: https://crowdbar.dev/demo
- npm: https://www.npmjs.com/package/crowdbar
- PyPI: https://pypi.org/project/crowdbar/
- Source (AGPL-3.0, SDKs MIT): https://github.com/crowdbar/crowdbar
`;
}
