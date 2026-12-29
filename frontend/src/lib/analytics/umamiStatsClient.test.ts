import {afterEach, describe, expect, test, vi} from 'vitest';

import {UmamiClientError, createUmamiStatsClient} from './umamiStatsClient';

const CONFIG = {
    host: 'https://umami.example.test',
    username: 'user',
    password: 's3cret',
    websiteId: 'site-1',
};
const NOW = Date.UTC(2026, 8, 7, 12, 0, 0);

const silentLog = {warn: () => {}};

function makeClient(fetchImpl: unknown, log: {warn: (...args: unknown[]) => void} = silentLog) {
    return createUmamiStatsClient({fetchImpl: fetchImpl as typeof fetch, now: () => NOW, log});
}

type LoggedCall = {
    url: string;
    init: {method?: string; headers?: Record<string, string>; body?: string; redirect?: string; cache?: string};
};

function jsonResponse(data: unknown, status = 200) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => data,
    };
}

function setupFetch(impl: (url: string, init: LoggedCall['init']) => unknown) {
    const calls: LoggedCall[] = [];
    const fetchImpl = vi.fn(async (url: string, init: LoggedCall['init'] = {}) => {
        calls.push({url, init});
        return impl(url, init);
    });
    return {calls, fetchImpl};
}

function standardFetch(failures: {site?: boolean; articles?: boolean; podcasts?: boolean} = {}) {
    return setupFetch((url, init) => {
        if (url.endsWith('/api/auth/login')) {
            expect(init.method).toBe('POST');
            expect(JSON.parse(init.body || '{}')).toEqual({username: 'user', password: 's3cret'});
            expect(init.cache).toBe('no-store');
            return jsonResponse({token: 'tok-1'});
        }
        expect(init.headers).toMatchObject({authorization: 'Bearer tok-1'});
        expect(init.cache).toBe('no-store');
        if (
            (failures.site && url.includes('/stats')) ||
            (failures.articles && url.includes('/metrics')) ||
            (failures.podcasts && url.includes('/event-data/values'))
        ) {
            return jsonResponse(null, 503);
        }
        if (url.includes('/event-data/values')) {
            expect(url).toContain('event=podcast-download');
            expect(url).toContain('propertyName=slug');
            return jsonResponse([
                {value: 'ep-b', total: 5},
                {value: 'ep-a', total: 12},
                {value: '../bad', total: 99},
            ]);
        }
        if (url.includes('/metrics')) {
            expect(url).toContain('type=path');
            expect(url).toContain('eventType=1');
            return jsonResponse([
                {x: '/artikel/beta', y: 5},
                {x: '/artikel', y: 99},
                {x: '/artikel/alpha', y: 12},
            ]);
        }
        if (url.includes('/stats')) {
            return jsonResponse({
                pageviews: {value: 100, prev: 90},
                visitors: {value: 40, prev: 30},
                visits: {value: 50, prev: 45},
                bounces: 10,
            });
        }
        throw new Error(`unexpected URL: ${url}`);
    });
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('createUmamiStatsClient.getTrafficStats', () => {
    test('logs in once and returns site-wide stats plus content breakdowns', async () => {
        const {calls, fetchImpl} = standardFetch();
        const client = makeClient(fetchImpl);

        const payload = await client.getTrafficStats(CONFIG);

        const logins = calls.filter((call) => call.url.endsWith('/api/auth/login'));
        const gets = calls.filter((call) => call.init.method === 'GET');
        expect(logins).toHaveLength(1);
        expect(calls.every((call) => call.init.redirect === 'error')).toBe(true);
        expect(gets).toHaveLength(3);
        expect(payload.cachedAt).toBe(new Date(NOW).toISOString());
        expect(payload.ranges['30d']).toMatchObject({pageviews: 100, visitors: 40, visits: 50});
        expect(payload.content.articles.topArticles).toEqual([
            {slug: 'alpha', pageviews: 12},
            {slug: 'beta', pageviews: 5},
        ]);
        expect(payload.content.podcasts.topEpisodes).toEqual([
            {slug: 'ep-a', downloads: 12},
            {slug: 'ep-b', downloads: 5},
        ]);
    });

    test.each([
        {articles: true, podcasts: false},
        {articles: false, podcasts: true},
        {site: true},
    ])('throws when site-wide stats or a content breakdown request fails: %j', async (failures) => {
        const client = makeClient(standardFetch(failures).fetchImpl);

        // A substituted empty list would be cached as a successful read.
        await expect(client.getTrafficStats(CONFIG)).rejects.toMatchObject({
            code: 'UMAMI_UPSTREAM',
            upstreamStatus: 503,
        });
    });

    test('cancels the response body before throwing on an upstream error', async () => {
        const cancel = vi.fn(async () => {});
        const fetchImpl = vi.fn(async () => ({status: 503, ok: false, body: {cancel}}));
        const client = makeClient(fetchImpl);

        await expect(client.getTrafficStats(CONFIG)).rejects.toMatchObject({code: 'UMAMI_UPSTREAM'});
        expect(cancel).toHaveBeenCalled();
    });

    test('retries once after a 401 by re-authenticating and cancels the 401 body', async () => {
        const cancel = vi.fn(async () => {});
        let loginCount = 0;
        let statsHits = 0;
        const {fetchImpl} = setupFetch((url) => {
            if (url.endsWith('/api/auth/login')) {
                loginCount += 1;
                return jsonResponse({token: `tok-${loginCount}`});
            }
            if (url.includes('/metrics') || url.includes('/event-data/values')) {
                return jsonResponse([]);
            }
            statsHits += 1;
            if (statsHits === 1) {
                return {...jsonResponse(null, 401), body: {cancel}};
            }
            return jsonResponse({pageviews: 3, visitors: 2, visits: 1});
        });

        const payload = await makeClient(fetchImpl).getTrafficStats(CONFIG);

        expect(cancel).toHaveBeenCalledTimes(1);
        expect(loginCount).toBe(2);
        expect(payload.ranges['30d'].visitors).toBe(2);
    });

    test('throws UMAMI_AUTH when login is rejected', async () => {
        const {fetchImpl} = setupFetch(() => jsonResponse(null, 401));
        const client = makeClient(fetchImpl);

        await expect(client.getTrafficStats(CONFIG)).rejects.toMatchObject({
            code: 'UMAMI_AUTH',
        } satisfies Partial<UmamiClientError>);
    });

    test.each([
        ['network error', new TypeError('fetch failed')],
        ['timeout', new DOMException('timed out', 'TimeoutError')],
    ])('throws UMAMI_UPSTREAM on %s without leaking secrets', async (reason, failure) => {
        const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
        const warnings: unknown[][] = [];
        const {fetchImpl} = setupFetch(() => {
            throw failure;
        });
        const client = makeClient(fetchImpl, {warn: (...args) => warnings.push(args)});

        await expect(client.getTrafficStats(CONFIG)).rejects.toMatchObject({code: 'UMAMI_UPSTREAM'});
        expect(JSON.stringify(warnings)).not.toContain('s3cret');
        expect(JSON.stringify(warnings)).not.toContain('user');
        expect(JSON.stringify(warnings)).toContain(`(${reason})`);
        expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    });
});

describe('createUmamiStatsClient.getReachDetailStats', () => {
    test('loads three ranges with longer article/podcast lists', async () => {
        const {calls, fetchImpl} = standardFetch();
        const client = makeClient(fetchImpl);

        const payload = await client.getReachDetailStats(CONFIG);

        const logins = calls.filter((call) => call.url.endsWith('/api/auth/login'));
        const gets = calls.filter((call) => call.init.method === 'GET');
        expect(logins).toHaveLength(1);
        // 3 ranges × (stats + metrics + event-data)
        expect(gets).toHaveLength(9);
        expect(gets.some((call) => call.url.includes('limit=200'))).toBe(true);
        expect(payload.ranges['7d'].articles).toEqual([
            {slug: 'alpha', pageviews: 12},
            {slug: 'beta', pageviews: 5},
        ]);
        expect(payload.ranges['30d'].podcasts).toEqual([
            {slug: 'ep-a', downloads: 12},
            {slug: 'ep-b', downloads: 5},
        ]);
        expect(payload.ranges['6m']).toMatchObject({pageviews: 100, visitors: 40, visits: 50});
    });

    test('throws instead of returning a zeroed range when one range fails', async () => {
        let statsHits = 0;
        const {fetchImpl} = setupFetch((url, init) => {
            if (url.endsWith('/api/auth/login')) {
                return jsonResponse({token: 'tok-1'});
            }
            expect(init.headers).toMatchObject({authorization: 'Bearer tok-1'});
            if (url.includes('/event-data/values')) {
                return jsonResponse([{value: 'ep-a', total: 3}]);
            }
            if (url.includes('/metrics')) {
                return jsonResponse([{x: '/artikel/alpha', y: 4}]);
            }
            if (url.includes('/stats')) {
                statsHits += 1;
                if (statsHits === 1) return jsonResponse(null, 503);
                return jsonResponse({pageviews: 10, visitors: 5, visits: 6});
            }
            throw new Error(`unexpected URL: ${url}`);
        });
        const client = makeClient(fetchImpl);

        // Returning a zeroed range here would let the cached loader store it for
        // the whole revalidation window; throwing keeps the next request retrying.
        await expect(client.getReachDetailStats(CONFIG)).rejects.toMatchObject({
            code: 'UMAMI_UPSTREAM',
            upstreamStatus: 503,
        });
    });
});
