import { describe, expect, it } from "vitest";
import tsReadme from "../../../packages/sdk/README.md?raw";
import pyReadme from "../../../packages/sdk-python/README.md?raw";
import { llmsTxt, SAMPLES } from "../src/lib/docs-samples";

// The samples on /docs are the reference; every other place agents read must carry them verbatim.
describe("docs samples", () => {
	it("are in both SDK READMEs", () => {
		expect(tsReadme).toContain(SAMPLES.ts);
		expect(pyReadme).toContain(SAMPLES.py);
		expect(pyReadme).toContain(SAMPLES.pyRedraw);
	});

	it("are all in llms.txt, which is plain text with no markup", () => {
		const text = llmsTxt();
		for (const sample of Object.values(SAMPLES)) expect(text).toContain(sample);
		// Markdown only: no HTML tags left over from the docs page (`<key>` placeholders are fine).
		expect(text).not.toMatch(
			/<\/?(a|p|code|pre|span|div|strong|em|ul|li|h[1-6])[ >]/,
		);
		expect(text.startsWith("# Crowdbar")).toBe(true);
	});
});
