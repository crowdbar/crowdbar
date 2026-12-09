import {
	computeProgress,
	type EstimatePhase,
	type Progress,
} from "./progress.js";

export type CrowdbarOptions = {
	// The project's public key from the dashboard; the API rejects requests without one.
	key: string;
	baseUrl?: string;
	// How long start() waits for an estimate before giving up.
	timeoutMs?: number;
	// A plain signature, not typeof fetch, so wrappers type-check under Bun's types too.
	fetch?: (input: string, init?: RequestInit) => Promise<Response>;
	now?: () => number;
};

export type StartOptions = { segment?: string };

const LISTENER_INTERVAL_MS = 100;
// Used when the API sends no max-age.
const DEFAULT_TTL_MS = 60_000;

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

	// Never rejects: without an estimate the run still works and reports, with ready: false.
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

	// Ends the current phase (if any) and starts this one.
	phase(name: string): void {
		if (this.finished || this.current?.phase === name) return;
		this.endCurrent();
		this.current = { phase: name, startedAt: this.client.now() };
		this.emit();
	}

	// Ends the current phase and sends the report. Later calls do nothing.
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

	// Called on every phase change and every 100 ms until finish(). Returns an unsubscribe function.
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
