import {useEffect, useState} from 'react';
import useSWR from 'swr';
import {
    normalizeSearchQuery,
    SEARCH_MIN_QUERY_LENGTH,
} from '@/src/lib/search/searchStatus';
import {type SearchResult} from '@/src/lib/search/types';
import {fetcher} from '@/src/lib/swr/config';

const SEARCH_INDEX_URL = '/api/search-index';

type SearchQueryResponse = {
    results: SearchResult[];
    total: number;
    query: string;
};

/**
 * SWR hook for performing search queries with automatic debouncing.
 *
 * Fetches from `/api/search-index?q=...` once the debounced query reaches the
 * minimum match length, caching results per query string.
 *
 * @param query - The search query string (will be trimmed automatically)
 * @param debounceMs - Debounce delay in milliseconds (default: 150ms)
 * @returns Object containing:
 *   - `results`: Array of search results (empty array while loading or if no query)
 *   - `total`: Total number of results
 *   - `error`: Error object if fetch failed (undefined otherwise)
 *   - `isLoading`: Boolean indicating if the initial load is in progress
 *   - `isValidating`: Boolean indicating if a revalidation is in progress
 *   - `effectiveQuery`: The trimmed, debounced query the fetch boundary uses; it lags
 *     `query` during the debounce window, so a status message can tell whether a
 *     request has been issued yet
 */
export function useSearchQuery(query: string, debounceMs: number = 150) {
    const [debouncedQuery, setDebouncedQuery] = useState<string>('');

    useEffect(() => {
        const trimmed = normalizeSearchQuery(query);
        const timeoutId = setTimeout(() => {
            setDebouncedQuery(trimmed);
        }, debounceMs);

        return () => clearTimeout(timeoutId);
    }, [query, debounceMs]);

    // 2 chars matches the Fuse client config (minMatchCharLength) and avoids
    // hammering the server for 1-char queries.
    const shouldFetch = debouncedQuery.length >= SEARCH_MIN_QUERY_LENGTH;
    const swrKey = shouldFetch ? `${SEARCH_INDEX_URL}?q=${encodeURIComponent(debouncedQuery)}` : null;

    const {data, error, isLoading, isValidating} = useSWR<SearchQueryResponse>(
        swrKey,
        fetcher,
        {
            // Don't revalidate on focus for search queries (user is actively typing)
            revalidateOnFocus: false,
            // Avoid revalidation storms on flaky connections for user-typed queries
            revalidateOnReconnect: false,
            // Don't continuously revalidate already-fetched queries
            revalidateIfStale: false,
        },
    );

    const trimmed = normalizeSearchQuery(query);

    // Return empty results immediately below the fetch boundary (before the
    // debounce completes), so a shortened query cannot show the previous
    // query's results.
    if (trimmed.length < SEARCH_MIN_QUERY_LENGTH) {
        return {
            results: [],
            total: 0,
            error: undefined,
            isLoading: false,
            isValidating: false,
            effectiveQuery: debouncedQuery,
        };
    }

    // A pending debounce still holds the previous query's data. Never expose it
    // for the new query: Enter would open a result the user already replaced.
    if (trimmed !== debouncedQuery) {
        return {
            results: [],
            total: 0,
            error: undefined,
            isLoading,
            isValidating,
            effectiveQuery: debouncedQuery,
        };
    }

    return {
        results: data?.results ?? [],
        total: data?.total ?? 0,
        error,
        isLoading,
        isValidating,
        effectiveQuery: debouncedQuery,
    };
}

