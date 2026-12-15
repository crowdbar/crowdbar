# Implementation Plan: Crowdbar

Status: draft 3 for review, 2026-11-16. No code has been written. The specification is in `SPEC.md`; task definitions are in `tasks/todo.md`.

## Overview

Crowdbar is a crowdsourced progress bar timing API. A developer creates a project, defines progress bars inside it, and gives each bar an ordered list of phases. Their app reports how long each phase really took through a small SDK; Crowdbar aggregates those timings and returns expected durations, so the next user sees an accurate progress bar and ETA.

## Decisions made by the owner

- **Auth:** Better Auth with its SvelteKit integration, with GitHub and Google sign-in.
- **Open source:** everything, in the `crowdbar` GitHub organisation. MIT for the SDKs, AGPL-3.0 for the server, dashboard and everything else.
- **SDKs:** headless (they give progress and remaining time; the developer draws the bar). TypeScript first, then Python.
- **Estimate visibility:** a project can restrict who reads its estimates.
- **Domain:** `crowdbar.dev` for the site and dashboard, `api.crowdbar.dev` for the API.
- **Minimum runs before serving an estimate:** configurable per bar in the dashboard, default 1.
- **Demo:** simulated job where each phase sleeps for a random time within a range.
- **Tooling:** Bun as package manager and script runner.

## Architecture Decisions

- **One repository, `crowdbar/crowdbar`, with Bun workspaces.** `apps/api`, `apps/web`, `packages/sdk`, `packages/core`, `packages/db`, plus `packages/sdk-python` outside the Bun workspace. The API contract, the SDKs and the dashboard change together, and one developer maintains all of them. The Python SDK stays in this repository so both SDKs run the same contract fixtures in one CI; it can move to its own repository if it gains separate contributors.
- **Licence boundary.** The root `LICENSE` is AGPL-3.0; `packages/sdk` and `packages/sdk-python` carry their own MIT `LICENSE`. The SDKs must not import from AGPL packages, or their MIT licence would be meaningless.
- **Restricting estimates uses a secret key, not obscurity.** A public key ships in client apps, so it cannot keep anything private. A project that restricts its estimates must read them server-side with its secret key and pass them to its own clients.
- **The API is its own Worker (Hono), separate from the dashboard.** A dashboard deploy must never break SDK traffic.
- **Dashboard is SvelteKit with Tailwind and shadcn-svelte, on Workers via the Cloudflare adapter.** It reads and writes config in D1 through its own binding; it does not proxy through the public API.
- **The dashboard reads bar stats over RPC to a named `Stats` entrypoint of the API Worker, through a service binding** (owner decision, 2026-12-07). No internal HTTP route and no shared secret. A service binding in a Preview always calls the deployed (production) Worker, so the web previews declare no such binding and the bar page says stats are unavailable there; stats are checked locally, where `vite dev` and `wrangler dev` reach each other through the dev registry. A separate staging environment was reconsidered on 2026-11-26 and dropped again on 2026-12-07 so as not to double Cloudflare free-plan usage.
- **Better Auth runs inside the SvelteKit app, on D1 through Drizzle.** Better Auth has no direct D1 adapter, and Drizzle also serves the rest of the schema. The auth instance is built per request, because Workers bindings only exist per request.
- **D1 holds config only** (auth tables, projects, bars, phases). Schema and migrations live in `packages/db` and are shared by both Workers.
- **Timings are never stored as raw events.** One Durable Object per bar holds a log-scale histogram per phase and per segment. Writes stay cheap and storage stays bounded.
- **No pace correction in the SDK (measured and dropped on 2026-11-16; do not retry without new evidence).** Task 10b scaled the remaining phases by a damped ratio of actual to estimated time so far (damping 0.5, chosen before measuring). Mean ETA error, 5 sets of 30 runs per mode:

  | Mode               | Naive | Crowdbar | + pace correction | + segments |
  | ------------------ | ----- | -------- | ----------------- | ---------- |
  | Normal             | 48.1% | 12.4%    | 15.5%             | n/a        |
  | High variance      | 48.0% | 35.4%    | 22.0%             | 13.1%      |
  | Independent phases | 48.7% | 24.5%    | 30.6%             | n/a        |

  It only helps when one hidden factor slows every phase, and segments fix that case better. When phases vary independently, a run's pace so far is noise, and scaling by it made estimates worse (+3.1 points in normal mode, +6.2 with independent phases). Segments are the remedy for context-dependent durations.

- **Ingestion is rate limited inside each bar's Durable Object** (owner decision, 2026-12-08): 1,000 runs a minute per bar and 30 per client of the bar, in memory over fixed one-minute windows. A client is a SHA-256 of its IP and the project id, kept only in that memory and never written, so no IP address is stored; without it, anyone holding a public key could use up a bar's whole budget. Every run already reaches the bar's Durable Object, so this costs no extra request, and it is exact and testable everywhere. Cloudflare's rate limiting binding was tried first: on the preview it never refused a request (80 calls against a limit of 30 a minute), and its docs say nothing about Previews or the Free plan. The allowed-origins list only stops other websites' browsers: requests without an `Origin` header always pass.
- **SDKs are published from `.github/workflows/publish.yml`, run by hand from `main`, with trusted publishing** (owner decision, 2026-12-09): no token is stored. PyPI through `uv publish`; npm through `npm publish`, the one exception to Bun-only, since `bun publish` supports neither trusted publishing nor provenance.
- **Aggregation maths is a pure package (`packages/core`)** with no Cloudflare dependency, so it is unit-testable and portable.
- **Estimates are cached at the edge** with a short TTL.
- **The SDK never blocks the host app.** Local cache, safe fallback, fire-and-forget reports.
- **Bun installs and runs scripts; Vitest runs tests.** The Workers Vitest pool is needed to test Durable Objects and D1, and it does not run under `bun test`. Wrangler itself runs fine when launched through Bun.

- **Deploys run from GitHub Actions, not Cloudflare's Git integration** (owner decision, 2026-11-18; staging dropped 2026-11-20). Three environments: local, the `main` preview acting as staging, and production. The preview deploys on every green push to `main`, on a manual run, or from a laptop with the `deploy:preview` scripts, always named `main` so OAuth callbacks keep matching. Production deploys only on a manual run approved in the GitHub `production` environment, never from a laptop; it is the top level of each `wrangler.jsonc`, with its own D1 database; previews are versions of the same Workers. Migrations run before the API deploys. Staging was dropped because it duplicated the `main` preview, which was already configured; the cost is that the production config path (top-level bindings, custom domains) is first exercised on the first production deploy.

## Dependency Graph

```
packages/core (histogram, quantiles)
    │
    └── apps/api: report run ──► Durable Object per bar ──► estimate
            │                                                  │
            │                                                  └── edge cache
            │
            ├── packages/sdk (report + estimate + local cache)
            │       │
            │       └── demo page (Crowdbar bar vs naive bar)
            │
            └── key and bar validation
                    │
packages/db (Drizzle, D1) ─┤
    │                      │
    └── apps/web: Better Auth sign-in ─► projects ─► bars and phases ─► stats view
```

The core loop (report → aggregate → estimate → SDK) has no dependency on auth, D1 or the dashboard. It is also the part that decides whether the product is worth building, so it goes first.

## Task List

### Phase 0: Foundation

- [x] Task 1: Monorepo scaffold with CI and a deployed health endpoint

### Phase 1: Core loop (highest risk, no auth, no dashboard)

- [x] Task 2: Report a run and read an estimate for one bar
- [x] Task 3: Histogram quantiles with a minimum-sample rule
- [x] Task 4: TypeScript SDK that reports phases and reads estimates
- [x] Task 5: Demo page comparing a Crowdbar bar with a naive bar

### Checkpoint A: Is the estimate good enough? (go / no-go)

Passed on 2026-11-16 with a reorder. Mean ETA error over 30 runs: normal mode naive 48%, Crowdbar 13% (go); high-variance mode naive 48%, Crowdbar 50% (the global estimate fails when a hidden factor drives durations).

### Phase 1b: Context (pulled forward)

- [x] Task 10: Segmented estimates with global fallback
- [ ] ~~Task 10b: Pace correction in the SDK~~ Closed, not done: measured and dropped (see Architecture Decisions)

### Checkpoint A2: Segments and pace correction measured, full table reviewed before Task 6

Passed on 2026-11-16: segments kept, pace correction dropped, Task 6 next.

### Phase 2: Projects, bars and phases

- [x] Task 6: Developer signs in and creates a project with a key
- [x] Task 7: Developer defines bars and ordered phases
- [x] Task 8: API accepts only valid keys, bars and phases
- [x] Task 9: Dashboard shows per-phase stats for a bar
- [x] Task 9b: Automatic deployment from GitHub (owner request: `main` preview on every push to `main` or on demand, production on manual approval)

### Checkpoint B: End-to-end with a real project

### Phase 3: Quality and hardening

- [x] Task 11: Edge caching of estimates
- [x] Task 12: Abuse protection on ingestion
- [x] Task 13: Project can restrict who reads its estimates

### Checkpoint C: Safe to expose publicly

### Phase 4: Launch

- [x] Task 14: Project deletion and privacy page
- [x] Task 15: Python SDK that reports phases and reads estimates
- [x] Task 16: Landing page, quickstart docs and package publishing

### Checkpoint D: Launch ready

### Phase 5: Look and usability

- [x] Task 17: Screenshots of every page, locally
- [x] Task 18: Design foundation (shadcn-svelte, theme, logo, shared header)
- [x] Task 19: 3D hero
- [x] Task 19b: Landing sections and demo

### Checkpoint E1: Look approved

- [ ] Task 20: Docs
- [ ] Task 21: Projects list and project page
- [ ] Task 22: Bar page and account

### Checkpoint E: Looks finished

## Phase 5 decisions

- **shadcn-svelte, as decided in `SPEC.md`,** installed only in Task 18 because the earlier tasks needed no shared components. Components are added one at a time as a page needs them.
- **Futuristic and dark only (owner, 2026-12-15):** "3D, futuristic, cool, instantly convincing". One dark theme, the owner's palette (coolors.co/3c91e6-342e37-a2d729-fafffd-fa824c: background #342e37, text #fafffd, lime actions, blue-to-lime glows, orange for danger), glass cards; no light theme, so one look to get right.
- **Unslop polish (owner, 2026-12-15):** a pass with the unslop skill (github.com/heydamir/unslop). Quiet chrome: no glows, gradient text, background washes, grid or frosted glass; raised surfaces with a 10% hairline, headings at weight 500, lime only on the primary action, the selection and Crowdbar's figures; time-left readouts in mono. The 3D hero and the live figure are the only rich moments. The orange became rose (#ff8593, lightened on 2026-12-16 to reach 4.7:1 on cards), because the orange was too close to Claude's.
- **3D only where it sells:** a real-time scene in the landing hero (plain three.js, loaded on demand), lazy-loaded over plain HTML that already works; docs and dashboard get the same palette and surfaces but no 3D, because they are for work.
- **Live proof, not a fixed number (owner, 2026-12-15):** the 35% → 13% figure came from few runs. The hero scores simulated demo jobs against the production demo bars' current estimates, so the figure grows more trustworthy as visitors run the demo; the docs stop quoting a fixed number.
- **Fonts:** self-hosted through Fontsource (no third-party font host): Space Grotesk for headings, Inter (shadcn-svelte's default) for body text.
- **Screenshots first (Task 17):** every later task and both checkpoints are judged on the same 16 captures (the hero also in a real browser), so the owner reviews pictures rather than code.
- **Look before spread (Checkpoint E1):** the theme and the landing page are approved before the docs and dashboard adopt them, so a change of taste costs one page, not five.
- **Progressive enhancement kept:** dialogs and notices sit on top of the existing form actions, which still work without JavaScript.

## Parallelisation

- Tasks 2 to 5 are sequential.
- After Checkpoint A, Tasks 10 and 10b ran first (owner decision), then Checkpoint A2, then Tasks 6 and 7.
- Tasks 11 and 12 are independent of each other; Task 13 needs Task 11.
- Tasks 14 and 15 are independent of each other.
- Task 8 needs both Task 2 and Task 7.
- Task 9b (deployment) needs Task 8 and owner setup on Cloudflare and GitHub; it is independent of Task 9.

## Risks and Mitigations

| Risk                                                                                               | Impact | Mitigation                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estimates are no better than a naive bar because durations depend on context                       | High   | Checkpoint A measures this before any dashboard work. Segments (Task 10) are the planned remedy; Task 10 pulled forward after Checkpoint A, SDK pace correction (Task 10b) was measured and dropped.  |
| With a minimum of 1 run, one bad or malicious first run sets the estimate                          | Medium | The response carries the sample count so the SDK and dashboard can show low confidence. Developers can raise the minimum per bar.                                                                     |
| Poisoned data from public keys                                                                     | High   | Task 12: bounds validation, rate limits, quantiles, optional origin allow-list per project.                                                                                                           |
| One Durable Object per bar becomes a hotspot for a very popular bar                                | Medium | Histogram updates are tiny. If needed, batch reports in the Worker or shard by segment. Not solved in v1.                                                                                             |
| Better Auth on Workers and D1 needs per-request setup and has had rough edges                      | Medium | Task 6 starts from the current official docs and a known SvelteKit + Drizzle + D1 template.                                                                                                           |
| Bun and Cloudflare tooling drift (Wrangler, Vitest pool config has changed between versions)       | Low    | Task 1 checks current docs; tests run on Vitest, not `bun test`.                                                                                                                                      |
| Google sign-in needs an OAuth consent screen, which Google may review before it works for everyone | Low    | Create the Google Cloud OAuth client early in Task 6; GitHub sign-in works meanwhile.                                                                                                                 |
| Cloudflare-specific storage creates lock-in                                                        | Medium | Maths in `packages/core`; storage access behind one small interface in `apps/api`.                                                                                                                    |
| shadcn-svelte's installer assumes `svelte.config.js` and `$lib`, which this app does not use       | Medium | Task 18 starts from its current docs and is first to touch the UI; if the installer fails, add the components by hand from its registry.                                                              |
| A 3D hero makes the landing page slow or breaks on weak phones and some browsers                   | High   | Task 19: the scene loads after first paint over working HTML, has a still-image fallback, a lower-detail phone version, pauses off-screen, and must keep Lighthouse mobile performance at 90 or more. |
| Dashboard screenshots need a signed-in session, but sign-in is OAuth only                          | Medium | Task 17 seeds a test user and session in the local D1 only and refuses to run against a remote database.                                                                                              |
| Restyling breaks a form action or its no-JavaScript path                                           | Medium | Server actions are untouched; each dashboard task runs every action once locally and keeps the forms posting without JavaScript.                                                                      |

## Open Questions

None blocking. All earlier questions were answered on 2026-11-16 and are recorded under "Decisions made by the owner".
