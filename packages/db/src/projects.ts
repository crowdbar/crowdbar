import { and, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export type Db = ReturnType<typeof createDb>;
// Every project read leaves the secret key hash out, so it never reaches a page or a response.
const { secretKeyHash, ...visible } = getTableColumns(schema.project);
const columns = {
	...visible,
	hasSecretKey: sql<boolean>`${secretKeyHash} IS NOT NULL`.mapWith(Boolean),
};
export type Project = NonNullable<Awaited<ReturnType<typeof getProject>>>;

export const MAX_PROJECT_NAME_LENGTH = 100;
export const MAX_ALLOWED_ORIGINS = 20;

export function createDb(d1: D1Database) {
	return drizzle(d1, { schema });
}

function newKey(prefix: "cb_pub_" | "cb_sec_") {
	const bytes = crypto.getRandomValues(new Uint8Array(18));
	const base64url = btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_");
	return `${prefix}${base64url}`;
}

// A plain SHA-256 is enough: the key is 144 random bits, so there is nothing to brute-force.
export async function hashKey(key: string) {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(key),
	);
	return [...new Uint8Array(digest)]
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
}

// Every read is scoped to the owner, so a developer can never reach another developer's project.
export async function createProject(db: Db, ownerId: string, name: string) {
	const trimmed = name.trim();
	if (trimmed === "" || trimmed.length > MAX_PROJECT_NAME_LENGTH)
		throw new RangeError(
			`Project name must be 1 to ${MAX_PROJECT_NAME_LENGTH} characters`,
		);
	const [created] = await db
		.insert(schema.project)
		.values({
			id: crypto.randomUUID(),
			ownerId,
			name: trimmed,
			publicKey: newKey("cb_pub_"),
		})
		.returning(columns);
	return created;
}

export function listProjects(db: Db, ownerId: string) {
	return db
		.select(columns)
		.from(schema.project)
		.where(eq(schema.project.ownerId, ownerId))
		.orderBy(desc(schema.project.createdAt));
}

export async function getProject(db: Db, ownerId: string, id: string) {
	const [found] = await db
		.select(columns)
		.from(schema.project)
		.where(and(eq(schema.project.id, id), eq(schema.project.ownerId, ownerId)));
	return found;
}

// The project a key belongs to, and whether it is the secret key; undefined for an unknown key.
export async function findProjectByKey(db: Db, key: string) {
	const secret = key.startsWith("cb_sec_");
	const [project] = await db
		.select(columns)
		.from(schema.project)
		.where(
			secret
				? eq(schema.project.secretKeyHash, await hashKey(key))
				: eq(schema.project.publicKey, key),
		);
	return project && { project, secret };
}

// Creates or replaces the secret key; the old one stops working at once. Returns the key, shown once.
export async function rotateSecretKey(
	db: Db,
	ownerId: string,
	projectId: string,
) {
	const key = newKey("cb_sec_");
	const [updated] = await db
		.update(schema.project)
		.set({ secretKeyHash: await hashKey(key) })
		.where(
			and(
				eq(schema.project.id, projectId),
				eq(schema.project.ownerId, ownerId),
			),
		)
		.returning({ id: schema.project.id });
	return updated && key;
}

export async function setRestrictEstimates(
	db: Db,
	ownerId: string,
	projectId: string,
	restrict: boolean,
) {
	const project = await getProject(db, ownerId, projectId);
	if (!project) return;
	if (restrict && !project.hasSecretKey)
		throw new RangeError("Create a secret key before restricting estimates");
	await db
		.update(schema.project)
		.set({ restrictEstimates: restrict })
		.where(eq(schema.project.id, projectId));
}

// Exact origins such as https://app.example.com, as browsers send them in the Origin header.
export async function setAllowedOrigins(
	db: Db,
	ownerId: string,
	projectId: string,
	origins: string[],
) {
	const unique = [...new Set(origins.map((o) => o.trim()).filter(Boolean))];
	if (unique.length > MAX_ALLOWED_ORIGINS)
		throw new RangeError(`At most ${MAX_ALLOWED_ORIGINS} origins`);
	for (const origin of unique) {
		const url = URL.parse(origin);
		if (!url || !/^https?:$/.test(url.protocol) || url.origin !== origin)
			throw new RangeError(
				`"${origin}" is not an origin like https://app.example.com`,
			);
	}
	await db
		.update(schema.project)
		.set({ allowedOrigins: unique })
		.where(
			and(
				eq(schema.project.id, projectId),
				eq(schema.project.ownerId, ownerId),
			),
		);
}

// Bars and phases go with it (ON DELETE CASCADE); the caller wipes the bars' histograms first.
export async function deleteProject(
	db: Db,
	ownerId: string,
	projectId: string,
) {
	await db
		.delete(schema.project)
		.where(
			and(
				eq(schema.project.id, projectId),
				eq(schema.project.ownerId, ownerId),
			),
		);
}

// Projects, bars, phases, sessions and sign-in links go with it (ON DELETE CASCADE); the caller wipes histograms first.
export async function deleteUser(db: Db, userId: string) {
	await db.delete(schema.user).where(eq(schema.user.id, userId));
}
