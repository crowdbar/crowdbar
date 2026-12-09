# crowdbar

Python client for [Crowdbar](https://crowdbar.dev): report how long each phase of a job took, and get accurate progress and remaining time for the next run. Standard library only, Python 3.10 or later. MIT licensed.

```python
from crowdbar import Crowdbar

crowdbar = Crowdbar(key="cb_pub_...")

with crowdbar.run("video-export", segment="mobile") as run:
    with run.phase("decode"):
        decode()
    with run.phase("encode"):
        encode()
    print(run.progress, run.remaining_ms)
```

It never raises into your code: if the API is unreachable, `run.ready` is false and the job runs as usual.
