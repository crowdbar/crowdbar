# crowdbar

TypeScript client for [Crowdbar](https://crowdbar.dev): report how long each phase of a job took, and get accurate progress and remaining time for the next run. Headless (you draw the bar), no dependencies, works in browsers and on servers. MIT licensed.

```ts
import { Crowdbar } from "crowdbar";

const crowdbar = new Crowdbar({ key: "cb_pub_..." });
const run = await crowdbar.start("video-export", { segment: "mobile" });

run.onProgress(({ ready, progress, remainingMs }) => {
	// draw your bar
});

run.phase("decode");
run.phase("encode");
run.finish();
```

It never throws into your app: without an estimate yet, `ready` is false and the job runs as usual. Quickstart and API reference: https://crowdbar.dev/docs
