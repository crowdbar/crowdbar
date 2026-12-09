import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Crowdbar } from "../src";
import { computeProgress } from "../src/progress";

// Shared with packages/sdk-python/tests/test_contract.py: both SDKs must pass the same cases.
const contract = JSON.parse(
	readFileSync(
		new URL("../../../fixtures/sdk-contract.json", import.meta.url),
		"utf8",
	),
);

describe("SDK contract", () => {
	it.each(contract.progress)(
		"progress: $name",
		({ done, current, expected }) => {
			const p = computeProgress(
				contract.estimate,
				new Set(done),
				current ?? undefined,
			);
			expect(p.progress).toBeCloseTo(expected.progress, 9);
			expect(p.remainingMs).toBe(expected.remainingMs);
		},
	);

	it.each(contract.runs)(
		"run report: $name",
		async ({ segment, steps, report }) => {
			let now = 0;
			const fetch = vi.fn(
				async (_url: RequestInfo | URL, init?: RequestInit) =>
					init?.method === "POST"
						? Response.json({ ignored: [] }, { status: 202 })
						: Response.json({ ready: true, phases: contract.estimate }),
			);
			const crowdbar = new Crowdbar({
				key: "cb_pub_test",
				fetch,
				now: () => now,
			});
			const run = await crowdbar.start(
				"export",
				segment === null ? {} : { segment },
			);
			for (const [phase, ms] of steps) {
				run.phase(phase);
				now += ms;
			}
			run.finish();
			const posts = fetch.mock.calls.filter(
				([, init]) => init?.method === "POST",
			);
			expect(posts.map(([, init]) => JSON.parse(String(init?.body)))).toEqual(
				report === null ? [] : [report],
			);
		},
	);
});
