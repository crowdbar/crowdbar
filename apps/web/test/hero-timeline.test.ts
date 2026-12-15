import { describe, expect, it } from "vitest";
import { jobState, planHeroJob } from "../src/lib/hero/timeline";
import { PHASES } from "../src/lib/simulated-job";

describe("planHeroJob", () => {
	it("draws a demo job in seconds, different from one loop to the next", () => {
		const a = planHeroJob(() => 0);
		expect(a.durations).toEqual(PHASES.map((p) => p.min / 1000));
		const b = planHeroJob(() => 0.5);
		expect(b.durations).not.toEqual(a.durations);
	});
});

describe("jobState", () => {
	const job = { durations: [1, 4, 2] };

	it("moves the naive bar only between phases", () => {
		expect(jobState(job, 0.5)).toEqual({
			phase: 0,
			finished: false,
			naive: { progress: 0, eta: null },
		});
		const mid = jobState(job, 3);
		expect(mid.phase).toBe(1);
		expect(mid.naive.progress).toBeCloseTo(1 / 3);
		expect(mid.naive.eta).toBeCloseTo(6);
	});

	it("is finished once every phase has run", () => {
		expect(jobState(job, 7)).toEqual({
			phase: 3,
			finished: true,
			naive: { progress: 1, eta: 0 },
		});
	});
});
