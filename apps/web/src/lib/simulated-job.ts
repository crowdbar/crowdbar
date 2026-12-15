// A fake three-phase job used by the demo to compare Crowdbar bars with a naive one.

import { Crowdbar, type EstimatePhase } from "crowdbar";

export type Mode = "normal" | "high-variance" | "independent";

export const PHASES = [
	{ phase: "decode", min: 500, max: 1500 },
	{ phase: "encode", min: 2000, max: 6000 },
	{ phase: "upload", min: 1000, max: 2000 },
];

// In high-variance mode, half the runs are on a hidden "slow device" that triples every phase.
// In independent mode, each phase is tripled on its own with probability one half.
export const SLOW_FACTOR = 3;

export function planRun(mode: Mode, rand: () => number = Math.random) {
	const slowDevice = mode === "high-variance" && rand() < 0.5;
	const durations = PHASES.map(({ phase, min, max }) => {
		const slow = slowDevice || (mode === "independent" && rand() < 0.5);
		const factor = slow ? SLOW_FACTOR : 1;
		return {
			phase,
			slow,
			ms: Math.round((min + rand() * (max - min)) * factor),
		};
	});
	// The app knows its device, so the hidden factor can be a segment; per-phase factors cannot.
	const segment =
		mode === "high-variance" ? (slowDevice ? "slow" : "fast") : undefined;
	return { segment, durations };
}

// What a typical progress bar does: equal weight per phase, ETA by linear extrapolation.
export function naiveRemaining(
	elapsedMs: number,
	phasesDone: number,
	phaseCount: number,
): number | null {
	if (phasesDone === 0) return null;
	const progress = phasesDone / phaseCount;
	return Math.round((elapsedMs * (1 - progress)) / progress);
}

export type Tick = { elapsedMs: number; etas: Record<string, number | null> };

// Mean absolute ETA error of each bar as a share of the run's real duration, over ticks where every bar shows an ETA.
export function compareRun(
	ticks: Tick[],
	totalMs: number,
): Record<string, number> | null {
	const all = ticks.filter((t) =>
		Object.values(t.etas).every((e) => e !== null),
	);
	if (all.length === 0) return null;
	return Object.fromEntries(
		Object.keys(all[0].etas).map((bar) => [
			bar,
			all.reduce(
				(sum, t) =>
					sum +
					Math.abs((t.etas[bar] as number) - (totalMs - t.elapsedMs)) / totalMs,
				0,
			) / all.length,
		]),
	);
}

// The demo's comparison without waiting: plans `runs` jobs and replays each one tick by tick
// through the SDK's own Run on a fake clock, against `estimate`. Never calls finish(), so nothing
// is reported. Feeds the landing page's live figure.
export async function scoreOffline(
	mode: Mode,
	estimate: EstimatePhase[],
	runs: number,
	rand: () => number = Math.random,
) {
	let now = 0;
	const crowdbar = new Crowdbar({
		key: "offline",
		now: () => now,
		fetch: async () => Response.json({ ready: true, phases: estimate }),
	});
	const sums = { naive: 0, crowdbar: 0 };
	let scored = 0;
	for (let r = 0; r < runs; r++) {
		const { durations } = planRun(mode, rand);
		const totalMs = durations.reduce((a, d) => a + d.ms, 0);
		const startAt = now;
		const run = await crowdbar.start("offline");
		const ticks: Tick[] = [];
		let i = -1;
		let phaseEnd = 0;
		for (let t = 0; t < totalMs; t += 100) {
			now = startAt + t;
			while (i < 0 || t >= phaseEnd) {
				i++;
				run.phase(durations[i].phase);
				phaseEnd += durations[i].ms;
			}
			ticks.push({
				elapsedMs: t,
				etas: {
					naive: naiveRemaining(t, i, durations.length),
					crowdbar: run.progress().remainingMs,
				},
			});
		}
		now = startAt + totalMs;
		const errors = compareRun(ticks, totalMs);
		if (!errors) continue;
		sums.naive += errors.naive;
		sums.crowdbar += errors.crowdbar;
		scored++;
	}
	return { naive: sums.naive / scored, crowdbar: sums.crowdbar / scored };
}
