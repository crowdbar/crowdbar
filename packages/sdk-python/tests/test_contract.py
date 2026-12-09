import json
from pathlib import Path

import pytest
from conftest import FakeApi, make, settle

from crowdbar.progress import compute_progress

# Shared with packages/sdk/test/contract.test.ts: both SDKs must pass the same cases.
CONTRACT = json.loads(
    (Path(__file__).parents[3] / "fixtures" / "sdk-contract.json").read_text()
)


@pytest.mark.parametrize("case", CONTRACT["progress"], ids=lambda c: c["name"])
def test_progress(case):
    current = case["current"] and (case["current"]["phase"], case["current"]["ms"])
    progress, remaining_ms = compute_progress(
        CONTRACT["estimate"], set(case["done"]), current
    )
    assert progress == pytest.approx(case["expected"]["progress"])
    assert remaining_ms == case["expected"]["remainingMs"]


@pytest.mark.parametrize("case", CONTRACT["runs"], ids=lambda c: c["name"])
def test_run_report(case, clock):
    api = FakeApi(estimate=CONTRACT["estimate"])
    crowdbar = make(api, clock)
    with crowdbar.run("export", segment=case["segment"]) as run:
        for phase, ms in case["steps"]:
            with run.phase(phase):
                clock.ms += ms
    settle(crowdbar)
    assert api.posts() == ([] if case["report"] is None else [case["report"]])
