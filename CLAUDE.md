# Crowdbar

Crowdsourced progress bar timing API. Apps report how long each phase of a job took; the API returns expected durations so progress bars are accurate.

## Where things are

- `SPEC.md`: what we are building, the public API contract, boundaries. Read it first.
- `tasks/plan.md`: architecture decisions, risks, open questions.
- `tasks/todo.md`: ordered tasks with acceptance criteria. Work through them in order, one at a time, ticking boxes as they pass. Stop at each checkpoint for human review.

## Current state

Tasks 1 to 8 (6 is sign-in and projects, 7 is bars and phases, 8 is API checks on keys, bars and phases) and Task 10 (segments, pulled forward) are done. Task 9 (dashboard stats) and Task 11 (60 s edge cache on estimates, `Crowdbar-Cache: hit|miss`), and Task 12 (run rate limits counted in each bar's Durable Object, allowed origins per project) and Task 13 (secret key, shown once and stored hashed; "restrict estimates"), Task 14 (bar, project and account deletion, `/privacy`) Task 15 (Python SDK in `packages/sdk-python`, contract cases shared with the TypeScript SDK in `fixtures/sdk-contract.json`) and Task 16 (landing page with the demo, `/docs` quickstart, both SDKs on npm and PyPI, production live) are done; Checkpoint D passed on 2026-12-09. Stats come over RPC from the API's `Stats` entrypoint, so locally they need the API's `wrangler dev` running, and on previews the page says they are unavailable. Phase 5 (look and usability, Tasks 17 to 22) is done and in production; Checkpoint E passed on 2026-12-16. Task 23 (docs for coding agents: doc comments on both SDKs, full READMEs, `/llms.txt`, all fed by `#lib/docs-samples.ts` and checked by `test/docs-samples.test.ts`) is done and released as SDK 0.1.3; Task 24 (fixes from an agent integration test) is released as SDK 0.1.4. Task 9b (deploys from GitHub Actions) is done, including a real failing push that deployed nothing. Task 10b (SDK pace correction) was measured and dropped; see `tasks/plan.md`. Run the demo locally with `bun run --filter './apps/api' dev` (it shares the web app's local D1) and `VITE_CROWDBAR_API=http://localhost:8787/v1 VITE_CROWDBAR_KEY=<public key> bun run --filter './apps/web' dev`; the key's project needs bars `demo-normal`, `demo-high-variance` and `demo-independent`, each with phases `decode`, `encode`, `upload`. `apps/web/.env.local` (gitignored) can hold both variables.

Web: SvelteKit 3 configured in `apps/web/vite.config.ts` (no `svelte.config.js`), imports from `src/lib` use `#lib/<file>.js`. UI: one dark theme in `src/routes/layout.css` (no light mode; `dark:` always applies; quiet chrome after an unslop pass, see `tasks/plan.md`; `panel` and `field` utilities), shadcn-svelte components generated into `src/lib/components/ui` (excluded from Biome, never edited by hand; add more from `apps/web` with `bunx shadcn-svelte@latest add <name>`, which needs a terminal), the shared header in `#lib/Header.svelte`; shared pieces `#lib/CodeBlock.svelte`, `#lib/CopyButton.svelte`, `#lib/InstallPicker.svelte`, `#lib/Breadcrumbs.svelte` and `#lib/Dialog.svelte` (native `<dialog>` opened by invoker commands, so it works without JavaScript). Workspace packages export a `source` condition pointing at their TypeScript, which the web app resolves, so no prior build is needed.

Database: schema in `packages/db/src/schema.ts` (Better Auth tables come from `bunx auth@latest generate`). Both Workers bind it as `DB`; the API looks projects up by public key or by the SHA-256 of a secret key and addresses each bar's Durable Object by bar id. After a schema change run `bun run --filter './packages/db' generate`, then `bun run --filter './apps/web' db:migrate:local` and `bun run --filter './packages/db' migrate:preview`. The web app reads bindings with `import { env } from "cloudflare:workers"` (not `event.platform`). Secrets: names in `apps/web/wrangler.jsonc` `secrets.required`, values in `apps/web/.dev.vars` locally and in Preview secrets; sessions never store IP or user agent.

Preview deploys: `bunx wrangler preview` from `apps/api` (or `bun run --filter './apps/api' deploy:preview`); the `main` preview is at `https://main-crowdbar-api.nifle.workers.dev`. The web app: `bun run --filter './apps/web' deploy:preview`, at `https://main-crowdbar-web.nifle.workers.dev` (OAuth callbacks are registered for this URL only). GitHub Actions (`.github/workflows/ci.yml`) redeploys the `main` preview on every green push to `main` (or a manual run) and deploys production only on a manual run with target `production`, approved in the GitHub `production` environment. The top level of each `wrangler.jsonc` is production: never run `wrangler deploy` yourself.

`bun run screenshots` captures every page (desktop and phone) into `screenshots/` (gitignored), with a seeded local-only user, project and bar; it needs `apps/web/.dev.vars` and the local D1 migrated, and starts both dev servers itself.

Lint is Biome (`bun run lint`). Worker tests use `@cloudflare/vitest-plugin` (the successor to `@cloudflare/vitest-pool-workers`) with `exports` from `cloudflare:workers`.

## Rules

- Use **Bun** for everything: `bun install`, `bun add`, `bun run <script>`, `bunx`. Never npm, pnpm or yarn. Never bump SDK versions by hand: the _Publish SDKs_ workflow bumps, publishes, then commits and tags (`sdk-js-v…`, `sdk-py-v…`). One exception (owner decision, 2026-12-09): `npm publish` in `.github/workflows/publish.yml`, because only the npm CLI can publish with trusted publishing (no stored token, automatic provenance).
- Tests run on Vitest: `bun run test`. Do not use `bun test` (Bun's own runner cannot run the Cloudflare Workers test pool).
- Focused runs: `bun run --filter './apps/api' test`.
- Before installing or configuring Wrangler, the Workers Vitest pool, Better Auth, Drizzle or shadcn-svelte, check their current official docs. APIs in this area change often.
- The Python SDK (`packages/sdk-python`) is outside the Bun workspace and uses uv: `uv run pytest`, `uv build`.
- Licences: AGPL-3.0 for everything except the two SDKs, which are MIT. An SDK must never import from `packages/core` or `packages/db`.
- Worker code uses Web APIs only; no Bun-specific or Node-only APIs in `apps/` or `packages/core`.
- Do not change the public API contract in `SPEC.md` without asking.
- Never store IP addresses or end-user identifiers. Never commit secrets.
- Ask before any production deploy, DNS change or secret change.

## Layout

```
apps/api        Hono Worker (api.crowdbar.dev): public API, Durable Object per bar
apps/web        SvelteKit + Tailwind + shadcn-svelte (crowdbar.dev): site and dashboard
packages/core   Pure histogram and quantile maths
packages/db     Drizzle schema and D1 migrations (shared by both Workers)
packages/sdk    TypeScript SDK, published to npm as "crowdbar" (MIT, headless)
packages/sdk-python   Python SDK, published to PyPI as "crowdbar" (MIT, headless)
```

Repository: `github.com/crowdbar/crowdbar`.
