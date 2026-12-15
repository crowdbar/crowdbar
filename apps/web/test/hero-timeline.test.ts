import { describe, expect, it } from "vitest";
import { HERO_PHASES, heroState } from "../src/lib/hero/timeline";

const total = HERO_PHASES.reduce((a, b) => a + b, 0);

describe("heroState", () => {
	it("moves the Crowdbar bar smoothly and the naive bar only between phases", () => {
		const early = heroState(HERO_PHASES[0] / 2);
		expect(early.crowdbar.progress).toBeCloseTo(HERO_PHASES[0] / 2 / total);
		expect(early.naive.progress).toBe(0);
		expect(early.naive.eta).toBeNull();
		const mid = heroState(HERO_PHASES[0] + HERO_PHASES[1] / 2);
		expect(mid.naive.progress).toBeCloseTo(1 / 3);
		expect(mid.crowdbar.eta).toBeCloseTo(
			total - (HERO_PHASES[0] + HERO_PHASES[1] / 2),
		);
	});

	it("holds full, then starts over", () => {
		expect(heroState(total + 0.5).crowdbar.progress).toBe(1);
		expect(heroState(total + 0.5).naive.progress).toBe(1);
		expect(heroState(total + 0.5).crowdbar.eta).toBe(0);
		const loop = total + 1.5;
		expect(heroState(loop + 0.1).crowdbar.progress).toBeCloseTo(0.1 / total);
	});
});
