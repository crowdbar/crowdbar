/** One phase of an estimate, as the API returns it. Durations in milliseconds. */
export type EstimatePhase = {
	/** The phase slug. */
	phase: string;
	/** Median duration. */
	p50: number;
	/** 90th percentile duration. */
	p90: number;
	/** How many runs the estimate comes from. */
	samples: number;
};
/** A run's progress, from `Run.progress()` or `Run.onProgress()`. */
export type Progress = {
	/** Whether an estimate was available. Without one, progress is 0 until the run finishes. */
	ready: boolean;
	/**
	 * From 0 to 1. Never goes backwards, stays below 1 until the run finishes, and moves ahead
	 * when a phase ends sooner than expected; a phase that overruns holds just short of its end.
	 */
	progress: number;
	/** Estimated milliseconds left, or null without an estimate. */
	remainingMs: number | null;
};

// A phase that overruns its estimate holds at this share of it rather than completing.
const PHASE_CAP = 0.95;
// Only finish() reaches 1.
const RUN_CAP = 0.99;

export function computeProgress(
	estimate: EstimatePhase[],
	done: Set<string>,
	current: { phase: string; ms: number } | undefined,
): Progress {
	let total = 0;
	let elapsed = 0;
	let remainingMs = 0;
	for (const { phase, p50 } of estimate) {
		total += p50;
		if (done.has(phase)) elapsed += p50;
		else if (phase === current?.phase) {
			elapsed += Math.min(current.ms, PHASE_CAP * p50);
			remainingMs += Math.max(0, p50 - current.ms);
		} else remainingMs += p50;
	}
	const progress = total > 0 ? Math.min(RUN_CAP, elapsed / total) : 0;
	return { ready: true, progress, remainingMs: Math.round(remainingMs) };
}
