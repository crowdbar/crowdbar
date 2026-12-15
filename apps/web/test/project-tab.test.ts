import { describe, expect, it } from "vitest";
import { projectTab } from "../src/lib/project-tab";

const q = (s: string) => new URLSearchParams(s);

describe("projectTab", () => {
	it("follows ?tab=, defaulting to bars", () => {
		expect(projectTab(q(""))).toBe("bars");
		expect(projectTab(q("tab=keys"))).toBe("keys");
		expect(projectTab(q("tab=settings"))).toBe("settings");
		expect(projectTab(q("tab=nope"))).toBe("bars");
	});

	it("shows the tab of the form just posted, so a no-JS post lands where it was sent from", () => {
		expect(projectTab(q("/secretKey"), "secretKey")).toBe("keys");
		for (const action of ["restrict", "origins", "deleteProject"])
			expect(projectTab(q("tab=bars"), action)).toBe("settings");
		expect(projectTab(q("tab=keys"), undefined)).toBe("keys");
	});
});
