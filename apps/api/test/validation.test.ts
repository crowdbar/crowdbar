import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { base, seedProject } from "./seed";

const run = (bar: string, phases: [string, number][]) => ({
	bar,
	phases: phases.map(([phase, ms]) => ({ phase, ms })),
});

describe("project keys", () => {
	it.each([
		["no key", undefined],
		["an unknown key", "Bearer cb_pub_nope"],
		["a malformed header", "cb_pub_nope"],
	])("rejects %s with 401 on both endpoints", async (_, authorization) => {
		const headers: Record<string, string> = authorization
			? { Authorization: authorization }
			: {};
		const post = await exports.default.fetch(`${base}/runs`, {
			method: "POST",
			headers,
			body: JSON.stringify(run("export", [["decode", 1]])),
		});
		expect(post.status).toBe(401);
		const get = await exports.default.fetch(`${base}/bars/export/estimate`, {
			headers,
		});
		expect(get.status).toBe(401);
		expect(typeof ((await get.json()) as { error: unknown }).error).toBe(
			"string",
		);
	});
});

describe("bars", () => {
	it("returns 404 for a bar the project has not defined", async () => {
		const { postRun, getEstimate } = await seedProject({ export: ["decode"] });
		expect((await postRun(run("import", [["decode", 1]]))).status).toBe(404);
		expect((await getEstimate("import")).status).toBe(404);
	});

	it("returns 404 for another project's bar", async () => {
		await seedProject({ theirs: ["decode"] });
		const { postRun } = await seedProject({ mine: ["decode"] });
		expect((await postRun(run("theirs", [["decode", 1]]))).status).toBe(404);
	});
});

describe("phases", () => {
	it("accepts a run with all defined phases, in any order", async () => {
		const { postRun } = await seedProject({ export: ["decode", "encode"] });
		const res = await postRun(
			run("export", [
				["encode", 20],
				["decode", 10],
			]),
		);
		expect(res.status).toBe(202);
	});

	it("accepts a run that skipped a defined phase", async () => {
		const { postRun } = await seedProject({ export: ["decode", "encode"] });
		expect((await postRun(run("export", [["decode", 10]]))).status).toBe(202);
	});

	it("ignores phases the bar does not define, counts the rest and lists them", async () => {
		const { postRun, getEstimate } = await seedProject({ export: ["decode"] });
		const res = await postRun(
			run("export", [
				["decode", 10],
				["upload", 10],
				["resize", -1],
			]),
		);
		expect(res.status).toBe(202);
		expect(await res.json()).toEqual({ ignored: ["upload", "resize"] });
		const estimate = (await (await getEstimate("export")).json()) as {
			phases: { phase: string; samples: number }[];
		};
		expect(estimate.phases.map((p) => [p.phase, p.samples])).toEqual([
			["decode", 1],
		]);
	});

	it("lists nothing as ignored when every phase is known", async () => {
		const { postRun } = await seedProject({ export: ["decode"] });
		const res = await postRun(run("export", [["decode", 10]]));
		expect(await res.json()).toEqual({ ignored: [] });
	});

	it("rejects a run with no known phase with 422 and counts nothing", async () => {
		const { postRun, getEstimate } = await seedProject({ export: ["decode"] });
		const res = await postRun(run("export", [["upload", 10]]));
		expect(res.status).toBe(422);
		expect(((await res.json()) as { error: string }).error).toContain("upload");
		expect(
			((await (await getEstimate("export")).json()) as { ready: boolean })
				.ready,
		).toBe(false);
	});

	it.each([
		["negative", -1],
		["longer than a week", 7 * 24 * 60 * 60 * 1000 + 1],
	])("rejects a %s duration with 422", async (_, ms) => {
		const { postRun, barIds } = await seedProject({ export: ["decode"] });
		expect((await postRun(run("export", [["decode", ms]]))).status).toBe(422);
		expect((await exports.Stats.bar(barIds.export, 1)).phases).toEqual([]);
	});
});

describe("estimates", () => {
	it("serves phases in their defined order", async () => {
		const { postRun, getEstimate } = await seedProject({
			export: ["decode", "encode", "upload"],
		});
		await postRun(
			run("export", [
				["upload", 3],
				["encode", 2],
				["decode", 1],
			]),
		);
		const body = (await (await getEstimate("export")).json()) as {
			phases: { phase: string }[];
		};
		expect(body.phases.map((p) => p.phase)).toEqual([
			"decode",
			"encode",
			"upload",
		]);
	});

	it("honours the bar's minimum-runs setting", async () => {
		// Two bars rather than one read before and after, since estimates are cached.
		const { postRun, getEstimate } = await seedProject(
			{ two: ["decode"], three: ["decode"] },
			{ minRuns: 3 },
		);
		const ready = async (bar: string) =>
			((await (await getEstimate(bar)).json()) as { ready: boolean }).ready;
		for (const ms of [10, 20]) await postRun(run("two", [["decode", ms]]));
		for (const ms of [10, 20, 30])
			await postRun(run("three", [["decode", ms]]));
		expect(await ready("two")).toBe(false);
		expect(await ready("three")).toBe(true);
	});

	it("keeps two projects with the same bar slug fully separate", async () => {
		const a = await seedProject({ export: ["decode"] });
		const b = await seedProject({ export: ["decode"] });
		await a.postRun(run("export", [["decode", 100]]));
		await a.postRun(run("export", [["decode", 100]]));
		await b.postRun(run("export", [["decode", 5000]]));
		const read = async (p: typeof a) =>
			(await (await p.getEstimate("export")).json()) as {
				phases: { p50: number; samples: number }[];
			};
		const [ea, eb] = [await read(a), await read(b)];
		expect(ea.phases[0].samples).toBe(2);
		expect(eb.phases[0].samples).toBe(1);
		expect(eb.phases[0].p50).toBeGreaterThan(ea.phases[0].p50 * 10);
	});
});
