import { DurableObject } from "cloudflare:workers";
import { add, count, empty, type Histogram, quantile } from "@crowdbar/core";

export type PhaseDuration = { phase: string; ms: number };
export type PhaseEstimate = {
	phase: string;
	p50: number;
	p90: number;
	samples: number;
};
export type Estimate = {
	ready: boolean;
	// True when a segment was requested but the global estimate was served.
	fallback: boolean;
	phases: PhaseEstimate[];
};
export type BarStats = {
	phases: PhaseEstimate[];
	segments: { segment: string; phases: PhaseEstimate[]; served: boolean }[];
};

// Bounds storage per bar; runs with a new segment past this count towards the global histogram only.
export const MAX_SEGMENTS = 100;
// Runs accepted per minute for the whole bar, and for one client of the bar.
export const BAR_RUNS_PER_MINUTE = 1000;
export const CLIENT_RUNS_PER_MINUTE = 30;

// One instance per bar. Keeps a histogram per phase, never raw runs.
export class BarObject extends DurableObject<Env> {
	// In memory only, so client hashes are never written; an eviction just resets the window.
	private window = { start: 0, total: 0, clients: new Map<string, number>() };

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.createTables();
	}

	private createTables() {
		this.ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS phase_histograms (
			phase TEXT PRIMARY KEY,
			position INTEGER NOT NULL,
			histogram TEXT NOT NULL
		)`);
		// The global histograms stay in phase_histograms; this table holds the per-segment ones.
		this.ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS segment_histograms (
			segment TEXT NOT NULL,
			phase TEXT NOT NULL,
			position INTEGER NOT NULL,
			histogram TEXT NOT NULL,
			PRIMARY KEY (segment, phase)
		)`);
	}

	private histograms(segment: string | null) {
		const sql = this.ctx.storage.sql;
		const rows =
			segment === null
				? sql.exec<{ phase: string; histogram: string }>(
						"SELECT phase, histogram FROM phase_histograms ORDER BY position",
					)
				: sql.exec<{ phase: string; histogram: string }>(
						"SELECT phase, histogram FROM segment_histograms WHERE segment = ? ORDER BY position",
						segment,
					);
		return rows.toArray().map(({ phase, histogram }) => ({
			phase,
			histogram: JSON.parse(histogram) as Histogram,
		}));
	}

	// Fixed one-minute windows; false means the run is over a limit and not counted.
	private admit(client: string | null) {
		const now = Date.now();
		if (now - this.window.start >= 60_000)
			this.window = { start: now, total: 0, clients: new Map() };
		const used = client === null ? 0 : (this.window.clients.get(client) ?? 0);
		if (
			this.window.total >= BAR_RUNS_PER_MINUTE ||
			used >= CLIENT_RUNS_PER_MINUTE
		)
			return false;
		this.window.total++;
		if (client !== null) this.window.clients.set(client, used + 1);
		return true;
	}

	// Synchronous SQL with no await in between, so a run is applied atomically.
	report(
		phases: PhaseDuration[],
		segment: string | null = null,
		client: string | null = null,
	): boolean {
		if (!this.admit(client)) return false;
		const sql = this.ctx.storage.sql;
		const global = this.merged(null, phases);
		for (const { phase, histogram } of global) {
			sql.exec(
				`INSERT INTO phase_histograms (phase, position, histogram)
				VALUES (?, (SELECT COUNT(*) FROM phase_histograms), ?)
				ON CONFLICT (phase) DO UPDATE SET histogram = excluded.histogram`,
				phase,
				histogram,
			);
		}
		if (segment === null || !this.acceptsSegment(segment)) return true;
		for (const { phase, histogram } of this.merged(segment, phases)) {
			sql.exec(
				`INSERT INTO segment_histograms (segment, phase, position, histogram)
				VALUES (?1, ?2, (SELECT COUNT(*) FROM segment_histograms WHERE segment = ?1), ?3)
				ON CONFLICT (segment, phase) DO UPDATE SET histogram = excluded.histogram`,
				segment,
				phase,
				histogram,
			);
		}
		return true;
	}

	// The stored histograms for these phases with the run's durations added, serialised.
	private merged(segment: string | null, phases: PhaseDuration[]) {
		const stored = new Map(
			this.histograms(segment).map(({ phase, histogram }) => [
				phase,
				histogram,
			]),
		);
		return phases.map(({ phase, ms }) => ({
			phase,
			histogram: JSON.stringify(add(stored.get(phase) ?? empty(), ms)),
		}));
	}

	private acceptsSegment(segment: string) {
		const { known, total } = this.ctx.storage.sql
			.exec<{ known: number; total: number }>(
				"SELECT COUNT(DISTINCT CASE WHEN segment = ? THEN segment END) AS known, COUNT(DISTINCT segment) AS total FROM segment_histograms",
				segment,
			)
			.one();
		return known > 0 || total < MAX_SEGMENTS;
	}

	estimate(segment: string | null = null, minSamples = 1): Estimate {
		if (segment !== null) {
			const own = this.estimateFrom(segment, minSamples);
			if (own.ready) return { ...own, fallback: false };
		}
		return {
			...this.estimateFrom(null, minSamples),
			fallback: segment !== null,
		};
	}

	private estimateFrom(segment: string | null, minSamples: number) {
		const phases = this.summaries(segment);
		const ready = isReady(phases, minSamples);
		return { ready, phases: ready ? phases : [] };
	}

	private summaries(segment: string | null): PhaseEstimate[] {
		return this.histograms(segment).map(({ phase, histogram }) => ({
			phase,
			p50: Math.round(quantile(histogram, 0.5)),
			p90: Math.round(quantile(histogram, 0.9)),
			samples: count(histogram),
		}));
	}

	// Erases every histogram, for a deleted bar (whose id is never reused); the empty tables stay.
	async wipe() {
		await this.ctx.storage.deleteAll();
		this.createTables();
	}

	// Everything the dashboard shows, ready or not; `served` says whether a segment gets its own estimate.
	stats(minSamples = 1): BarStats {
		const segments = this.ctx.storage.sql
			.exec<{ segment: string }>(
				"SELECT DISTINCT segment FROM segment_histograms ORDER BY segment",
			)
			.toArray()
			.map(({ segment }) => {
				const phases = this.summaries(segment);
				return { segment, phases, served: isReady(phases, minSamples) };
			});
		return { phases: this.summaries(null), segments };
	}
}

function isReady(phases: PhaseEstimate[], minSamples: number) {
	return phases.length > 0 && phases.every((p) => p.samples >= minSamples);
}
