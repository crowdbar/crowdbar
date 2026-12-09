import { describe, expect, it } from "vitest";
import { seedProject } from "./seed";

describe("estimate cache", () => {
	it("serves a second read from cache, unchanged by runs in between", async () => {
		const { postRun, getEstimate } = await seedProject({ export: ["decode"] });
		await postRun({ bar: "export", phases: [{ phase: "decode", ms: 100 }] });
		const first = await getEstimate("export");
		expect(first.headers.get("Crowdbar-Cache")).toBe("miss");
		expect(first.headers.get("Cache-Control")).toBe("max-age=60");
		await postRun({ bar: "export", phases: [{ phase: "decode", ms: 100 }] });
		const second = await getEstimate("export");
		expect(second.headers.get("Crowdbar-Cache")).toBe("hit");
		expect(await second.json()).toEqual(await first.json());
	});

	it("never caches a bar that is not ready yet", async () => {
		const { postRun, getEstimate } = await seedProject({ export: ["decode"] });
		const first = await getEstimate("export");
		expect(first.headers.get("Cache-Control")).toBe("no-store");
		expect(await first.json()).toMatchObject({ ready: false });
		await postRun({ bar: "export", phases: [{ phase: "decode", ms: 100 }] });
		const second = await getEstimate("export");
		expect(second.headers.get("Crowdbar-Cache")).toBe("miss");
		expect(await second.json()).toMatchObject({ ready: true });
	});

	it("keeps segments and the global estimate in separate entries", async () => {
		const { postRun, getEstimate } = await seedProject({ export: ["decode"] });
		await postRun({
			bar: "export",
			segment: "slow",
			phases: [{ phase: "decode", ms: 100 }],
		});
		await getEstimate("export");
		const segment = await getEstimate("export", "slow");
		expect(segment.headers.get("Crowdbar-Cache")).toBe("miss");
		expect(await segment.json()).toMatchObject({ segment: "slow" });
	});
});
