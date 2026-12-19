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

## Redraw while a phase runs

Nothing redraws while a phase blocks: read the run from your own thread or UI loop, for example:

```python
import threading


def redraw(run, done):
    while not done.wait(0.1):  # every 100 ms until the job ends
        left = "?" if run.remaining_ms is None else f"{run.remaining_ms / 1000:.1f} s"
        print(f"\r{run.progress:4.0%}  {left} left", end="", flush=True)


with crowdbar.run("video-export") as run:
    done = threading.Event()
    threading.Thread(target=redraw, args=(run, done), daemon=True).start()
    try:
        with run.phase("decode"):
            decode()
        with run.phase("encode"):
            encode()
    finally:
        done.set()
```

## Options

```python
Crowdbar(
    key="cb_pub_...",  # the project's public key
    base_url="https://api.crowdbar.dev/v1",  # the default; point it at your own server if needed
    timeout=3.0,  # the default, in seconds: how long run() waits for an estimate
)
```

Create one client per process and reuse it, so estimates stay cached (60 seconds).

## Behaviour to rely on

- **It never raises into your code.** Without an estimate (too few runs yet, a slow network, a wrong key or bar name), `run.ready` is false, `run.remaining_ms` is None, and the run still reports its timings.
- `crowdbar.run()` waits at most 3 seconds for the estimate (`timeout`, in seconds).
- **A failed job reports nothing**, so it does not skew the estimate: an exception inside `with crowdbar.run(...)` sends nothing. Without the `with` block, call `run.finish()` only when the job succeeded.
- `run.phase(name)` ends the current phase and starts the next (as a context manager, it also ends on exit). Names are the phase slugs defined on the bar; unknown ones are ignored and logged once per bar (logger `crowdbar`).
- `run.progress` goes from 0 to 1, never backwards, and reaches 1 only when the run finishes; after a failure it stays where the job stopped. Read it, and `run.remaining_ms`, whenever you redraw.
- `with run.phase(...)` ends the phase when its block exits, so time between blocks is not counted; `run.phase(name)` without `with` runs until the next phase.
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
