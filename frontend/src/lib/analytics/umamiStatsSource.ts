/**
 * Soft-fail loaders for live Umami traffic on `/statistik` and `/statistik/reichweite`.
 *
 * Returns `null` when credentials are missing or Umami is unreachable so the
 * page can omit the traffic panel without failing the editorial snapshot.
 *
 * Only *successful* reads are cached. The cached callbacks deliberately let a
 * fetch failure throw: catching inside them would cache the `null` for
 * `CACHE_REVALIDATE_UMAMI` and blank the panel for every visitor until the
 * window expired. The outer `cache()` wrappers catch per request instead, so the
 * next request retries. Unconfigured deploys skip `unstable_cache` entirely so
 * adding secrets later is not stuck behind a cached null from build time.
 */
import 'server-only';

import {cache} from 'react';
import {unstable_cache} from 'next/cache';

import {createUmamiStatsClient} from '@/src/lib/analytics/umamiStatsClient';
import {
    type UmamiReachDetailStats,
    type UmamiStatsConfig,
    type UmamiTrafficStats,
    readUmamiStatsConfig,
} from '@/src/lib/analytics/umamiStats';
import {CACHE_REVALIDATE_UMAMI} from '@/src/lib/cache/constants';
import {getErrorMessage} from '@/src/lib/errors';

/**
 * How long a failed upstream is remembered. Successful reads keep the full
 * `CACHE_REVALIDATE_UMAMI`; this only stops every request from retrying a
 * known-down Umami (10s login + 15s stats each). Short enough to recover.
 */
const FAILURE_TTL_MS = 30_000;
let failureUntilMs = 0;

/** Test hook: clear the process-wide failure memo. */
export function __resetUmamiFailureMemo(): void {
    failureUntilMs = 0;
}

function isFailing(): boolean {
    return Date.now() < failureUntilMs;
}

function markFailure(): void {
    failureUntilMs = Date.now() + FAILURE_TTL_MS;
}

function markSuccess(): void {
    failureUntilMs = 0;
}

function createLoggedClient() {
    return createUmamiStatsClient({
        log: {
            warn: (...args) => {
                console.warn(...args);
            },
        },
    });
}

async function fetchUmamiTrafficStats(config: UmamiStatsConfig): Promise<UmamiTrafficStats> {
    return createLoggedClient().getTrafficStats(config);
}

async function fetchUmamiReachDetailStats(config: UmamiStatsConfig): Promise<UmamiReachDetailStats> {
    return createLoggedClient().getReachDetailStats(config);
}

const getCachedUmamiTrafficStats = unstable_cache(
    async (): Promise<UmamiTrafficStats | null> => {
        const config = readUmamiStatsConfig();
        if (!config.ok) return null;
        // Deliberately un-caught: a transient failure must not be cached.
        return await fetchUmamiTrafficStats(config.value);
    },
    ['umami-traffic-stats'],
    {
        revalidate: CACHE_REVALIDATE_UMAMI,
    }
);

const getCachedUmamiReachDetailStats = unstable_cache(
    async (): Promise<UmamiReachDetailStats | null> => {
        const config = readUmamiStatsConfig();
        if (!config.ok) return null;
        // Deliberately un-caught: a transient failure must not be cached.
        return await fetchUmamiReachDetailStats(config.value);
    },
    ['umami-reach-detail-stats'],
    {
        revalidate: CACHE_REVALIDATE_UMAMI,
    }
);

/**
 * Per-request deduplicated Umami traffic stats (or `null` on soft-fail).
 */
export const getUmamiTrafficStats = cache(async (): Promise<UmamiTrafficStats | null> => {
    const config = readUmamiStatsConfig();
    if (!config.ok) {
        // Soft-fail without caching: secrets may be added after a cold deploy.
        return null;
    }

    if (isFailing()) return null;

    try {
        const stats = await getCachedUmamiTrafficStats();
        markSuccess();
        return stats;
    } catch (error) {
        markFailure();
        console.warn('[umami-stats] Failed to load traffic stats:', getErrorMessage(error));
        return null;
    }
});

/**
 * Multi-range article/podcast rankings for `/statistik/reichweite` (or `null` on soft-fail).
 */
export const getUmamiReachDetailStats = cache(async (): Promise<UmamiReachDetailStats | null> => {
    const config = readUmamiStatsConfig();
    if (!config.ok) {
        return null;
    }

    if (isFailing()) return null;

    try {
        const stats = await getCachedUmamiReachDetailStats();
        markSuccess();
        return stats;
    } catch (error) {
        markFailure();
        console.warn('[umami-stats] Failed to load reach detail stats:', getErrorMessage(error));
        return null;
    }
});
