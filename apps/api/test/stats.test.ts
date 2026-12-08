import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { seedProject } from "./seed";

const seeded = await seedProject({ stats: ["a", "b"] }, { minRuns: 2 });
const barId = seeded.barIds.stats;

describe("Stats entrypoint", () => {
	it("returns per-phase and per-segment stats before the minimum is reached", async () => {
		await seeded.postRun({
			bar: "stats",
			segment: "slow",
			phases: [{ phase: "a", ms: 1000 }],
		});
		await seeded.postRun({
			bar: "stats",
			phases: [
				{ phase: "a", ms: 1000 },
				{ phase: "b", ms: 50 },
			],
		});

		const stats = await exports.Stats.bar(barId, 2);
		expect(stats.phases.map((p) => [p.phase, p.samples])).toEqual([
			["a", 2],
			["b", 1],
		]);
		expect(stats.segments).toMatchObject([{ segment: "slow", served: false }]);
		expect(stats.segments[0].phases[0].samples).toBe(1);
	});

	it("matches the public estimate once ready, and marks a ready segment as served", async () => {
		await seeded.postRun({
			bar: "stats",
			segment: "slow",
			phases: [
				{ phase: "a", ms: 1200 },
				{ phase: "b", ms: 60 },
			],
		});
		await seeded.postRun({
			bar: "stats",
			segment: "slow",
			phases: [{ phase: "b", ms: 70 }],
		});

		const stats = await exports.Stats.bar(barId, 2);
		const estimate = (await (await seeded.getEstimate("stats")).json()) as {
			phases: unknown;
		};
		expect(stats.phases).toEqual(estimate.phases);
		expect(stats.segments[0].served).toBe(true);
	});

	it("returns empty stats for a bar with no runs", async () => {
		expect(await exports.Stats.bar(crypto.randomUUID(), 1)).toEqual({
			phases: [],
			segments: [],
		});
	});
});
