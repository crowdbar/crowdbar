// Screenshots of every page of the web app, run locally: `bun run screenshots`.
// Seeds a test user, project, bar and runs in the LOCAL D1 and API only, signs in by minting a
// session cookie (no OAuth), then captures each page at desktop and phone widths into screenshots/.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const ROOT = join(import.meta.dir, "..");
const WEB = join(ROOT, "apps/web");
const OUT = join(ROOT, "screenshots");
const WEB_URL = "http://localhost:5173";
const API_URL = "http://localhost:8787/v1";
const CHROMIUM = process.env.CHROMIUM ?? "/usr/bin/chromium-browser";
const WIDTHS = { desktop: 1280, phone: 390 };

// Fixed ids, so re-running replaces the same rows instead of piling up.
const USER = "screenshot-user";
const PROJECT = "screenshot-project";
const BAR = "screenshot-bar";
const KEY = "cb_pub_screenshotsLocalOnly000000";
const TOKEN = "screenshot-session-token";
const PHASES = ["decode", "encode", "upload"];

const secret = /^BETTER_AUTH_SECRET="?(.*?)"?$/m.exec(
	readFileSync(join(WEB, ".dev.vars"), "utf8"),
)?.[1];
if (!secret)
	throw new Error("BETTER_AUTH_SECRET missing from apps/web/.dev.vars");

function run(cmd: string[], cwd: string) {
	return new Promise<void>((resolve, reject) => {
		const p = spawn(cmd[0], cmd.slice(1), { cwd, stdio: "inherit" });
		p.on("exit", (code) =>
			code === 0
				? resolve()
				: reject(new Error(`${cmd.join(" ")} exited ${code}`)),
		);
	});
}

async function seed() {
	const now = Date.now();
	const sql = `
DELETE FROM session WHERE user_id = '${USER}';
DELETE FROM project WHERE owner_id = '${USER}';
DELETE FROM user WHERE id = '${USER}';
INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
	VALUES ('${USER}', 'Screenshot User', 'screenshots@example.com', 1, ${now}, ${now});
INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id)
	VALUES ('${TOKEN}', ${now + 86_400_000}, '${TOKEN}', ${now}, ${now}, '${USER}');
INSERT INTO project (id, owner_id, name, public_key, created_at)
	VALUES ('${PROJECT}', '${USER}', 'Video app', '${KEY}', ${now});
INSERT INTO bar (id, project_id, name, slug, created_at)
	VALUES ('${BAR}', '${PROJECT}', 'Video export', 'video-export', ${now});
${PHASES.map((p, i) => `INSERT INTO phase (id, bar_id, name, slug, position) VALUES ('${BAR}-${p}', '${BAR}', '${p[0].toUpperCase()}${p.slice(1)}', '${p}', ${i});`).join("\n")}
`;
	const file = join(tmpdir(), "crowdbar-screenshots.sql");
	writeFileSync(file, sql);
	// --local is hard-coded: this script must never write to a remote database.
	await run(
		["bunx", "wrangler", "d1", "execute", "DB", "--local", `--file=${file}`],
		WEB,
	);
}

function start(cmd: string[], cwd: string) {
	return spawn(cmd[0], cmd.slice(1), { cwd, stdio: "ignore", detached: true });
}

async function waitFor(url: string) {
	for (let i = 0; i < 120; i++) {
		try {
			await fetch(url);
			return;
		} catch {
			await new Promise((r) => setTimeout(r, 500));
		}
	}
	throw new Error(`${url} did not start`);
}

async function reportRuns() {
	for (let i = 0; i < 12; i++) {
		const res = await fetch(`${API_URL}/runs`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${KEY}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				bar: "video-export",
				...(i % 3 === 0 && { segment: "mobile" }),
				phases: PHASES.map((phase, j) => ({
					phase,
					ms: (j + 1) * 1000 + i * 97,
				})),
			}),
		});
		// 429: an earlier run within the minute already reported, so the stats are there.
		if (!res.ok && res.status !== 429)
			throw new Error(`POST /runs: ${res.status} ${await res.text()}`);
	}
}

// Better Auth's signed cookie: the token, a dot, then base64 HMAC-SHA256 of the token.
async function sessionCookie() {
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const sig = await crypto.subtle.sign(
		"HMAC",
		key,
		new TextEncoder().encode(TOKEN),
	);
	const b64 = btoa(String.fromCharCode(...new Uint8Array(sig)));
	return encodeURIComponent(`${TOKEN}.${b64}`);
}

const PUBLIC_PAGES = {
	landing: "/",
	docs: "/docs",
	privacy: "/privacy",
	"sign-in": "/sign-in",
};
const DASHBOARD_PAGES = {
	projects: "/projects",
	project: `/projects/${PROJECT}`,
	bar: `/projects/${PROJECT}/bars/video-export`,
	account: "/account",
};

await seed();
const servers = [
	start(["bun", "run", "dev"], join(ROOT, "apps/api")),
	start(["bun", "run", "dev"], WEB),
];
try {
	await waitFor(`${API_URL}/health`);
	await waitFor(WEB_URL);
	await reportRuns();
	rmSync(OUT, { recursive: true, force: true });
	mkdirSync(OUT);
	const browser = await chromium.launch({ executablePath: CHROMIUM });
	const cookie = await sessionCookie();
	for (const [size, width] of Object.entries(WIDTHS)) {
		for (const signedIn of [false, true]) {
			const context = await browser.newContext({
				viewport: { width, height: 900 },
				colorScheme: "dark",
				reducedMotion: "reduce",
			});
			if (signedIn)
				await context.addCookies([
					{ name: "better-auth.session_token", value: cookie, url: WEB_URL },
				]);
			const page = await context.newPage();
			for (const [name, path] of Object.entries(
				signedIn ? DASHBOARD_PAGES : PUBLIC_PAGES,
			)) {
				await page.goto(WEB_URL + path, { waitUntil: "networkidle" });
				// Self-check: a dashboard page that lands on sign-in means the session cookie was rejected.
				if (new URL(page.url()).pathname !== path)
					throw new Error(`${path} redirected to ${page.url()}`);
				await page.screenshot({
					path: join(OUT, `${name}-${size}.png`),
					fullPage: true,
				});
			}
			await context.close();
		}
	}
	await browser.close();
	console.log(`Screenshots written to ${OUT}`);
} finally {
	for (const s of servers) if (s.pid) process.kill(-s.pid);
}
