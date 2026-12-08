import { describe, expect, it } from "vitest";
import { formatMs, phaseRows, runsNeeded } from "../src/lib/bar-stats";

const phases = [
	{ slug: "decode", name: "Decode" },
	{ slug: "encode", name: "Encode" },
];

describe("bar stats", () => {
	it("follows the defined phase order, fills missing phases and drops removed ones", () => {
		const rows = phaseRows(phases, [
			{ phase: "old", p50: 1, p90: 2, samples: 9 },
			{ phase: "encode", p50: 800, p90: 1500, samples: 3 },
		]);
		expect(rows).toEqual([
			{ name: "Decode", samples: 0 },
			{ name: "Encode", samples: 3, p50: 800, p90: 1500 },
		]);
	});

	it("counts runs still needed from the phase furthest from the minimum", () => {
		const rows = phaseRows(phases, [
			{ phase: "decode", p50: 1, p90: 2, samples: 4 },
			{ phase: "encode", p50: 1, p90: 2, samples: 2 },
		]);
		expect(runsNeeded(rows, 5)).toBe(3);
		expect(runsNeeded(rows, 2)).toBe(0);
	});

	it("formats durations", () => {
		expect([formatMs(undefined), formatMs(850), formatMs(12345)]).toEqual([
			"–",
			"850 ms",
			"12.3 s",
		]);
	});
});
