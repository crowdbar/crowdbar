import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export type Db = ReturnType<typeof createDb>;
export type Project = typeof schema.project.$inferSelect;

export const MAX_PROJECT_NAME_LENGTH = 100;
export const MAX_ALLOWED_ORIGINS = 20;

export function createDb(d1: D1Database) {
	return drizzle(d1, { schema });
}

function newPublicKey() {
	const bytes = crypto.getRandomValues(new Uint8Array(18));
	const base64url = btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_");
	return `cb_pub_${base64url}`;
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
			publicKey: newPublicKey(),
		})
		.returning();
	return created;
}

export function listProjects(db: Db, ownerId: string) {
	return db
		.select()
		.from(schema.project)
		.where(eq(schema.project.ownerId, ownerId))
		.orderBy(desc(schema.project.createdAt));
}

export async function getProject(db: Db, ownerId: string, id: string) {
	const [found] = await db
		.select()
		.from(schema.project)
		.where(and(eq(schema.project.id, id), eq(schema.project.ownerId, ownerId)));
	return found;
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
