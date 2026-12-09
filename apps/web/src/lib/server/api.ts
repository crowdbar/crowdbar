import { env } from "cloudflare:workers";
import type { BarStats } from "#lib/bar-stats.js";

// The API's `Stats` entrypoint. Undefined in previews, whose service bindings would reach production.
// A function, because the build loads this module where `env` cannot be read.
export const api = () =>
	(
		env as unknown as {
			API?: {
				bar(id: string, minRuns: number): Promise<BarStats>;
				deleteBar(id: string): Promise<void>;
			};
		}
	).API;
