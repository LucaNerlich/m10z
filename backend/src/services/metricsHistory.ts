/**
 * Pure selection helpers for search-index metrics history.
 *
 * Extracted from `searchIndexBuilder.ts` so the date-range filtering and limit
 * normalization can be unit-tested without seeding the module-level history.
 */

export type MetricsHistoryEntry = {updatedAt: string};

const DEFAULT_METRICS_LIMIT = 30;
const MAX_METRICS_LIMIT = 1000;

/**
 * Filter metrics entries to an inclusive `[from, to]` `updatedAt` range and cap
 * the result to a normalized limit.
 *
 * - Entries with an unparseable `updatedAt` are dropped.
 * - Invalid `from`/`to` strings are ignored (treated as unbounded).
 * - `limit` defaults to 30, falls back to 30 when non-positive/non-finite, and
 *   is capped at `maxLimit` (default 1000).
 * - Order is preserved (callers store history most-recent-first).
 */
export function filterAndLimitMetrics<T extends MetricsHistoryEntry>(
    entries: readonly T[],
    options: {limit?: number; from?: string; to?: string; maxLimit?: number} = {},
): T[] {
    const maxLimit = options.maxLimit ?? MAX_METRICS_LIMIT;
    const fromTs = options.from ? Date.parse(options.from) : NaN;
    const toTs = options.to ? Date.parse(options.to) : NaN;

    let normalizedLimit = Number(options.limit ?? DEFAULT_METRICS_LIMIT);
    if (!Number.isFinite(normalizedLimit) || normalizedLimit <= 0) {
        normalizedLimit = DEFAULT_METRICS_LIMIT;
    }

    return entries
        .filter((entry) => {
            const ts = Date.parse(entry.updatedAt);
            // Comparisons with NaN bounds are false, which leaves that side unbounded.
            return !Number.isNaN(ts) && !(ts < fromTs) && !(ts > toTs);
        })
        .slice(0, Math.min(normalizedLimit, maxLimit));
}
