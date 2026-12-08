// shortcut: copy of `BarStats` in apps/api/src/bar-object.ts, kept in sync by hand; type the binding from the API (wrangler types with both configs) if it drifts.
export type PhaseStats = {
	phase: string;
	p50: number;
	p90: number;
	samples: number;
};
export type BarStats = {
	phases: PhaseStats[];
	segments: { segment: string; phases: PhaseStats[]; served: boolean }[];
};

export type PhaseRow = {
	name: string;
	samples: number;
	p50?: number;
	p90?: number;
};

// One row per defined phase, in the developer's order; phases removed from the bar are left out.
export function phaseRows(
	phases: { slug: string; name: string }[],
	stats: PhaseStats[],
): PhaseRow[] {
	return phases.map(({ slug, name }) => {
		const s = stats.find((x) => x.phase === slug);
		return s
			? { name, samples: s.samples, p50: s.p50, p90: s.p90 }
			: { name, samples: 0 };
	});
}

// Runs still needed before every phase reaches the minimum (0 once estimates are served).
export function runsNeeded(rows: PhaseRow[], minRuns: number) {
	return Math.max(0, ...rows.map((r) => minRuns - r.samples));
}

export function formatMs(ms: number | undefined) {
	if (ms === undefined) return "–";
	return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}
