import { WorkerEntrypoint } from "cloudflare:workers";
import {
	createDb,
	findBar,
	findProjectByKey,
	type Project,
} from "@crowdbar/db";
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { PhaseDuration } from "./bar-object";

export { BarObject } from "./bar-object";

// The dashboard's door to bar storage: reached only through its service binding, never over HTTP; the caller has already checked ownership.
export class Stats extends WorkerEntrypoint<Env> {
	bar(barId: string, minRuns: number) {
		return this.env.BAR.getByName(barId).stats(minRuns);
	}
	deleteBar(barId: string) {
		return this.env.BAR.getByName(barId).wipe();
	}
}

const MAX_SEGMENT_LENGTH = 64;
// Longer than any job a progress bar is shown for; anything beyond is a bug or abuse.
const MAX_PHASE_MS = 7 * 24 * 60 * 60 * 1000;
// How stale an estimate may be; the SDK keeps its local copy for the same time.
const ESTIMATE_TTL_S = 60;

const app = new Hono<{
	Bindings: Env;
	Variables: {
		db: ReturnType<typeof createDb>;
		project: Project;
		secret: boolean;
	};
}>().basePath("/v1");

// Browser apps on any origin call this API.
app.use(cors());

app.get("/health", (c) => c.json({ ok: true }));

// Every other route needs a project key.
app.use(async (c, next) => {
	const key = /^Bearer (\S+)$/.exec(c.req.header("Authorization") ?? "")?.[1];
	const db = createDb(c.env.DB);
	const found = key && (await findProjectByKey(db, key));
	if (!found) return c.json({ error: "Missing or unknown project key" }, 401);
	c.set("db", db);
	c.set("project", found.project);
	c.set("secret", found.secret);
	await next();
});

app.post("/runs", async (c) => {
	const origin = c.req.header("Origin");
	const allowed = c.var.project.allowedOrigins;
	// Only browsers send Origin; server-side callers cannot be told apart, so they always pass.
	if (origin && allowed.length > 0 && !allowed.includes(origin))
		return c.json({ error: `Origin ${origin} may not report runs` }, 403);
	const body = await c.req.json().catch(() => undefined);
	const error = validateRun(body);
	if (error) return c.json({ error }, 400);
	const { bar, segment, phases } = body as {
		bar: string;
		segment?: string;
		phases: PhaseDuration[];
	};
	const found = await findBar(c.var.db, c.var.project.id, bar);
	if (!found) return c.json({ error: `Unknown bar "${bar}"` }, 404);
	// Undefined phases are ignored, not rejected, so a renamed or removed phase never costs older app versions whole runs.
	const defined = new Set(found.phases.map((p) => p.slug));
	const counted = phases.filter((p) => defined.has(p.phase));
	const ignored = phases
		.filter((p) => !defined.has(p.phase))
		.map((p) => p.phase);
	if (counted.length === 0)
		return c.json(
			{ error: `Bar "${bar}" defines none of: ${ignored.join(", ")}` },
			422,
		);
	for (const { phase, ms } of counted)
		if (ms < 0 || ms > MAX_PHASE_MS)
			return c.json(
				{ error: `Phase "${phase}" must take 0 to ${MAX_PHASE_MS} ms` },
				422,
			);
	// Addressed by bar id, so two projects with the same slug never share histograms.
	const accepted = await c.env.BAR.getByName(found.id).report(
		counted.map(({ phase, ms }) => ({ phase, ms })),
		segment ?? null,
		await clientId(c.var.project.id, c.req.header("cf-connecting-ip")),
	);
	if (!accepted)
		return c.json({ error: "Too many runs, try again in a minute" }, 429);
	return c.json({ ignored }, 202);
});

app.get("/bars/:bar/estimate", async (c) => {
	const bar = c.req.param("bar");
	const segment = c.req.query("segment") ?? null;
	const error = segment === null ? undefined : validateSegment(segment);
	if (error) return c.json({ error }, 400);
	if (c.var.project.restrictEstimates && !c.var.secret)
		return c.json(
			{ error: "This project's estimates need its secret key" },
			403,
		);
	// Looked up after the key checks, and keyed by project, so no project ever reads another's entry.
	// The cache is per data centre; a miss only costs one Durable Object call.
	const cacheKey = `https://estimate.cache/${c.var.project.id}/${encodeURIComponent(bar)}${segment === null ? "" : `?segment=${encodeURIComponent(segment)}`}`;
	const cached = await caches.default.match(cacheKey);
	if (cached) {
		const hit = new Response(cached.body, cached);
		hit.headers.set("Crowdbar-Cache", "hit");
		return hit;
	}
	const found = await findBar(c.var.db, c.var.project.id, bar);
	if (!found) return c.json({ error: `Unknown bar "${bar}"` }, 404);
	const estimate = await c.env.BAR.getByName(found.id).estimate(
		segment,
		found.minRuns,
	);
	// Serve phases in the order the developer defined them.
	const phases = found.phases.flatMap(
		(p) => estimate.phases.find((e) => e.phase === p.slug) ?? [],
	);
	const res = c.json(
		{
			bar,
			segment,
			fallback: estimate.fallback,
			ready: estimate.ready,
			phases,
		},
		200,
		// Never cache "not ready": the runs that make it ready may land within seconds.
		{
			"Cache-Control": estimate.ready
				? `max-age=${ESTIMATE_TTL_S}`
				: "no-store",
		},
	);
	if (estimate.ready) await caches.default.put(cacheKey, res.clone());
	res.headers.set("Crowdbar-Cache", "miss");
	return res;
});

// A hash of the IP and the project, used only to count runs in the bar's memory and never stored.
// shortcut: one IPv6 address per client, so a client rotating addresses within its /64 escapes the per-client limit (the per-bar cap still holds); hash the /64 prefix if that abuse shows up.
async function clientId(projectId: string, ip: string | undefined) {
	if (!ip) return null;
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(`${projectId}:${ip}`),
	);
	return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

function validateSegment(segment: unknown): string | undefined {
	if (
		typeof segment !== "string" ||
		segment === "" ||
		segment.length > MAX_SEGMENT_LENGTH
	)
		return `\`segment\` must be a string of 1 to ${MAX_SEGMENT_LENGTH} characters`;
}

function validateRun(body: unknown): string | undefined {
	if (typeof body !== "object" || body === null)
		return "Body must be a JSON object";
	const { bar, segment, phases } = body as Record<string, unknown>;
	if (typeof bar !== "string" || bar === "")
		return "`bar` must be a non-empty string";
	if (segment !== undefined) {
		const error = validateSegment(segment);
		if (error) return error;
	}
	if (!Array.isArray(phases) || phases.length === 0)
		return "`phases` must be a non-empty array";
	const seen = new Set<string>();
	for (const p of phases) {
		const { phase, ms } = (p ?? {}) as Record<string, unknown>;
		if (typeof phase !== "string" || phase === "")
			return "Each phase needs a non-empty `phase` string";
		if (seen.has(phase)) return `Phase "${phase}" appears more than once`;
		seen.add(phase);
		if (typeof ms !== "number" || !Number.isFinite(ms))
			return `Phase "${phase}" needs \`ms\` as a number`;
	}
}

export default app;
