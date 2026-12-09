import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import {
	createDb,
	rotateSecretKey,
	setAllowedOrigins,
	setRestrictEstimates,
} from "@crowdbar/db";
import { describe, expect, it } from "vitest";
import type { BarObject } from "../src/bar-object";
import { base, seedProject } from "./seed";

const run = { bar: "export", phases: [{ phase: "decode", ms: 100 }] };

function post(key: string, headers: Record<string, string>) {
	return exports.default.fetch(`${base}/runs`, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${key}`,
			"Content-Type": "application/json",
			...headers,
		},
		body: JSON.stringify(run),
	});
}

describe("rate limits", () => {
	it("caps a bar at 1,000 runs a minute across all clients", async () => {
		const run = [{ phase: "a", ms: 1 }];
		// Inside the object, so 1,000 calls cost no round trips.
		const accepted = await runInDurableObject(
			env.BAR.getByName(crypto.randomUUID()),
			(bar: BarObject) => {
				let n = 0;
				for (let i = 0; i < 1001; i++) if (bar.report(run, null, `c${i}`)) n++;
				return n;
			},
		);
		expect(accepted).toBe(1000);
	});

	it("answers 429 past 30 runs a minute from one client, without counting them", async () => {
		const seeded = await seedProject({ export: ["decode"] });
		const statuses = [];
		for (let i = 0; i < 32; i++)
			statuses.push(
				(await post(seeded.key, { "cf-connecting-ip": "203.0.113.7" })).status,
			);
		expect(statuses.slice(0, 30).every((s) => s === 202)).toBe(true);
		expect(statuses.slice(30)).toEqual([429, 429]);
		// Another client of the same project is still accepted.
		expect(
			(await post(seeded.key, { "cf-connecting-ip": "203.0.113.8" })).status,
		).toBe(202);
		const stats = await exports.Stats.bar(seeded.barIds.export, 1);
		expect(stats.phases[0].samples).toBe(31);
	});
});

describe("allowed origins", () => {
	it("rejects other browser origins once a list is set, and always accepts server calls", async () => {
		const seeded = await seedProject({ export: ["decode"] });
		const origin = (o: string) => post(seeded.key, { Origin: o });
		expect((await origin("https://evil.example")).status).toBe(202);

		await setAllowedOrigins(
			createDb(env.DB),
			seeded.ownerId,
			seeded.projectId,
			["https://app.example"],
		);

		expect((await origin("https://evil.example")).status).toBe(403);
		expect((await origin("https://app.example")).status).toBe(202);
		expect((await post(seeded.key, {})).status).toBe(202);
	});
});

describe("restricted estimates", () => {
	it("serves the public key until restricted, then only the secret key, and a rotated key fails at once", async () => {
		const seeded = await seedProject({ export: ["decode"] });
		const db = createDb(env.DB);
		await seeded.postRun({
			bar: "export",
			phases: [{ phase: "decode", ms: 100 }],
		});
		const read = (key: string) =>
			exports.default.fetch(`${base}/bars/export/estimate`, {
				headers: { Authorization: `Bearer ${key}` },
			});
		expect((await read(seeded.key)).status).toBe(200);

		const secret =
			(await rotateSecretKey(db, seeded.ownerId, seeded.projectId)) ?? "";
		await setRestrictEstimates(db, seeded.ownerId, seeded.projectId, true);
		// The public key's earlier read is in the cache; it must not be served from there.
		expect((await read(seeded.key)).status).toBe(403);
		const res = await read(secret);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ ready: true });
		expect(
			(
				await seeded.postRun({
					bar: "export",
					phases: [{ phase: "decode", ms: 100 }],
				})
			).status,
		).toBe(202);

		await rotateSecretKey(db, seeded.ownerId, seeded.projectId);
		expect((await read(secret)).status).toBe(401);
	});
});
