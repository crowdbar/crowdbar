import {
	computeProgress,
	type EstimatePhase,
	type Progress,
} from "./progress.js";

/** Options for {@link Crowdbar}. */
export type CrowdbarOptions = {
	/**
	 * The project's public key (`cb_pub_…`) from https://crowdbar.dev/projects. It ships inside
	 * your app and is not a secret. A wrong key never throws: runs just get no estimate.
	 */
	key: string;
	/** The API base URL. Defaults to `https://api.crowdbar.dev/v1`. */
	baseUrl?: string;
	/** How long {@link Crowdbar.start} waits for an estimate before going on without one. Defaults to 3000. */
	timeoutMs?: number;
	/** The fetch implementation to use. Defaults to the global `fetch`. */
	// A plain signature, not typeof fetch, so wrappers type-check under Bun's types too.
	fetch?: (input: string, init?: RequestInit) => Promise<Response>;
	/** A millisecond clock, for tests. Defaults to `performance.now()`. */
	now?: () => number;
};

/** Options for {@link Crowdbar.start}. */
export type StartOptions = {
	/**
	 * What makes this run slower or faster, when your app knows it: a device class, a file size
	 * bucket, a region (1 to 64 characters, up to 100 per bar). Each segment gets its own estimate,
	 * falling back to the bar's overall one until it has enough runs. Never put personal data here.
	 */
	segment?: string;
};

const LISTENER_INTERVAL_MS = 100;
// Used when the API sends no max-age.
const DEFAULT_TTL_MS = 60_000;

/**
 * The Crowdbar client: reads estimates and reports runs. Create one per app and reuse it, so
 * estimates are cached (60 seconds). It never throws into your app.
 *
 * @example
 * const crowdbar = new Crowdbar({ key: "cb_pub_..." });
 * const run = await crowdbar.start("video-export");
 * run.onProgress(({ progress, remainingMs }) => draw(progress, remainingMs));
 * run.phase("decode"); // ...
 * run.phase("encode"); // ...
 * run.finish(); // only when the job succeeded
 */
export class Crowdbar {
	private readonly key: string;
	private readonly baseUrl: string;
	private readonly timeoutMs: number;
	private readonly fetch: NonNullable<CrowdbarOptions["fetch"]>;
	readonly now: () => number;
	// shortcut: in-memory only, lost on page reload; persist (e.g. localStorage) if cold starts matter.
	private readonly cache = new Map<
		string,
		{ phases: EstimatePhase[]; expires: number }
	>();
	private readonly warnedBars = new Set<string>();

	constructor(options: CrowdbarOptions) {
		this.key = options.key;
		this.baseUrl = (options.baseUrl ?? "https://api.crowdbar.dev/v1").replace(
			/\/$/,
			"",
		);
		this.timeoutMs = options.timeoutMs ?? 3000;
		this.fetch =
			options.fetch ?? ((input, init) => globalThis.fetch(input, init));
		this.now = options.now ?? (() => performance.now());
	}

	/**
	 * Starts a run of a bar, identified by the slug set in the dashboard. Waits at most
	 * `timeoutMs` (3 s by default) for the estimate. Never rejects: without an estimate (too few
	 * runs yet, a slow network, a wrong key or bar name) the run still works and reports, with
	 * `ready: false`. Call {@link Run.phase} as each phase begins, then {@link Run.finish}.
	 */
	async start(bar: string, options: StartOptions = {}): Promise<Run> {
		const cacheKey = JSON.stringify([bar, options.segment ?? null]);
		let cached = this.cache.get(cacheKey);
		if (!cached || cached.expires <= this.now()) {
			cached = await this.fetchEstimate(bar, options.segment);
			if (cached) this.cache.set(cacheKey, cached);
		}
		return new Run(this, bar, options.segment, cached?.phases ?? null);
	}

	private async fetchEstimate(bar: string, segment?: string) {
		try {
			const url = new URL(
				`${this.baseUrl}/bars/${encodeURIComponent(bar)}/estimate`,
			);
			if (segment !== undefined) url.searchParams.set("segment", segment);
			const res = await this.fetch(url.toString(), {
				headers: this.headers(),
				signal: AbortSignal.timeout(this.timeoutMs),
			});
			if (!res.ok) return undefined;
			const body = (await res.json()) as { ready?: unknown; phases?: unknown };
			if (body.ready !== true || !Array.isArray(body.phases)) return undefined;
			const phases = body.phases as EstimatePhase[];
			const valid = phases.every(
				(p) => typeof p.phase === "string" && Number.isFinite(p.p50),
			);
			if (!valid || phases.length === 0) return undefined;
			// Same lifetime as the API's edge cache, so a fresher copy would not exist anyway.
			const maxAge = /max-age=(\d+)/.exec(
				res.headers.get("Cache-Control") ?? "",
			);
			const ttl = maxAge ? Number(maxAge[1]) * 1000 : DEFAULT_TTL_MS;
			return { phases, expires: this.now() + ttl };
		} catch {
			return undefined;
		}
	}

	/** @internal Fire-and-forget; failures are dropped. */
	report(body: { bar: string; [field: string]: unknown }): void {
		try {
			this.fetch(`${this.baseUrl}/runs`, {
				method: "POST",
				headers: { ...this.headers(), "Content-Type": "application/json" },
				body: JSON.stringify(body),
				keepalive: true,
			})
				.then((res) => res.json() as Promise<{ ignored?: unknown } | null>)
				.then((response) => this.warnIgnored(body.bar, response?.ignored))
				.catch(() => {});
		} catch {}
	}

	// The API drops phases the bar does not define; one warning per bar keeps typos visible without spamming.
	private warnIgnored(bar: string, ignored: unknown) {
		if (!Array.isArray(ignored) || ignored.length === 0) return;
		if (this.warnedBars.has(bar)) return;
		this.warnedBars.add(bar);
		console.warn(
			`[crowdbar] Bar "${bar}" does not define the phases ${ignored.map((p) => JSON.stringify(p)).join(", ")}; they were not counted. Add them in the dashboard or fix the phase names.`,
		);
	}

	private headers(): Record<string, string> {
		return { Authorization: `Bearer ${this.key}` };
	}
}

/**
 * One execution of a bar's job, from {@link Crowdbar.start}. Mark phases with {@link Run.phase},
 * read progress with {@link Run.onProgress} or {@link Run.progress}, and call {@link Run.finish}
 * only when the job succeeded: a failed job must report nothing, so it does not skew the estimate.
 */
export class Run {
	private readonly durations = new Map<string, number>();
	private current?: { phase: string; startedAt: number };
	private finished = false;
	private last = 0;
	private readonly listeners = new Set<(p: Progress) => void>();
	private timer?: ReturnType<typeof setInterval>;

	constructor(
		private readonly client: Crowdbar,
		readonly bar: string,
		readonly segment: string | undefined,
		private readonly estimate: EstimatePhase[] | null,
	) {}

	/**
	 * Ends the current phase (if any) and starts this one. `name` is a phase slug defined on the
	 * bar; unknown ones are ignored by the API and logged once per bar. Does nothing after finish().
	 */
	phase(name: string): void {
		if (this.finished || this.current?.phase === name) return;
		this.endCurrent();
		this.current = { phase: name, startedAt: this.client.now() };
		this.emit();
	}

	/**
	 * Ends the current phase and sends the timings in the background (failures are dropped).
	 * Call it only when the job succeeded; for a failed job, skip it and stop the updates with the
	 * function {@link Run.onProgress} returned. Later calls do nothing.
	 */
	finish(): void {
		if (this.finished) return;
		this.endCurrent();
		this.finished = true;
		if (this.durations.size > 0) {
			this.client.report({
				bar: this.bar,
				...(this.segment !== undefined && { segment: this.segment }),
				phases: [...this.durations].map(([phase, ms]) => ({
					phase,
					ms: Math.round(ms),
				})),
			});
		}
		this.emit();
		clearInterval(this.timer);
	}

	/** The current progress and time left; the same value {@link Run.onProgress} sends. */
	progress(): Progress {
		if (!this.estimate)
			return {
				ready: false,
				progress: this.finished ? 1 : 0,
				remainingMs: null,
			};
		if (this.finished) return { ready: true, progress: 1, remainingMs: 0 };
		const p = computeProgress(
			this.estimate,
			new Set(this.durations.keys()),
			this.currentElapsed(),
		);
		// Progress never goes backwards, even if a later phase runs faster than expected.
		this.last = Math.max(this.last, p.progress);
		return { ...p, progress: this.last };
	}

	/**
	 * Calls `listener` on every phase change and every 100 ms until {@link Run.finish}. Returns a
	 * function that stops the updates; until then the timer keeps a script running. Errors thrown
	 * by the listener are swallowed.
	 */
	onProgress(listener: (p: Progress) => void): () => void {
		this.listeners.add(listener);
		if (!this.timer && !this.finished)
			this.timer = setInterval(() => this.emit(), LISTENER_INTERVAL_MS);
		return () => {
			this.listeners.delete(listener);
			if (this.listeners.size === 0) clearInterval(this.timer);
		};
	}

	private currentElapsed() {
		return (
			this.current && {
				phase: this.current.phase,
				ms: this.client.now() - this.current.startedAt,
			}
		);
	}

	private endCurrent() {
		const c = this.currentElapsed();
		if (c)
			this.durations.set(c.phase, (this.durations.get(c.phase) ?? 0) + c.ms);
		this.current = undefined;
	}

	private emit() {
		if (this.listeners.size === 0) return;
		const p = this.progress();
		for (const listener of this.listeners) {
			try {
				listener(p);
			} catch {}
		}
	}
}
