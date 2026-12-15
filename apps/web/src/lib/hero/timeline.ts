import { naiveRemaining } from "#lib/simulated-job.js";

// The hero's looping job, in seconds: a short phase, a long one, a medium one.
export const HERO_PHASES = [1.2, 4.6, 2.2];
const TOTAL = HERO_PHASES.reduce((a, b) => a + b, 0);
// Seconds both bars stay full before the job starts over.
const HOLD = 1.5;

type Bar = { progress: number; eta: number | null };

// Where both bars are `t` seconds into the loop. Crowdbar knows each phase's real length, so it
// moves smoothly; the naive bar gives each phase a third and extrapolates, so it stalls and jumps.
export function heroState(t: number): {
	crowdbar: Bar;
	naive: Bar;
	phase: number;
} {
	const at = t % (TOTAL + HOLD);
	if (at >= TOTAL)
		return {
			crowdbar: { progress: 1, eta: 0 },
			naive: { progress: 1, eta: 0 },
			phase: HERO_PHASES.length,
		};
	let done = 0;
	let start = 0;
	while (at >= start + HERO_PHASES[done]) start += HERO_PHASES[done++];
	const naiveEta = naiveRemaining(at * 1000, done, HERO_PHASES.length);
	return {
		crowdbar: { progress: at / TOTAL, eta: TOTAL - at },
		naive: {
			progress: done / HERO_PHASES.length,
			eta: naiveEta === null ? null : naiveEta / 1000,
		},
		phase: done,
	};
}
