/**
 * Soft-fail loaders for live Umami traffic on `/statistik` and `/statistik/reichweite`.
 *
 * Returns `null` when credentials are missing or Umami is unreachable so the
 * page can omit the traffic panel without failing the editorial snapshot.
 *
 * Only *successful* reads are cached. The cached callbacks deliberately let a
 * fetch failure throw: catching inside them would cache the `null` for
 * `CACHE_REVALIDATE_UMAMI` and blank the panel for every visitor until the
 * window expired. The outer `cache()` wrappers catch per request and remember
 * the failure per operation for `FAILURE_TTL_MS`, so a known-down Umami is not
 * retried by every request. Unconfigured deploys skip `unstable_cache` entirely
 * so adding secrets later is not stuck behind a cached null from build time.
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
// One memo per operation: a healthy traffic read must not clear a reach-detail
// failure (the pages are separate routes and hit different Umami endpoints).
let trafficFailureUntilMs = 0;
let reachDetailFailureUntilMs = 0;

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

    if (Date.now() < trafficFailureUntilMs) return null;

    try {
        const stats = await getCachedUmamiTrafficStats();
        trafficFailureUntilMs = 0;
        return stats;
    } catch (error) {
        trafficFailureUntilMs = Date.now() + FAILURE_TTL_MS;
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

    if (Date.now() < reachDetailFailureUntilMs) return null;

    try {
        const stats = await getCachedUmamiReachDetailStats();
        reachDetailFailureUntilMs = 0;
        return stats;
    } catch (error) {
        reachDetailFailureUntilMs = Date.now() + FAILURE_TTL_MS;
        console.warn('[umami-stats] Failed to load reach detail stats:', getErrorMessage(error));
        return null;
    }
});
