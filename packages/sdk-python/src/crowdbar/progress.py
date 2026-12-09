"""Progress maths, kept identical to packages/sdk/src/progress.ts (checked by the shared contract)."""

from __future__ import annotations

import math

# A phase that overruns its estimate holds at this share of it rather than completing.
PHASE_CAP = 0.95
# Only finishing a run reaches 1.
RUN_CAP = 0.99


def js_round(x: float) -> int:
    """Half up, like JavaScript's Math.round, not Python's round-half-to-even."""
    return math.floor(x + 0.5)


def compute_progress(
    estimate: list[dict],
    done: set[str],
    current: tuple[str, float] | None,
) -> tuple[float, int]:
    """Returns (progress from 0 to RUN_CAP, remaining milliseconds)."""
    total = elapsed = remaining = 0.0
    for p in estimate:
        phase, p50 = p["phase"], p["p50"]
        total += p50
        if phase in done:
            elapsed += p50
        elif current is not None and phase == current[0]:
            elapsed += min(current[1], PHASE_CAP * p50)
            remaining += max(0.0, p50 - current[1])
        else:
            remaining += p50
    progress = min(RUN_CAP, elapsed / total) if total > 0 else 0.0
    return progress, js_round(remaining)
