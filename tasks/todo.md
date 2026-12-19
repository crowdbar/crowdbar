# Crowdbar task list

See `tasks/plan.md` for architecture decisions, risks and open questions.

Package manager and script runner: **Bun** (never npm, pnpm or yarn). Commands assumed throughout (created in Task 1): `bun run test`, `bun run typecheck`, `bun run lint`, `bun run build`. For a focused run: `bun run --filter './apps/api' test`. Tests run on Vitest through `bun run test`; do not use `bun test`, which is Bun's own runner and cannot run the Workers test pool.

---

## Phase 0: Foundation

## Task 1: Monorepo scaffold with CI and a deployed health endpoint

**Description:** Initialise the git repository (remote: `github.com/crowdbar/crowdbar`) and create the Bun workspace with `apps/api`, `apps/web`, `packages/sdk`, `packages/core` and `packages/db` as empty but buildable packages. The API Worker (Hono) serves `GET /v1/health`. CI runs lint, typecheck, test and build on every push using Bun. Add the licence files: AGPL-3.0 in the root `LICENSE` (covers everything by default), MIT in `packages/sdk/LICENSE`, and a README section saying which licence applies where. Check current Wrangler and Workers Vitest docs before installing.

**Acceptance criteria:**

- [x] (preview: https://main-crowdbar-api.nifle.workers.dev/v1/health) `GET /v1/health` returns `200 {"ok":true}` locally and on a deployed preview Worker (production route `api.crowdbar.dev` is configured but not required yet)
- [x] (passes on main; failure on type errors checked locally) CI fails on a lint, type or test error and passes on main
- [x] Each package builds on its own with `bun run --filter '<path>' build`, and `bun install` from a clean clone succeeds with a committed `bun.lock`

**Verification:**

- [x] Tests pass: `bun run test`
- [x] Build succeeds: `bun run build`
- [x] Manual check: `curl` the deployed preview URL

**Dependencies:** None

**Files likely touched:**

- `package.json` (with `workspaces`), `bun.lock`, `tsconfig.base.json`, `LICENSE`, `packages/sdk/LICENSE`, `README.md`
- `apps/api/src/index.ts`, `apps/api/wrangler.jsonc`
- `.github/workflows/ci.yml`

**Estimated scope:** Medium

---

## Phase 1: Core loop

## Task 2: Report a run and read an estimate for one bar

**Description:** Walking skeleton of the whole product. `POST /v1/runs` accepts a bar id and a duration per phase; a Durable Object for that bar stores a running aggregate; `GET /v1/bars/:bar/estimate` returns it. No auth, no D1, and the aggregate may be a simple mean for now. CORS is open, because browser apps on any origin call this API.

**Acceptance criteria:**

- [x] Posting runs for a bar changes what the estimate endpoint returns for that bar and no other
- [x] Malformed bodies (missing phases, negative or non-numeric durations) return `400` with an error message
- [x] State survives a Worker restart (it is in Durable Object storage, not memory)

**Verification:**

- [x] Tests pass: `bun run --filter './apps/api' test`
- [x] Manual check: post three runs with `curl`, read the estimate

**Dependencies:** Task 1

**Files likely touched:**

- `apps/api/src/routes/runs.ts`, `apps/api/src/routes/estimate.ts`
- `apps/api/src/bar-object.ts`
- `apps/api/test/core-loop.test.ts`

**Estimated scope:** Medium

## Task 3: Histogram quantiles with a minimum-sample rule

**Description:** Replace the mean with a log-scale histogram per phase in `packages/core`, as pure functions (`add(histogram, ms)`, `quantile(histogram, q)`). The Durable Object uses it; the estimate returns p50, p90 and sample count per phase, and returns no estimate below the minimum sample count. The minimum is a parameter with a default of 1; it becomes a per-bar dashboard setting in Task 7.

**Acceptance criteria:**

- [x] On generated samples from known distributions, p50 and p90 are within 5% of the exact values
- [x] A single extreme outlier among 100 samples moves p50 by less than 5%
- [x] Below the minimum sample count the estimate response has `ready: false` and carries no durations; with the default of 1, a single run is enough to get an estimate

**Verification:**

- [x] Tests pass: `bun run --filter './packages/core' test` and `bun run --filter './apps/api' test`
- [x] Manual check: none needed

**Dependencies:** Task 2

**Files likely touched:**

- `packages/core/src/histogram.ts`, `packages/core/test/histogram.test.ts`
- `apps/api/src/bar-object.ts`

**Estimated scope:** Small

## Task 4: TypeScript SDK that reports phases and reads estimates

**Description:** `packages/sdk` exposes a client: create a run for a bar, mark each phase start and end, finish. It fetches the estimate before the run, caches it locally, and exposes a progress value (0 to 1) and remaining time computed from the estimate and elapsed time. Reports are sent without blocking. The SDK is headless: it gives numbers, the developer draws the bar. It is MIT licensed, so it must not import from the AGPL packages (`packages/core`, `packages/db`); anything shared is duplicated or lives in the SDK.

**Acceptance criteria:**

- [x] A complete run produces exactly one `POST /v1/runs` with a duration for every phase
- [x] With the API unreachable, the SDK throws nothing, exposes "no estimate", and the host code keeps running
- [x] Progress never goes backwards and never reaches 1 before `finish()`

**Verification:**

- [x] Tests pass: `bun run --filter './packages/sdk' test`
- [x] Build succeeds: `bun run --filter './packages/sdk' build` (ESM output with types)

**Dependencies:** Task 3

**Files likely touched:**

- `packages/sdk/src/client.ts`, `packages/sdk/src/progress.ts`
- `packages/sdk/test/client.test.ts`

**Estimated scope:** Medium

## Task 5: Demo page comparing a Crowdbar bar with a naive bar

**Description:** A static page that runs a simulated three-phase job where each phase is a sleep of random length drawn from its own range (for example 0.5–1.5 s, 2–6 s, 1–2 s). It shows two bars side by side: a naive linear bar and one driven by the SDK. It records the ETA error of each across runs and displays the comparison.

**Acceptance criteria:**

- [x] From the second run onwards, the Crowdbar bar's mean ETA error is displayed next to the naive bar's
- [x] The simulation has a "high variance" mode where the sleep ranges depend on a hidden factor (for example a "slow device" flag that triples them), to expose the context problem
- [x] (preview API redeployed 2026-11-18; segment estimates served there) The page works against the deployed preview API

**Verification:**

- [x] Build succeeds: `bun run build`
- [x] Manual check: run the demo 30 times in each mode and note both error figures (see Checkpoint A)

**Dependencies:** Task 4

**Files likely touched:**

- `apps/web/src/routes/demo/+page.svelte`
- `apps/web/src/lib/simulated-job.ts`

**Estimated scope:** Small

## Checkpoint A: Is the estimate good enough? (go / no-go)

- [x] All tests pass, all packages build
- [x] Demo figures recorded: Crowdbar vs naive ETA error, normal and high-variance modes
- [x] Decision with human: continue as planned, pull Task 10 (segments) forward, or stop

Figures (2026-11-16, 30 runs per mode, mean ETA error as a share of run duration):

| Mode          | Naive | Crowdbar |
| ------------- | ----- | -------- |
| Normal        | 48%   | 13%      |
| High variance | 48%   | 50%      |

Decision: go for normal mode; the global estimate fails in high-variance mode. Continue, but reorder: Task 10 (segments) and the new Task 10b (pace correction) run now, then Checkpoint A2, then Task 6.

---

## Phase 1b: Context (pulled forward)

## Task 10: Segmented estimates with global fallback

**Description:** Runs and estimate requests accept an optional `segment` string. The Durable Object keeps a histogram per segment as well as the global one. An estimate for a segment below the minimum sample count falls back to the global estimate and says so.

**Acceptance criteria:**

- [x] (13% with segments vs 35% without, see Checkpoint A2) In the demo's high-variance mode, passing the hidden factor as the segment reduces ETA error compared with no segment
- [x] A segment with too few samples returns the global estimate with a `fallback: true` marker
- [x] (cap: 100 segments per bar) The number of segments per bar is capped; runs beyond the cap count towards the global histogram only

**Verification:**

- [x] Tests pass: `bun run --filter './apps/api' test` and `bun run --filter './packages/sdk' test`
- [x] Manual check: rerun the demo comparison in high-variance mode with segments on

**Dependencies:** Task 3 (pulled forward after Checkpoint A, runs before Task 6)

**Files likely touched:**

- `apps/api/src/bar-object.ts`, `apps/api/src/routes/estimate.ts`, `apps/api/src/routes/runs.ts`
- `packages/sdk/src/client.ts`
- `apps/web/src/lib/simulated-job.ts`

**Estimated scope:** Medium

## Task 10b: Pace correction in the SDK (closed, not done)

**Status:** Closed on 2026-11-16 after measurement: it failed the normal and independent-phases criteria and was removed from the SDK and the demo. The reason and figures are in `tasks/plan.md` (Architecture Decisions). The demo keeps the independent-phases mode.

**Description:** When a run's completed phases took longer or shorter than their estimates, the SDK scales the estimates of the remaining phases by a damped ratio of actual to estimated time so far. SDK only; no API change. The damping is a single constant, and the feature is switchable. The demo gains an "independent phases" mode (each phase has its own hidden slow/fast factor) and shows four figures per mode: naive, Crowdbar, Crowdbar + pace correction, and Crowdbar + segments (where a segment applies).

**Acceptance criteria:**

- [x] (22% vs naive 48% and Crowdbar 35%) In high-variance mode without segments, mean ETA error is clearly below both the naive bar and uncorrected Crowdbar
- [ ] (FAILED: 15.5% vs 12.4%, +3.1 points) In normal mode, error is no worse than uncorrected Crowdbar (within 2 percentage points)
- [ ] (FAILED: 30.6% vs 24.5%, +6.2 points) In independent-phases mode, error is no worse than uncorrected Crowdbar (within 2 percentage points)

**Verification:**

- [x] Tests pass: `bun run --filter './packages/sdk' test` and `bun run --filter './apps/web' test`
- [x] Manual check: 30 runs per mode, full table of the four figures for all three modes

**Dependencies:** Task 10

**Files likely touched:**

- `packages/sdk/src/progress.ts`, `packages/sdk/src/client.ts`
- `apps/web/src/lib/simulated-job.ts`, `apps/web/src/routes/demo/+page.svelte`

**Estimated scope:** Small

## Checkpoint A2: Segments and pace correction measured

- [x] Full results table for all three modes shown to the human before Task 6
- [x] If pace correction fails the normal or independent-phases criterion, report the numbers without further tuning and wait
- [x] Decision with human on pace correction and on starting Task 6: pace correction dropped, segments kept, Task 6 next

Figures (2026-11-16): mean ETA error as a share of run duration, averaged over 5 sets of 30 runs per mode on a fresh bar each, against a local API with a simulated clock (same SDK and job code as the demo). `PACE_DAMPING` = 0.5, chosen before measuring.

| Mode               | Naive | Crowdbar | + pace correction | + segments |
| ------------------ | ----- | -------- | ----------------- | ---------- |
| Normal             | 48.1% | 12.4%    | 15.5%             | n/a        |
| High variance      | 48.0% | 35.4%    | 22.0%             | 13.1%      |
| Independent phases | 48.7% | 24.5%    | 30.6%             | n/a        |

---

## Phase 2: Projects, bars and phases

## Task 6: Developer signs in and creates a project with a key

**Description:** Authentication uses Better Auth with its SvelteKit integration, on D1 through Drizzle (Better Auth has no direct D1 adapter). `packages/db` holds the Drizzle schema: Better Auth's tables plus projects. The dashboard has sign-in (GitHub and Google providers), a project list and a "new project" form. Creating a project generates a public key shown in the UI. On Workers the D1 binding only exists per request, so the auth instance is created per request in `hooks.server.ts`. Check current Better Auth, Drizzle and shadcn-svelte docs before installing.

**Acceptance criteria:**

- [x] (checked in the hook, so form actions are covered; verified locally and on the preview) A signed-out visitor is redirected to sign-in from any dashboard route
- [x] (db tests, seeded sessions against the local app, and real OAuth sign-in on the preview) A signed-in developer can create a project and sees it, with its key, after reload
- [x] (db tests, plus seeded sessions: 404 on another developer's project) A developer cannot see or open another developer's project

**Verification:**

- [x] Tests pass: `bun run --filter './apps/web' test` and `bun run --filter './packages/db' test`
- [x] Manual check: sign in with two accounts and confirm isolation (confirmed on the preview, 2026-11-17)

**Dependencies:** Task 1 (Checkpoint A passed)

**Files likely touched:**

- `packages/db/src/schema.ts`, `packages/db/migrations/0000_auth_projects.sql`
- `apps/web/src/lib/server/auth.ts`, `apps/web/src/hooks.server.ts`
- `apps/web/src/routes/(app)/projects/+page.svelte`, `+page.server.ts`

**Estimated scope:** Medium

## Task 7: Developer defines bars and ordered phases

**Description:** Schema for bars and phases. On a project page the developer can add a bar (name and slug), add phases to it, rename them and reorder them. Each bar has a "minimum runs before serving an estimate" setting, default 1.

**Acceptance criteria:**

- [x] (db tests and local end-to-end; slugs are 1 to 64 of `a-z 0-9 - _`, starting with a letter or digit) Bar slugs are unique within a project and phase slugs unique within a bar; duplicates show a form error
- [x] (db tests and local end-to-end; reorder is move up/down, rename changes the name but never the slug) Phase order and the bar's minimum-runs setting persist after reload
- [x] (`sdkSnippet` unit tests and local end-to-end) The bar page shows a copyable SDK snippet with the project key, bar slug and phase slugs filled in

**Verification:**

- [x] Tests pass: `bun run --filter './apps/web' test` (and `./packages/db`)
- [x] Manual check: create a bar with three phases, reorder, reload (confirmed on the preview, 2026-11-18)

**Dependencies:** Task 6

**Files likely touched:**

- `packages/db/src/schema.ts`, `packages/db/migrations/0001_bars_phases.sql`
- `apps/web/src/routes/(app)/projects/[id]/+page.svelte`, `+page.server.ts`
- `apps/web/src/routes/(app)/projects/[id]/bars/[bar]/+page.svelte`, `+page.server.ts`

**Estimated scope:** Medium

## Task 8: API accepts only valid keys, bars and phases

**Description:** The API Worker reads D1. `POST /v1/runs` and the estimate endpoint require a valid project key and a bar that belongs to that project; reported phases must match the bar's defined phases, and the estimate honours the bar's minimum-runs setting. The Durable Object is addressed by project and bar. The SDK takes the key in its constructor.

**Acceptance criteria:**

- [x] (`test/validation.test.ts`; rules in SPEC "Report a run": skipped phases are fine, undefined phases are ignored and listed in the `202`, `422` only when no phase is known or a counted duration is outside 0 ms to 7 days) Unknown key returns `401`; unknown bar returns `404`; phases that do not match the definition return `422`
- [x] (the Durable Object is addressed by bar id) Two projects with the same bar slug have fully separate estimates
- [x] (owner check on the `main` preview, 2026-11-26, local and shared modes; the demo reads the key from `VITE_CROWDBAR_KEY`) The demo page works with a real project created in the dashboard

**Verification:**

- [x] Tests pass: `bun run --filter './apps/api' test` and `bun run --filter './packages/sdk' test`
- [x] Manual check: run the demo against a dashboard-created project

**Dependencies:** Task 2, Task 7

**Files likely touched:**

- `apps/api/src/middleware/project-key.ts`
- `apps/api/src/routes/runs.ts`, `apps/api/src/routes/estimate.ts`
- `packages/sdk/src/client.ts`
- `apps/api/test/validation.test.ts`

**Estimated scope:** Medium

## Task 9: Dashboard shows per-phase stats for a bar

**Description:** The bar page shows, per phase, sample count, p50 and p90, and whether the minimum sample count has been reached. The dashboard reads this from the bar's Durable Object over RPC to the API Worker's `Stats` entrypoint, through a service binding. Previews have no such binding (it would reach production), so there the page says stats are unavailable; the manual check runs locally.

**Acceptance criteria:**

- [x] Stats match what the public estimate endpoint returns for the same bar
- [x] A bar with no runs shows an empty state with the SDK snippet, not zeros; a bar below its minimum-runs setting shows how many runs are still needed
- [x] Stats are only visible to the project's owner
- [x] Per-segment stats: each segment is listed with its run count, p50 and p90 per phase, and whether it is served directly or falls back to the global estimate

**Verification:**

- [x] Tests pass: `bun run --filter './apps/web' test`
- [x] Manual check (local, API under `wrangler dev` and web under `vite dev`): run the demo, refresh the bar page, compare figures
- [x] On the `main` preview the bar page shows that stats are unavailable, and nothing else breaks

**Dependencies:** Task 8

**Files likely touched:**

- `apps/api/src/index.ts`, `apps/api/src/bar-object.ts`, `apps/web/wrangler.jsonc`
- `apps/web/src/routes/(app)/projects/[project]/bars/[bar]/+page.server.ts`, `+page.svelte`

**Estimated scope:** Small

## Task 9b: Automatic deployment from GitHub

**Description:** GitHub Actions deploys both Workers after lint, typecheck, test and build pass in the same workflow (not Cloudflare's dashboard Git integration). Three environments only: local, the `main` preview (acting as staging) and production; there is no separate staging environment (owner decision, 2026-11-20). Every push to `main` applies pending D1 migrations to `crowdbar-preview`, then runs `wrangler preview` for the API Worker, then the web Worker, with the preview name pinned to `main` so the URLs stay `main-crowdbar-api.nifle.workers.dev` and `main-crowdbar-web.nifle.workers.dev` (where the OAuth callbacks are registered). The same workflow has a manual `workflow_dispatch` trigger to redeploy the preview without a commit, and the local `deploy:preview` scripts keep working. Production runs migrations then `wrangler deploy` (the top level of each `wrangler.jsonc` is production) on a manual `workflow_dispatch` with target `production`, gated by a GitHub `production` environment with the owner as required reviewer, at `api.crowdbar.dev` and `crowdbar.dev`; production never deploys from a laptop. Pull requests run the checks only and never deploy. Deploys use `cloudflare/wrangler-action@v4` with `packageManager: bun`.

**Acceptance criteria:**

- [x] A push to `main` with a failing check deploys nothing (real failure on 2026-12-09, commit 659a268: build failed, `preview` and `production` skipped)
- [x] (run 45820698813) A push to `main` with passing checks updates the `main` preview, and `curl https://main-crowdbar-api.nifle.workers.dev/v1/health` returns `200`
- [x] (run 45815190471, 2026-11-26) The preview can be redeployed from the GitHub Actions tab without a commit
- [x] (run 45821301441, rejected by the owner) Production cannot deploy without the owner's approval in GitHub

**Verification:**

- [x] Observed a real failure (2026-12-09, commit 659a268) and confirmed the deploy jobs were skipped
- [x] After a green push, the preview health returns `200` and sign-in works on `main-crowdbar-web.nifle.workers.dev`
- [x] Run the preview workflow manually and confirm it redeploys
- [x] Trigger the production workflow and confirm it waits for approval

**Dependencies:** Task 8. Owner setup first: Cloudflare API token, GitHub secrets and the `production` environment, production OAuth apps and callbacks, production D1 database.

**Files likely touched:**

- `.github/workflows/ci.yml` (checks, then preview deploy on push to `main` or manual run, production on manual run with approval)
- `apps/api/wrangler.jsonc`, `apps/web/wrangler.jsonc` (production D1 id and custom domains at the top level)

**Estimated scope:** Medium

## Checkpoint B: End-to-end with a real project

- [x] All tests pass, all packages build
- [x] Full flow works locally: sign in → project → bar and phases → SDK reports → stats appear → next run shows an accurate bar (stats need the service binding, which previews do not have)
- [x] Review with human before proceeding

---

## Phase 3: Quality and hardening

## Task 11: Edge caching of estimates

**Description:** Estimate responses are cached at the edge with a short TTL and proper cache headers, so most reads never reach the Durable Object. The SDK respects the same TTL for its local cache.

**Acceptance criteria:**

- [x] A second estimate request within the TTL is served from cache (verified by a response header)
- [x] A new estimate becomes visible no later than the TTL after the runs that changed it
- [x] Responses for different keys, bars and segments never share a cache entry

**Verification:**

- [x] Tests pass: `bun run --filter './apps/api' test`
- [x] Manual check: inspect headers on two consecutive requests to the preview deployment

**Dependencies:** Task 8

**Files likely touched:**

- `apps/api/src/routes/estimate.ts`
- `packages/sdk/src/client.ts`
- `apps/api/test/cache.test.ts`

**Estimated scope:** Small

## Task 12: Abuse protection on ingestion

**Description:** Rate-limit `POST /v1/runs` per key and per client. Reject durations outside 0 ms to 7 days (0 stays allowed: an instant or skipped phase is legitimate; done with run validation). Limits are counted in each bar's Durable Object, in memory, over fixed one-minute windows: 1,000 runs per bar and 30 per client of the bar, where a client is a SHA-256 of its IP and the project, never written anywhere. (Cloudflare's rate limiting binding was tried first and never limited anything on the preview, 2026-12-08.) Let a project set an allowed-origins list in the dashboard, enforced by the API. No IP addresses are stored.

**Acceptance criteria:**

- [x] Exceeding the rate limit returns `429` and the run is not counted
- [x] Out-of-bounds durations return `422` and do not alter the histogram
- [x] With an origin allow-list set, a request from another origin is rejected

**Verification:**

- [x] Tests pass: `bun run --filter './apps/api' test`
- [x] Manual check: flood the preview endpoint with a loop and confirm `429`

**Dependencies:** Task 8

**Files likely touched:**

- `apps/api/src/middleware/rate-limit.ts`, `apps/api/src/middleware/origin.ts`
- `apps/api/src/routes/runs.ts`
- `packages/db/migrations/0003_allowed_origins.sql`
- `apps/web/src/routes/(app)/projects/[project]/settings/+page.svelte`, `+page.server.ts`

**Estimated scope:** Medium

## Task 13: Project can restrict who reads its estimates

**Description:** Each project gets a secret key for server-side use, alongside its public key. A project setting "Restrict estimates" makes the estimate endpoint require the secret key; the public key can then still report runs but not read estimates. The dashboard explains the consequence: with the restriction on, browser and mobile apps must fetch estimates through the developer's own backend. The secret key is created on demand from the project page (so existing projects get one too), shown once, stored as a SHA-256 hash, and can be rotated. Restricting needs a secret key first.

**Acceptance criteria:**

- [x] With the restriction on, an estimate request with the public key returns `403`, and the same request with the secret key returns the estimate; reporting runs with the public key still works
- [x] With the restriction off (the default), behaviour is unchanged from Task 8
- [x] A restricted estimate is never served from the edge cache to a request that lacks the secret key; rotating the secret key invalidates the old one immediately

**Verification:**

- [x] Tests pass: `bun run --filter './apps/api' test` and `bun run --filter './apps/web' test`
- [x] Manual check: toggle the setting on the preview and call the estimate endpoint with each key

**Dependencies:** Task 8, Task 11

**Files likely touched:**

- `packages/db/src/schema.ts`, `packages/db/migrations/0004_secret_key_restrict.sql`
- `apps/api/src/middleware/project-key.ts`, `apps/api/src/routes/estimate.ts`
- `apps/web/src/routes/(app)/projects/[project]/settings/+page.svelte`, `+page.server.ts`

**Estimated scope:** Medium

## Checkpoint C: Safe to expose publicly

- [x] All tests pass, all packages build
- [x] Flooding and garbage-data attempts against the preview do not move estimates
  - Accepted with a reservation (owner, 2026-12-09): garbage data and runs over the limits are rejected (checked on the preview), but runs under the limits (30 a minute per client) still count, so a patient abuser can slowly shift an estimate. Public keys make full prevention impossible; allowed origins and server-side reporting with the secret key are the strong protections. Ageing or outlier rejection would change the estimate maths and needs real abuse cases first.
- [x] Review with human before proceeding

---

## Phase 4: Launch

## Task 14: Project deletion and privacy page

**Description:** A developer can delete a bar or a whole project; this removes its D1 rows and the stored histograms (wiped first, over the `Stats` entrypoint's `deleteBar`). Previews have no service binding, so there only the D1 rows go and the orphaned histograms stay, unreachable since bar ids are never reused. A privacy page states what is collected (durations, segment labels) and what is not (IP addresses, user identifiers).

**Acceptance criteria:**

- [x] After deleting a project, its key returns `401` and its Durable Object storage is empty
- [x] Deletion requires typing the project name to confirm
- [x] A developer can delete their own account from the Account page (owner request, 2026-12-09), confirmed by typing their email: every bar's histograms are wiped, then the user row, with projects, sessions and sign-in links by cascade
- [x] The privacy page matches actual behaviour (checked against API logging configuration)

**Verification:**

- [x] Tests pass: `bun run test`
- [x] Manual check: delete a project on the preview and call the API with its old key

**Dependencies:** Task 9

**Files likely touched:**

- `apps/web/src/routes/(app)/projects/[project]/settings/+page.server.ts`
- `apps/api/src/bar-object.ts`, `apps/api/src/routes/internal-delete.ts`
- `apps/web/src/routes/privacy/+page.svelte`

**Estimated scope:** Medium

## Task 15: Python SDK that reports phases and reads estimates

**Description:** A headless Python library in `packages/sdk-python`, MIT licensed, published to PyPI as `crowdbar`, for server-side jobs, scripts and CLIs. It mirrors the TypeScript SDK's behaviour with context managers (`with crowdbar.run("bar") as run:` and `with run.phase("decode"):`), exposes progress and remaining time, and accepts either a public or a secret key. No runtime dependencies (standard library only), Python 3.10 or later. A job that raises inside `with crowdbar.run(...)` reports nothing, since its timings would skew the estimate; the error still reaches the caller. Shared contract cases live in `fixtures/sdk-contract.json`. Tooling is uv, pytest and ruff, with its own CI job; it is not part of the Bun workspace.

**Acceptance criteria:**

- [x] A complete run produces exactly one `POST /v1/runs` with a duration for every phase, sent from a background thread
- [x] With the API unreachable or slow, the library raises nothing into the host code and adds no more than a short bounded delay at exit
- [x] The same contract test cases pass against the TypeScript and Python SDKs (shared JSON fixtures)
- [x] Like the TypeScript SDK, it logs one warning per bar when a `202` response lists `ignored` phases

**Verification:**

- [x] Tests pass: `uv run pytest` in `packages/sdk-python`
- [x] Build succeeds: `uv build` produces a wheel that installs in a clean virtual environment
- [x] Manual check: run a sample script against the preview API and see the run counted (2026-12-09: samples 43 → 44 on `demo-normal`; the preview dashboard has no stats, so checked on the estimate). It found that Cloudflare rejects urllib's default User-Agent with error 1010, so the SDK now sends `crowdbar-python/<version>`

**Dependencies:** Task 8, Task 13

**Files likely touched:**

- `packages/sdk-python/pyproject.toml`, `packages/sdk-python/LICENSE`
- `packages/sdk-python/src/crowdbar/client.py`, `packages/sdk-python/src/crowdbar/progress.py`
- `packages/sdk-python/tests/test_client.py`
- `.github/workflows/ci.yml`

**Estimated scope:** Medium

## Task 16: Landing page, quickstart docs and package publishing

**Description:** A landing page with the live demo from Task 5, a quickstart in TypeScript and Python (create project, install SDK, five lines of code), an API reference for the two public endpoints, the TypeScript SDK published to npm as `crowdbar` and the Python SDK published to PyPI as `crowdbar`.

**Acceptance criteria:**

- [x] Following the quickstart from a clean directory produces a working bar against production
- [x] `bun add crowdbar` in a fresh project installs the TypeScript SDK from the npm registry with types, and `uv add crowdbar` installs the Python SDK from PyPI
- [x] Production is live on `crowdbar.dev` (site and dashboard) and `api.crowdbar.dev` (API)
- [x] The quickstart explains segments and tells developers to pass one whenever they know a factor that makes runs slower (device class, file size bucket, region), citing the demo's high-variance figures: 35% mean ETA error without a segment, 13% with one

Checked on 2026-12-09 from fresh directories: `bun add crowdbar` and `uv add crowdbar` installed 0.1.1 from the registries (types check under `tsc`), and both quickstart snippets read a ready estimate from `api.crowdbar.dev` with the production demo key. Reporting against production was shown by the demo's runs. One TypeScript read gave `ready: false` once, on a cold first request (likely the 3 s timeout), then five out of five were ready.

**Verification:**

- [x] Build succeeds: `bun run build`
- [x] Manual check: a person who has not seen the project follows the quickstart unaided
      Done on 2026-12-09 by a fresh agent with no project context, from `crowdbar.dev/docs` only (given a key instead of signing in). Both SDKs worked; its doc findings are fixed in `42e7b71`. The full SDK reference it asked for is left for after launch.

**Dependencies:** Checkpoint C, Task 14, Task 15

**Files likely touched:**

- `apps/web/src/routes/+page.svelte`, `apps/web/src/routes/docs/+page.svelte`
- `packages/sdk/package.json`, `packages/sdk/README.md`, `packages/sdk-python/README.md`
- `apps/api/wrangler.jsonc`, `apps/web/wrangler.jsonc`

**Estimated scope:** Medium

## Checkpoint D: Launch ready

- [x] All acceptance criteria met across tasks (except Task 10b's, closed when it was dropped)
- [x] Open questions in `tasks/plan.md` all answered
- [x] Final review with human (accepted 2026-12-09)

## Phase 5: Look and usability

The site works but is unstyled: no shared navigation, no logo (the favicon is still Svelte's), code blocks overflow on `/docs`, keys and snippets cannot be copied in one click, and the dashboard is one long column of forms. shadcn-svelte is the decided component library (`SPEC.md`) but was never installed. No task in this phase changes server actions, the database, the API or the SDKs.

Commands for every task: `bun run --filter './apps/web' test`, `bun run --filter './apps/web' typecheck`, `bun run lint`, `bun run --filter './apps/web' build`, and `bun run --filter './apps/web' screenshots` (from Task 17) for the visual check.

## Task 17: Screenshots of every page, locally

**Description:** A script that starts the web app locally, signs in a local-only test user, and saves screenshots of every page (landing, docs, privacy, sign-in, projects, a project, a bar, account) at 1280 px and 390 px, using the system's headless Chromium (after the hero animation has settled). It is the visual check for every later task and the material for the owner's reviews.

**Acceptance criteria:**

- [x] One command writes all 16 screenshots (8 pages × 2 widths) into a gitignored folder
- [x] Dashboard pages are captured signed in, with a seeded project, bar and runs, using the local D1 only (no OAuth, nothing sent to Cloudflare)
- [x] The test user and session exist only in the local database; the script refuses to run against a remote one

**Verification:**

- [x] The script runs from a clean checkout after `db:migrate:local`
- [x] Manual check: the screenshots match the current site

Done on 2026-12-15: `bun run screenshots` (`scripts/screenshots.ts`, at the repo root because it uses Node APIs). It mints a Better Auth session cookie for a seeded local user, so no OAuth, and checks every dashboard page did not redirect to sign-in.

**Dependencies:** None

**Files likely touched:**

- `apps/web/scripts/screenshots.ts` (new), `apps/web/package.json`, `.gitignore`

**Estimated scope:** Small

## Task 18: Design foundation

**Description:** Install shadcn-svelte (current docs first: this app has no `svelte.config.js` and uses `#lib` imports), set a futuristic dark theme (near-black background, the owner's palette, with blue-to-lime gradients and soft glows, frosted-glass cards, a self-hosted geometric display font with system fonts for body text), draw a Crowdbar logo (a glowing segmented progress bar) used in the header and as the favicon, and put one shared header (Docs, Demo, Sign in or Projects and account) and footer on every page, public and dashboard.

**Acceptance criteria:**

- [x] shadcn-svelte installed and its Button used in the header; the app still builds and every existing page works
- [x] One dark theme everywhere, with WCAG AA contrast for text and controls (glows and gradients never carry text contrast)
- [x] The Crowdbar logo is in the header and is the favicon; no Svelte logo left
- [x] The same header and footer on all pages, with the current section marked (`aria-current`)

**Verification:**

- [x] Tests, typecheck, lint and build pass
- [x] Manual check: screenshots of every page at both widths

Done on 2026-12-15. The shadcn-svelte CLI accepted the `#lib` aliases through flags (no `svelte.config.js` needed) but its prompts need a terminal. Contrast measured: text 6.8:1 to 18:1; form field borders raised to 3:1. Existing pages only had their light-theme colours swapped for theme tokens; their layout is Tasks 19 to 22.

**Dependencies:** Task 17

**Files likely touched:**

- `apps/web/components.json`, `apps/web/src/routes/layout.css`, `apps/web/src/routes/+layout.svelte`, `apps/web/src/routes/(app)/+layout.svelte`, `apps/web/src/lib/Header.svelte` (new), `apps/web/src/lib/assets/` (logo, favicon); generated `src/lib/components/ui/*` not counted

**Estimated scope:** Medium

## Task 19: 3D hero

**Description:** The first thing a visitor sees: a real-time 3D scene (Three.js through Threlte; current docs first) where the crowd's runs stream in as points of light and converge into a glass progress bar split into its phases, which then fills smoothly with an accurate countdown, next to a naive bar that stalls and jumps. Over it, one line saying what Crowdbar is, a live proof figure: the naive bar's and Crowdbar's mean ETA error, computed in the browser by scoring a batch of simulated demo jobs against the current estimates of the production demo bars (the demo's own maths), shown with the number of runs behind those estimates and the two calls to action (Quickstart, Sign in). The scene is decoration on top of a page that already works without it.

**Acceptance criteria:**

- [x] The proof figure is computed from the live estimates, never hard-coded; while it loads, or if the API is unreachable, the hero shows no number rather than a stale one
- [x] The headline, proof figure and calls to action are plain HTML, visible and usable before the 3D code loads; the scene's code is loaded separately after first paint
- [x] With reduced motion, without WebGL, or if the scene fails, a still image of it shows instead, with no error
- [x] The scene pauses when off-screen or in a background tab, and runs smoothly on a phone (a lower-detail version at 390 px)
- [x] Lighthouse mobile performance score of 90 or more on the landing page

**Verification:**

- [x] Tests, typecheck, lint and build pass
- [x] Manual check: screenshots; the scene in a real browser on desktop and phone; Lighthouse run locally

Done on 2026-12-15 with plain three.js rather than Threlte (one dependency fewer), loaded by dynamic import after first paint (132 kB gzipped, never in the initial bundle). The still version is drawn in CSS rather than an image. Lighthouse mobile performance on a local production build: 100 (FCP and LCP 0.8 s, TBT 70 ms, CLS 0.001). Live figure checked against production: 49% → 12% from 20 runs. `scoreOffline` replays simulated jobs through the SDK's own `Run` on a fake clock, since `computeProgress` is not a public SDK export. Owner feedback the same day: each loop now runs a new demo job (random mode) through the SDK's `Run` against a fixed estimate, never calling `finish()`, and the finish shows a flash, a ring burst and the streams fading out before the next job.

**Dependencies:** Task 18

**Files likely touched:**

- `apps/web/src/routes/+page.svelte`, `apps/web/src/lib/hero/Hero.svelte` and `Scene.svelte` (new), `apps/web/src/lib/assets/hero-still.webp` (new), `apps/web/package.json`

**Estimated scope:** Medium (the highest-risk task in this phase)

## Task 19b: Landing sections and demo

**Description:** Below the hero: a three-step "how it works" (report phases, Crowdbar learns from every run, the next bar is accurate) as glass cards, the two SDK one-liners, then the demo restyled as a glass panel with its controls grouped, the two bars side by side and the mean error as the headline figure.

**Acceptance criteria:**

- [x] The demo fits a 390 px screen with no horizontal scrolling, and its controls are labelled groups
- [x] The demo behaves exactly as before (`simulated-job` and `local-api` tests pass)
- [x] Every section reads in order without the hero (keyboard and screen reader)

**Verification:**

- [x] Tests, typecheck, lint and build pass
- [x] Manual check: screenshots, plus one run of the demo in each mode locally

Done on 2026-12-15: ten runs in each mode on a 390 px phone with no sideways scrolling and no page errors; the choices are radio cards (native inputs, grouped in fieldsets with legends); sections follow the hero in heading order (h1, then h2 sections).

**Dependencies:** Task 19

**Files likely touched:**

- `apps/web/src/routes/+page.svelte`, `apps/web/src/lib/Demo.svelte`, `apps/web/src/routes/demo/+page.svelte`

**Estimated scope:** Medium

## Checkpoint E1: Look approved

- [x] Owner reviews Tasks 18 to 19b (theme, logo, header, the hero in a real browser, landing) before the same look spreads to the docs and dashboard
- [x] Tests, typecheck, lint and build pass

Passed on 2026-12-15 after the owner's changes: the orange became rose, an unslop pass (see `tasks/plan.md`), install commands per package manager with copy buttons in their own section, the demo only on `/demo`; then "keep going".

## Task 20: Docs

**Description:** The quickstart restyled, with the hard-coded "35% → 13%" segment figure replaced by a pointer to the live result on the landing page and demo: a table of contents (a sidebar on desktop, a list at the top on mobile), TypeScript and Python samples in tabs, a copy button on every code block (a small shared component reused by the dashboard), code that scrolls inside its box, and links to the npm and PyPI packages. The privacy page gets the same typography.

**Acceptance criteria:**

- [x] No code block or table makes the page scroll sideways at 390 px
- [x] Every code block has a copy button that copies exactly the code shown, and says it copied
- [x] Choosing Python or TypeScript in one tab group switches them all on the page

**Verification:**

- [x] Tests, typecheck, lint and build pass
- [x] Manual check: screenshots; paste each copied sample and compare

Done on 2026-12-15: a browser script at 390 px and 1440 px clicked every copy button on `/docs` and compared the clipboard with the block shown (all equal, each says Copied), switched to Python, followed the table of contents; no sideways scrolling on `/docs`, `/privacy` or `/`, no page errors. Shared pieces: `#lib/CopyButton.svelte`, `#lib/CodeBlock.svelte` (code, copy button, a header for a label or tabs) and `#lib/InstallPicker.svelte` (also on the landing page). The page has one tab group today; the language is page state, so any added group follows it. No unit test: no new logic outside markup.

**Dependencies:** Checkpoint E1

**Files likely touched:**

- `apps/web/src/routes/docs/+page.svelte`, `apps/web/src/routes/privacy/+page.svelte`, `apps/web/src/lib/CopyButton.svelte` (new)

**Estimated scope:** Medium

## Task 21: Projects list and project page

**Description:** Breadcrumbs (Projects › project › bar); the projects list as cards with a clear "new project" form and empty state; the project page split into tabs (Bars, Keys, Settings) with copy buttons on the keys, a notice after each save, errors next to their field, and project deletion in a separate danger zone opened through a dialog that still asks for the project's name.

**Acceptance criteria:**

- [x] Each key copies in one click; the secret key, shown once, has a copy button and a clear warning
- [x] Every save shows a short notice; every error shows next to the field it concerns
- [x] Deleting a project and rotating the secret key go through a dialog (no `confirm()`), and deletion still needs the typed name
- [x] Works without JavaScript as before (forms still post)

**Verification:**

- [x] Tests (including `auth-rules`), typecheck, lint and build pass
- [x] Manual check: screenshots, and each action run once locally (create bar, rotate key, origins, restrict, delete)

Done on 2026-12-16: a browser script ran every action on a fresh local project, once with JavaScript and once without: create project and bar (breadcrumb Projects › project › bar), copy the public key, create, copy and rotate the secret key, an invalid then a valid origin (error under the field, then Saved), restrict estimates (Saved), a wrong then the right name in the delete dialog; no native `confirm()`, no page errors, each post comes back on its own tab (`#lib/project-tab.ts`, tested). Dialogs are native `<dialog>` opened by invoker commands (`#lib/Dialog.svelte`), so they work without JavaScript in current browsers; inputs share the `field` utility. The rose became #ff8593 so error text reaches 4.7:1 on cards.

**Dependencies:** Task 20 (copy button)

**Files likely touched:**

- `apps/web/src/routes/(app)/projects/+page.svelte`, `apps/web/src/routes/(app)/projects/[id]/+page.svelte`, `apps/web/src/lib/Breadcrumbs.svelte` (new)

**Estimated scope:** Medium

## Task 22: Bar page and account

**Description:** The bar page with its SDK snippet in a copyable code block, phases as an ordered editable list, the stats as a readable table with the "runs needed" notice, and bar deletion in a dialog; the account page with account deletion in a dialog that still asks for the email.

**Acceptance criteria:**

- [x] The SDK snippet copies in one click and matches `sdkSnippet` (its test passes)
- [x] Stats read clearly at 390 px (table scrolls inside its box) and say how many runs are still needed
- [x] Bar and account deletion use a dialog; account deletion still needs the typed email
- [x] Works without JavaScript as before

**Verification:**

- [x] Tests, typecheck, lint and build pass
- [x] Manual check: screenshots, and each action run once locally (edit phases, delete bar, delete a test account)

Done on 2026-12-16: a browser script, with and without JavaScript, on a fresh bar: added three phases, moved one, renamed one (checked after a reload), saved minimum runs (Saved), compared the snippet shown and copied with `sdkSnippet` for the new phase order (equal), deleted the bar through its dialog, then deleted two throwaway local accounts (a wrong email first: the error shows inside the dialog; afterwards `/projects` sends to sign-in). No native `confirm()`, no page errors. Found and fixed on the way, older than this task: typing a bar or phase name wiped it as soon as its slug updated, because `value` bound to `form` was re-applied; those inputs now use `defaultValue`, and a failed no-JS post still brings back what was typed. The stats tables scroll inside their box; at 390 px they fit.

**Dependencies:** Task 21

**Files likely touched:**

- `apps/web/src/routes/(app)/projects/[id]/bars/[bar]/+page.svelte`, `apps/web/src/routes/(app)/account/+page.svelte`

**Estimated scope:** Medium

## Checkpoint E: Looks finished

- [x] All Phase 5 acceptance criteria met
- [x] Owner reviews the screenshots of every page, desktop and mobile
- [x] Deployed to production after the owner's approval

Passed on 2026-12-16: the owner reviewed every page and approved; production deployed by the CI workflow (run 49675569237, approved in the `production` environment). Checked after: every public page answers 200, `/projects` redirects to sign-in, the landing page shows the new sections and the live figure (49% → 11% from 20 runs) with no page errors.

## Phase 6: Easy for coding agents

## Task 23: Docs where agents look

**Description:** Coding agents learn a library from its types, its package README and `llms.txt`. Doc comments on every public export of both SDKs (shipped in the `.d.ts` and the Python package), full READMEs for both packages, and `crowdbar.dev/llms.txt` with the quickstart and API reference as plain text. The code samples live in one module used by `/docs` and `llms.txt`, and a test checks that both READMEs carry the same samples, so the four places cannot drift apart. Then a 0.1.3 release of both SDKs through the Publish SDKs workflow, with the owner's approval.

**Acceptance criteria:**

- [x] Every public export of both SDKs has a doc comment saying what it does and what happens on failure; the built `.d.ts` keeps them
- [x] Both READMEs cover install, the full example, failure behaviour, segments, keys and links to the docs
- [x] `https://crowdbar.dev/llms.txt` serves the quickstart and API reference as plain text, linked from `/docs`
- [x] A test fails if a README or `llms.txt` drifts from the samples shown on `/docs`

**Verification:**

- [x] Tests, typecheck, lint and build pass; `uv run pytest`
- [x] Manual check: the built `.d.ts` has the comments; `uv build` README renders; `llms.txt` served by the dev server

Done on 2026-12-19, released the same day (both SDKs 0.1.3 on npm and PyPI, site in production; `https://crowdbar.dev/llms.txt` answers 200, identical to the local build): doc comments on every public export (16 in the built `client.d.ts`, 9 in `progress.d.ts`; Python docstrings on `Crowdbar`, `run`, `Run`, `phase`, `finish`, `ready`, `progress`); both READMEs rewritten (the sdist carries 2,719 characters of Markdown); `/llms.txt` prerendered from `#lib/docs-samples.ts` and linked from `/docs`. `test/docs-samples.test.ts` fails on a one-word change to a README sample (tried). The 0.1.3 release goes through the Publish SDKs workflow once the owner approves.

**Dependencies:** Checkpoint E

**Files likely touched:**

- `packages/sdk/src/*.ts`, `packages/sdk/README.md`, `packages/sdk-python/src/crowdbar/*.py`, `packages/sdk-python/README.md`, `apps/web/src/lib/docs-samples.ts` (new), `apps/web/src/routes/llms.txt/+server.ts` (new), `apps/web/src/routes/docs/+page.svelte`

**Estimated scope:** Medium

## Task 24: Fixes from the agent integration test

**Description:** A subagent with only `llms.txt` and the published 0.1.3 packages integrated Crowdbar in both languages on the first try (2026-12-19), and reported four gaps and one bug. Document the constructor options (`baseUrl`/`base_url`, `timeoutMs`/`timeout`), how to redraw from Python while a phase blocks, what happens when a script exits right after `finish()`, and that an `onProgress` timer keeps a script alive. Fix the Python bug: after a failed run, `run.progress` returned 1.0 (a full bar for a failed job).

**Acceptance criteria:**

- [x] After an exception inside `with crowdbar.run(...)`, `progress` and `remaining_ms` keep their values from before the failure (test first)
- [x] `llms.txt` and both READMEs cover the four gaps; the shared samples test still passes
- [x] Released as 0.1.4 (Python fix, npm README) and the site deployed, with the owner's approval

**Verification:**

- [x] Tests, typecheck, lint and build pass; `uv run pytest`

**Dependencies:** Task 23

**Files likely touched:**

- `packages/sdk-python/src/crowdbar/client.py`, `packages/sdk-python/tests/test_client.py`, both READMEs, `apps/web/src/lib/docs-samples.ts`

**Estimated scope:** Small

Done on 2026-12-19: both SDKs 0.1.4 on npm and PyPI, the site in production (`llms.txt` and `/docs` carry the options, the redraw example and the exit notes; `/privacy` gives contact@crowdbar.dev). The Python redraw example was run for real before release. On the way, CI caught that ruff formats Python code inside the README, so the shared sample follows PEP 8 blank lines.
