import { type Mode, naiveRemaining, planRun } from "#lib/simulated-job.js";

const MODES: Mode[] = ["normal", "high-variance", "independent"];

export type HeroJob = { durations: number[] };
type Bar = { progress: number; eta: number | null };
// What the hero shows each frame; eta in job seconds.
export type HeroFrame = { crowdbar: Bar; naive: Bar };

// A fresh demo job for each loop of the hero, from a random demo mode, in seconds.
export function planHeroJob(rand: () => number = Math.random): HeroJob {
	const mode = MODES[Math.floor(rand() * MODES.length)];
	return {
		durations: planRun(mode, rand).durations.map((d) => d.ms / 1000),
	};
}

// Where the job is `at` seconds in, and what the naive bar shows: an equal share per phase,
// extrapolated, so it stalls and jumps. The Crowdbar bar comes from the SDK's own Run.
export function jobState(job: HeroJob, at: number) {
	const n = job.durations.length;
	let phase = 0;
	let start = 0;
	while (phase < n && at >= start + job.durations[phase])
		start += job.durations[phase++];
	if (phase === n)
		return { phase, finished: true, naive: { progress: 1, eta: 0 } };
	const eta = naiveRemaining(at * 1000, phase, n);
	return {
		phase,
		finished: false,
		naive: { progress: phase / n, eta: eta === null ? null : eta / 1000 },
	};
}
