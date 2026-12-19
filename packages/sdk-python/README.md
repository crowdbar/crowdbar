# crowdbar

Python client for [Crowdbar](https://crowdbar.dev): report how long each phase of a job took, and get accurate progress and remaining time for the next run, learned from every run. Headless (you draw the bar), standard library only, Python 3.10 or later. MIT licensed.

## Install

```sh
pip install crowdbar
```

Or `uv add crowdbar`, `poetry add crowdbar`.

## Use

Create a project and a bar with its phases at https://crowdbar.dev/projects; the bar's page gives you the public key.

```python
from crowdbar import Crowdbar

crowdbar = Crowdbar(key="cb_pub_...")

with crowdbar.run("video-export", segment="mobile") as run:
    with run.phase("decode"):
        decode()  # run.progress and run.remaining_ms are live: read them when you redraw
    with run.phase("encode"):
        encode()
    with run.phase("upload"):
        upload()
# leaving the block sends the timings; an exception inside it sends nothing
```

## Behaviour to rely on

- **It never raises into your code.** Without an estimate (too few runs yet, a slow network, a wrong key or bar name), `run.ready` is false, `run.remaining_ms` is None, and the run still reports its timings.
- `crowdbar.run()` waits at most 3 seconds for the estimate (`timeout`, in seconds).
- **A failed job reports nothing**, so it does not skew the estimate: an exception inside `with crowdbar.run(...)` sends nothing. Without the `with` block, call `run.finish()` only when the job succeeded.
- `run.phase(name)` ends the current phase and starts the next (as a context manager, it also ends on exit). Names are the phase slugs defined on the bar; unknown ones are ignored and logged once per bar (logger `crowdbar`).
- `run.progress` goes from 0 to 1, never backwards, and reaches 1 only when the run finishes. Read it, and `run.remaining_ms`, whenever you redraw.
- Reports are sent in a background thread; at exit, the interpreter waits up to `timeout` seconds for those still in flight.

## Segments

When some runs are slower for a reason your app knows (device class, file size bucket, region), pass it: `crowdbar.run("video-export", segment="mobile")`. Each segment gets its own estimate, falling back to the bar's overall one until it has enough runs. Never put personal data in a segment.

## Keys

- **Public key** (`cb_pub_…`): ships inside your app; reports runs and reads estimates. Not a secret.
- **Secret key** (`cb_sec_…`): for your servers only. With _Restrict estimates_ on in the project, only the secret key can read estimates.

## Links

- Docs: https://crowdbar.dev/docs
- Docs as plain text, for coding agents: https://crowdbar.dev/llms.txt
- Live demo: https://crowdbar.dev/demo
- Source: https://github.com/crowdbar/crowdbar
