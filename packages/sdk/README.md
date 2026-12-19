# crowdbar

TypeScript client for [Crowdbar](https://crowdbar.dev): report how long each phase of a job took, and get accurate progress and remaining time for the next run, learned from every run. Headless (you draw the bar), no dependencies, works in browsers and on servers. MIT licensed.

## Install

```sh
npm install crowdbar
```

Or `bun add crowdbar`, `pnpm add crowdbar`, `yarn add crowdbar`, `deno add npm:crowdbar`.

## Use

Create a project and a bar with its phases at https://crowdbar.dev/projects; the bar's page gives you the public key and a ready-to-copy snippet.

```ts
import { Crowdbar } from "crowdbar";

const crowdbar = new Crowdbar({ key: "cb_pub_..." });
const run = await crowdbar.start("video-export", { segment: "mobile" });

const stop = run.onProgress(({ ready, progress, remainingMs }) => {
	// draw your bar: progress goes from 0 to 1, remainingMs is null until ready
});

run.phase("decode"); // starts decode
run.phase("encode"); // ends decode, starts encode
run.phase("upload");
run.finish(); // ends upload, sends the timings and stops the updates
// if the job fails instead: call stop() and never finish(), and nothing is sent
```

## Options

```ts
new Crowdbar({
	key: "cb_pub_...", // the project's public key
	baseUrl: "https://api.crowdbar.dev/v1", // the default; point it at your own server if needed
	timeoutMs: 3000, // the default: how long start() waits for an estimate
});
```

Create one client per app and reuse it, so estimates stay cached (60 seconds).

## Behaviour to rely on

- **It never throws into your app.** Without an estimate (too few runs yet, a slow network, a wrong key or bar name), `ready` is false, `remainingMs` is null, and the run still reports its timings.
- `start()` waits at most 3 seconds for the estimate (`timeoutMs` option).
- **A failed job must report nothing**, so it does not skew the estimate: never call `finish()` for it, and call the function returned by `onProgress` to stop the updates.
- `phase(name)` ends the current phase and starts the next; `finish()` ends the last one and sends the report. Names are the phase slugs defined on the bar; unknown ones are ignored and logged once per bar.
- `progress` goes from 0 to 1, never backwards, and reaches 1 only on `finish()`. `onProgress` calls you on every phase change and every 100 ms until then; `run.progress()` gives the same value on demand.
- An active `onProgress` timer keeps a Node or Bun script running until `finish()` or the returned `stop()`.
- A script may exit right after `finish()`: the report is sent with `keepalive` (it survives a page change in browsers), and the pending request keeps Node or Bun running until it is sent.

## Segments

When some runs are slower for a reason your app knows (device class, file size bucket, region), pass it: `crowdbar.start("video-export", { segment: "mobile" })`. Each segment gets its own estimate, falling back to the bar's overall one until it has enough runs. Never put personal data in a segment.

## Keys

- **Public key** (`cb_pub_…`): ships inside your app; reports runs and reads estimates. Not a secret.
- **Secret key** (`cb_sec_…`): for your servers only. With _Restrict estimates_ on in the project, only the secret key can read estimates.

## Links

- Docs: https://crowdbar.dev/docs
- Docs as plain text, for coding agents: https://crowdbar.dev/llms.txt
- Live demo: https://crowdbar.dev/demo
- Source: https://github.com/crowdbar/crowdbar
