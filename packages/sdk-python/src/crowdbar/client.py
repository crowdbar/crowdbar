from __future__ import annotations

import atexit
import json
import logging
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from importlib.metadata import PackageNotFoundError, version

from crowdbar.progress import compute_progress, js_round

log = logging.getLogger("crowdbar")

try:
    _VERSION = version("crowdbar")
except PackageNotFoundError:
    _VERSION = "0"
# Cloudflare rejects urllib's default User-Agent (error 1010), so every request names the SDK.
USER_AGENT = f"crowdbar-python/{_VERSION}"

# Used when the API sends no max-age.
DEFAULT_TTL_MS = 60_000

# (method, url, headers, body, timeout) -> (status, headers, body); raises on network errors.
Transport = Callable[[str, str, dict, "bytes | None", float], "tuple[int, dict, bytes]"]


def urllib_transport(method, url, headers, body, timeout):
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as res:
            return res.status, dict(res.headers), res.read()
    except urllib.error.HTTPError as res:
        return res.code, dict(res.headers), res.read()


class Crowdbar:
    """The Crowdbar client: reads estimates and reports runs. Never raises into your code.

    Create one per process and reuse it, so estimates are cached (60 seconds).

    Args:
        key: The project's public key (``cb_pub_…``) from https://crowdbar.dev/projects. Not a
            secret. A wrong key never raises: runs just get no estimate.
        base_url: The API base URL.
        timeout: Seconds :meth:`run` waits for an estimate, and each report may take.
        transport: Replaces the HTTP layer, for tests.
        clock: A millisecond clock, for tests.

    Example::

        crowdbar = Crowdbar(key="cb_pub_...")
        with crowdbar.run("video-export") as run:
            with run.phase("decode"):
                decode()
            with run.phase("encode"):
                encode()
    """

    def __init__(
        self,
        key: str,
        base_url: str = "https://api.crowdbar.dev/v1",
        timeout: float = 3.0,
        transport: Transport | None = None,
        clock: Callable[[], float] | None = None,
    ):
        self.key = key
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        # How long the interpreter may wait at exit for reports still being sent.
        self.exit_wait = timeout
        self._transport = transport or urllib_transport
        self._clock = clock or (lambda: time.monotonic() * 1000)
        self._cache: dict[tuple[str, str | None], tuple[list[dict], float]] = {}
        self._warned: set[str] = set()
        self._reports: list[threading.Thread] = []
        atexit.register(self._drain, self.exit_wait)

    def run(self, bar: str, segment: str | None = None) -> Run:
        """Starts a run of a bar, identified by the slug set in the dashboard.

        Waits at most ``timeout`` seconds (3 by default) for the estimate. Never raises: without
        an estimate (too few runs yet, a slow network, a wrong key or bar name) the run still
        works and reports, with ``ready`` False. Use it as a context manager: an exception inside
        the block reports nothing, so a failed job does not skew the estimate.

        Args:
            bar: The bar's slug.
            segment: What makes this run slower or faster, when your code knows it (a device
                class, a file size bucket, a region; 1 to 64 characters, up to 100 per bar). Each
                segment gets its own estimate, falling back to the bar's overall one until it has
                enough runs. Never put personal data here.
        """
        return Run(self, bar, segment, self._estimate(bar, segment))

    def now(self) -> float:
        return self._clock()

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {self.key}", "User-Agent": USER_AGENT}

    def _estimate(self, bar: str, segment: str | None) -> list[dict] | None:
        cached = self._cache.get((bar, segment))
        if cached and cached[1] > self.now():
            return cached[0]
        try:
            url = f"{self.base_url}/bars/{urllib.parse.quote(bar, safe='')}/estimate"
            if segment is not None:
                url += "?" + urllib.parse.urlencode({"segment": segment})
            status, headers, body = self._transport(
                "GET", url, self._headers(), None, self.timeout
            )
            data = json.loads(body) if status == 200 else None
            phases = data and data.get("ready") is True and data.get("phases")
            if not isinstance(phases, list) or not phases:
                return None
            if not all(
                isinstance(p.get("phase"), str)
                and isinstance(p.get("p50"), (int, float))
                for p in phases
            ):
                return None
            max_age = re.search(r"max-age=(\d+)", _header(headers, "Cache-Control"))
            ttl = int(max_age[1]) * 1000 if max_age else DEFAULT_TTL_MS
            self._cache[(bar, segment)] = (phases, self.now() + ttl)
            return phases
        except Exception:  # noqa: BLE001 - never raise into the host code
            return None

    def _report(self, body: dict) -> None:
        # Daemon, so a hung request never keeps the process alive; _drain gives it a bounded chance at exit.
        thread = threading.Thread(target=self._send, args=(body,), daemon=True)
        self._reports = [t for t in self._reports if t.is_alive()] + [thread]
        thread.start()

    def _send(self, body: dict) -> None:
        try:
            _, _, response = self._transport(
                "POST",
                f"{self.base_url}/runs",
                {**self._headers(), "Content-Type": "application/json"},
                json.dumps(body).encode(),
                self.timeout,
            )
            self._warn_ignored(body["bar"], json.loads(response).get("ignored"))
        except Exception:  # noqa: BLE001, S110 - a lost report must not reach the host
            pass

    # The API drops phases the bar does not define; one warning per bar keeps typos visible without spamming.
    def _warn_ignored(self, bar: str, ignored) -> None:
        if not isinstance(ignored, list) or not ignored or bar in self._warned:
            return
        self._warned.add(bar)
        names = ", ".join(json.dumps(p) for p in ignored)
        log.warning(
            'Bar "%s" does not define the phases %s; they were not counted. '
            "Add them in the dashboard or fix the phase names.",
            bar,
            names,
        )

    def _drain(self, seconds: float) -> None:
        deadline = time.monotonic() + seconds
        for thread in list(self._reports):
            thread.join(max(0.0, deadline - time.monotonic()))


def _header(headers: dict, name: str) -> str:
    return next((v for k, v in headers.items() if k.lower() == name.lower()), "")


class Run:
    """One execution of a bar's job, from :meth:`Crowdbar.run`.

    Use it as a context manager, which finishes the run only if the block succeeds, or call
    :meth:`finish` yourself, and only when the job succeeded.
    """

    def __init__(self, client: Crowdbar, bar: str, segment: str | None, estimate):
        self._client = client
        self.bar = bar
        self.segment = segment
        self._estimate = estimate
        self._durations: dict[str, float] = {}
        self._current: tuple[str, float] | None = None
        self._finished = False
        self._frozen: tuple[float, int | None] | None = None
        self._last = 0.0

    def __enter__(self) -> Run:  # noqa: PYI034 - typing.Self needs Python 3.11
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        # A failed job's timings would skew the estimate, so only a run that completes is reported.
        if exc_type is None:
            self.finish()
        else:
            # Frozen where the job stopped: a failed job must not show a full bar.
            self._frozen = self._snapshot()
            self._finished = True

    def phase(self, name: str) -> _Phase:
        """Ends the current phase (if any) and starts this one; as a context manager, ends it on exit.

        ``name`` is a phase slug defined on the bar; unknown ones are ignored by the API and
        logged once per bar (logger ``crowdbar``). Does nothing after the run finished.
        """
        if not self._finished and (self._current is None or self._current[0] != name):
            self._end_current()
            self._current = (name, self._client.now())
        return _Phase(self, name)

    def finish(self) -> None:
        """Ends the current phase and sends the timings in a background thread.

        Failures are dropped; at exit, the interpreter waits up to ``timeout`` seconds for reports
        still in flight. Call it only when the job succeeded. Later calls do nothing.
        """
        if self._finished:
            return
        self._end_current()
        self._finished = True
        if self._durations:
            body: dict = {"bar": self.bar}
            if self.segment is not None:
                body["segment"] = self.segment
            body["phases"] = [
                {"phase": p, "ms": js_round(ms)} for p, ms in self._durations.items()
            ]
            self._client._report(body)

    @property
    def ready(self) -> bool:
        """Whether an estimate was available. Without one, progress is 0 until the run finishes."""
        return self._estimate is not None

    @property
    def progress(self) -> float:
        """From 0 to 1. Never goes backwards and reaches 1 only once the run is finished.

        After a failure inside ``with crowdbar.run(...)``, it stays where the job stopped.

        Moves ahead when a phase ends sooner than expected; a phase that overruns holds just short
        of its end. Read it whenever you redraw your bar.
        """
        return self._snapshot()[0]

    @property
    def remaining_ms(self) -> int | None:
        """Estimated milliseconds left, or None without an estimate."""
        return self._snapshot()[1]

    def _snapshot(self) -> tuple[float, int | None]:
        if self._frozen is not None:
            return self._frozen
        if self._estimate is None:
            return (1.0 if self._finished else 0.0), None
        if self._finished:
            return 1.0, 0
        current = self._current and (
            self._current[0],
            self._client.now() - self._current[1],
        )
        progress, remaining = compute_progress(
            self._estimate, set(self._durations), current
        )
        self._last = max(self._last, progress)
        return self._last, remaining

    def _end_current(self) -> None:
        if self._current is not None:
            name, started = self._current
            self._durations[name] = self._durations.get(name, 0.0) + (
                self._client.now() - started
            )
            self._current = None


class _Phase:
    def __init__(self, run: Run, name: str):
        self._run = run
        self._name = name

    def __enter__(self) -> _Phase:  # noqa: PYI034 - typing.Self needs Python 3.11
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        if self._run._current and self._run._current[0] == self._name:
            self._run._end_current()
