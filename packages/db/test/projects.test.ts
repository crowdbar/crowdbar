import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import {
	createDb,
	createProject,
	deleteUser,
	findProjectByKey,
	getProject,
	listProjects,
	rotateSecretKey,
	setAllowedOrigins,
	setRestrictEstimates,
} from "../src";
import { session, user } from "../src/schema";

const db = createDb(env.DB);

beforeAll(async () => {
	await db.insert(user).values([
		{ id: "alice", name: "Alice", email: "alice@example.com" },
		{ id: "bob", name: "Bob", email: "bob@example.com" },
	]);
});

describe("projects", () => {
	it("persists a created project with its public key", async () => {
		const created = await createProject(db, "alice", "  Video app  ");
		expect(created.name).toBe("Video app");
		expect(created.publicKey).toMatch(/^cb_pub_[A-Za-z0-9_-]{24}$/);
		// A fresh connection stands in for a page reload.
		const listed = await listProjects(createDb(env.DB), "alice");
		expect(listed.map((p) => [p.id, p.publicKey])).toContainEqual([
			created.id,
			created.publicKey,
		]);
	});

	it("never shows or opens another developer's project", async () => {
		const secret = await createProject(db, "alice", "Private");
		expect(await listProjects(db, "bob")).toEqual([]);
		expect(await getProject(db, "bob", secret.id)).toBeUndefined();
		expect((await getProject(db, "alice", secret.id))?.name).toBe("Private");
	});

	it("gives every project its own key", async () => {
		const a = await createProject(db, "bob", "One");
		const b = await createProject(db, "bob", "Two");
		expect(a.publicKey).not.toBe(b.publicKey);
	});

	it.each([
		["blank", "   "],
		["too long", "x".repeat(101)],
	])("rejects a %s name", async (_, name) => {
		await expect(createProject(db, "bob", name)).rejects.toThrow(RangeError);
	});
});

describe("allowed origins", () => {
	it("stores exact origins, trimmed and deduplicated, for the owner only", async () => {
		const p = await createProject(db, "alice", "Origins");
		await setAllowedOrigins(db, "alice", p.id, [
			" https://app.example.com ",
			"",
			"https://app.example.com",
			"http://localhost:5173",
		]);
		await setAllowedOrigins(db, "bob", p.id, []);
		expect((await getProject(db, "alice", p.id))?.allowedOrigins).toEqual([
			"https://app.example.com",
			"http://localhost:5173",
		]);
	});

	it.each([
		"app.example.com",
		"https://app.example.com/",
		"https://app.example.com/path",
		"ftp://app.example.com",
	])("rejects %s", async (origin) => {
		const p = await createProject(db, "alice", "Bad origin");
		await expect(
			setAllowedOrigins(db, "alice", p.id, [origin]),
		).rejects.toThrow(RangeError);
	});
});

describe("secret key and restricted estimates", () => {
	it("finds a project by either key, and a rotated secret key stops working at once", async () => {
		const p = await createProject(db, "alice", "Keys");
		expect(p.hasSecretKey).toBe(false);
		const first = await rotateSecretKey(db, "alice", p.id);
		const second = await rotateSecretKey(db, "alice", p.id);
		expect(second).toMatch(/^cb_sec_[A-Za-z0-9_-]{24}$/);
		expect(await findProjectByKey(db, p.publicKey)).toMatchObject({
			secret: false,
		});
		expect(await findProjectByKey(db, second ?? "")).toMatchObject({
			project: { id: p.id, hasSecretKey: true },
			secret: true,
		});
		expect(await findProjectByKey(db, first ?? "")).toBeUndefined();
	});

	it("never returns the hash, and only the owner can rotate", async () => {
		const p = await createProject(db, "alice", "Hash");
		await rotateSecretKey(db, "alice", p.id);
		expect(await rotateSecretKey(db, "bob", p.id)).toBeUndefined();
		const read = await getProject(db, "alice", p.id);
		expect(read).not.toHaveProperty("secretKeyHash");
		expect(JSON.stringify(await listProjects(db, "alice"))).not.toMatch(
			/[0-9a-f]{64}/,
		);
	});

	it("needs a secret key before restricting estimates", async () => {
		const p = await createProject(db, "alice", "Restrict");
		await expect(setRestrictEstimates(db, "alice", p.id, true)).rejects.toThrow(
			RangeError,
		);
		await rotateSecretKey(db, "alice", p.id);
		await setRestrictEstimates(db, "alice", p.id, true);
		expect((await getProject(db, "alice", p.id))?.restrictEstimates).toBe(true);
	});
});

describe("account deletion", () => {
	it("removes the user with their projects and sessions", async () => {
		await db
			.insert(user)
			.values({ id: "erin", name: "Erin", email: "erin@example.com" });
		await db.insert(session).values({
			id: "s1",
			token: "t1",
			userId: "erin",
			expiresAt: new Date(Date.now() + 60_000),
		});
		const p = await createProject(db, "erin", "Erin's");
		await deleteUser(db, "erin");
		expect(await findProjectByKey(db, p.publicKey)).toBeUndefined();
		expect(
			await db.select().from(session).where(eq(session.userId, "erin")),
		).toEqual([]);
		expect(await db.select().from(user).where(eq(user.id, "erin"))).toEqual([]);
	});
});
