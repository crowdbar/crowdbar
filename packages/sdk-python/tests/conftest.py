import json

import pytest

from crowdbar import Crowdbar


class FakeApi:
    """Stands in for the HTTP API: records requests and answers like the real one."""

    def __init__(self, estimate=None, max_age=None, ignored=(), fail=None, delay=0.0):
        self.estimate = estimate
        self.max_age = max_age
        self.ignored = list(ignored)
        self.fail = fail
        self.delay = delay
        self.requests = []

    def __call__(self, method, url, headers, body, timeout):
        import time

        self.requests.append((method, url, headers, body and json.loads(body)))
        if self.delay:
            time.sleep(min(self.delay, timeout))
            raise TimeoutError("slow API")
        if self.fail:
            raise self.fail
        if method == "POST":
            return 202, {}, json.dumps({"ignored": self.ignored}).encode()
        if self.estimate is None:
            return 200, {}, json.dumps({"ready": False, "phases": []}).encode()
        headers = {"Cache-Control": f"max-age={self.max_age}"} if self.max_age else {}
        return (
            200,
            headers,
            json.dumps({"ready": True, "phases": self.estimate}).encode(),
        )

    def posts(self):
        return [body for method, _, _, body in self.requests if method == "POST"]


class Clock:
    def __init__(self):
        self.ms = 0.0

    def __call__(self):
        return self.ms


@pytest.fixture
def clock():
    return Clock()


def make(api, clock, **options):
    return Crowdbar(key="cb_pub_test", transport=api, clock=clock, **options)


def settle(crowdbar):
    """Waits for background reports, as the interpreter does at exit."""
    crowdbar._drain(5.0)
