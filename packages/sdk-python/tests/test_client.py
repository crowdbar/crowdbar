import logging
import threading
import time

from conftest import FakeApi, make, settle

ESTIMATE = [
    {"phase": "decode", "p50": 1000, "p90": 1500, "samples": 10},
    {"phase": "encode", "p50": 3000, "p90": 5000, "samples": 10},
]


def test_sends_one_report_with_the_key_from_a_background_thread(clock):
    threads = []
    api = FakeApi(estimate=ESTIMATE)

    def transport(method, url, headers, body, timeout):
        threads.append((method, threading.current_thread()))
        return api(method, url, headers, body, timeout)

    crowdbar = make(transport, clock, base_url="https://api.test/v1/")
    with crowdbar.run("export") as run, run.phase("decode"):
        clock.ms += 10
    settle(crowdbar)
    assert len(api.posts()) == 1
    method, url, headers, _ = api.requests[-1]
    assert (method, url) == ("POST", "https://api.test/v1/runs")
    assert headers["Authorization"] == "Bearer cb_pub_test"
    # Cloudflare rejects urllib's default User-Agent (error 1010), so the SDK names itself.
    assert all(
        h["User-Agent"].startswith("crowdbar-python/") for _, _, h, _ in api.requests
    )
    post_thread = next(t for m, t in threads if m == "POST")
    assert post_thread is not threading.main_thread()


def test_progress_and_remaining_time_follow_the_estimate(clock):
    crowdbar = make(FakeApi(estimate=ESTIMATE), clock)
    with crowdbar.run("export") as run:
        assert run.ready and run.progress == 0 and run.remaining_ms == 4000
        with run.phase("decode"):
            clock.ms += 500
            assert run.progress == 0.125 and run.remaining_ms == 3500
        assert run.progress < 1
    assert run.progress == 1 and run.remaining_ms == 0


def test_progress_never_goes_backwards(clock):
    crowdbar = make(FakeApi(estimate=ESTIMATE), clock)
    with crowdbar.run("export") as run:
        with run.phase("decode"):
            clock.ms += 950
        seen = run.progress
        with run.phase("encode"):
            assert run.progress >= seen


def test_without_an_estimate_it_still_runs_and_reports(clock):
    api = FakeApi(estimate=None)
    crowdbar = make(api, clock)
    with crowdbar.run("export") as run:
        assert not run.ready and run.progress == 0 and run.remaining_ms is None
        with run.phase("decode"):
            clock.ms += 5
    settle(crowdbar)
    assert run.progress == 1
    assert api.posts() == [{"bar": "export", "phases": [{"phase": "decode", "ms": 5}]}]


def test_an_unreachable_api_raises_nothing(clock):
    crowdbar = make(FakeApi(fail=ConnectionRefusedError()), clock)
    with crowdbar.run("export") as run, run.phase("decode"):
        clock.ms += 5
    settle(crowdbar)
    assert not run.ready


def test_a_slow_api_delays_exit_by_a_bounded_time(clock):
    crowdbar = make(FakeApi(delay=30), clock, timeout=0.2)
    with crowdbar.run("export") as run, run.phase("decode"):
        clock.ms += 5
    started = time.monotonic()
    crowdbar._drain(crowdbar.exit_wait)
    assert time.monotonic() - started < 1.5


def test_a_failed_job_reports_nothing_and_the_error_propagates(clock):
    api = FakeApi(estimate=ESTIMATE)
    crowdbar = make(api, clock)
    try:
        with crowdbar.run("export") as run, run.phase("decode"):
            raise ValueError("job failed")
    except ValueError:
        pass
    else:
        raise AssertionError("the job's own error must reach the caller")
    settle(crowdbar)
    assert api.posts() == []


def test_reuses_the_estimate_until_max_age_passes(clock):
    api = FakeApi(estimate=ESTIMATE, max_age=60)
    crowdbar = make(api, clock)
    crowdbar.run("export").finish()
    clock.ms += 59_999
    crowdbar.run("export").finish()
    gets = lambda: [r for r in api.requests if r[0] == "GET"]
    assert len(gets()) == 1
    clock.ms += 1
    crowdbar.run("export").finish()
    assert len(gets()) == 2


def test_asks_for_the_segment_estimate(clock):
    api = FakeApi(estimate=ESTIMATE)
    make(api, clock).run("export", segment="gpu").finish()
    assert (
        api.requests[0][1]
        == "https://api.crowdbar.dev/v1/bars/export/estimate?segment=gpu"
    )


def test_warns_once_per_bar_about_ignored_phases(clock, caplog):
    api = FakeApi(estimate=ESTIMATE, ignored=["decod"])
    crowdbar = make(api, clock)
    with caplog.at_level(logging.WARNING, logger="crowdbar"):
        for _ in range(2):
            with crowdbar.run("export") as run, run.phase("decod"):
                clock.ms += 1
            settle(crowdbar)
    warnings = [r for r in caplog.records if r.name == "crowdbar"]
    assert len(warnings) == 1
    assert '"decod"' in warnings[0].getMessage()


def test_a_failed_run_keeps_its_progress_instead_of_showing_a_full_bar(clock):
    crowdbar = make(FakeApi(estimate=ESTIMATE), clock)
    try:
        with crowdbar.run("export") as run:
            run.phase("decode")
            clock.ms += 500
            before = (run.progress, run.remaining_ms)
            raise ValueError("job failed")
    except ValueError:
        pass
    clock.ms += 10_000
    assert (run.progress, run.remaining_ms) == before
    assert run.progress < 1
