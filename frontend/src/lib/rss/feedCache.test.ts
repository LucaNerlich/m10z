import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {createFeedCache, type FeedBuilt, type FeedCache, type FeedCacheDeps} from './feedCache';

type FsReadFile = NonNullable<FeedCacheDeps['fs']>['readFile'];
type Build = () => Promise<FeedBuilt>;

const caches: FeedCache[] = [];

beforeEach(() => {
    vi.useFakeTimers({now: 1_700_000_000_000});
});

afterEach(() => {
    caches.splice(0).forEach((cache) => cache.stopScheduler());
    vi.useRealTimers();
    vi.unstubAllEnvs();
});

function built(overrides: Partial<FeedBuilt> = {}): FeedBuilt {
    return {xml: '<rss/>', etag: '"fresh"', lastModified: null, itemCount: 0, ...overrides};
}

function makeCache(
    build: Build,
    {disk, ...deps}: Omit<FeedCacheDeps, 'fs'> & {disk?: (filePath: string) => Promise<string>} = {},
    create = createFeedCache,
): FeedCache {
    const cache = create(
        {feedKey: 'test', diskFileName: 'test.xml', fallback: {title: 'Test', selfPath: '/test.xml'}, build},
        {
            feedCacheDir: '/tmp/feed-cache-test',
            ...deps,
            fs: {
                mkdir: vi.fn(async () => undefined),
                writeFile: vi.fn(async () => undefined),
                readFile: vi.fn(async (filePath: string) => {
                    if (!disk) throw new Error('missing');
                    return disk(filePath);
                }) as unknown as FsReadFile,
                rename: vi.fn(async () => undefined),
            },
        },
    );
    caches.push(cache);
    return cache;
}

function diskFeed(xml: string, meta: Record<string, unknown>) {
    return async (filePath: string) =>
        filePath.endsWith('.meta.json')
            ? JSON.stringify({etag: '"disk"', builtAtMs: 1_700_000_000_000, itemCount: 3, ...meta})
            : xml;
}

function pendingBuild() {
    const resolvers: Array<(value: FeedBuilt) => void> = [];
    const build = vi.fn(
        () =>
            new Promise<FeedBuilt>((resolve) => {
                resolvers.push(resolve);
            }),
    );
    return {build, resolvers};
}

const request = () => new Request('http://localhost/test.xml');

describe('createFeedCache', () => {
    test('refresh builds and caches feed from spec.build', async () => {
        const build = vi.fn(async () => built({etag: '"abc"', lastModified: new Date('2024-01-01'), itemCount: 3}));

        const result = await makeCache(build).refresh();
        expect(build).toHaveBeenCalledOnce();
        expect(result.xml).toBe('<rss/>');
        expect(result.etag).toBe('"abc"');
        expect(result.itemCount).toBe(3);
    });

    test('uses the default site URL when NEXT_PUBLIC_DOMAIN is whitespace', async () => {
        vi.stubEnv('NEXT_PUBLIC_DOMAIN', '   ');
        vi.resetModules();
        const fresh = await import('./feedCache');
        const cache = makeCache(
            async () => {
                throw new Error('cms down');
            },
            {},
            fresh.createFeedCache,
        );

        const response = await cache.handle(request());

        expect(response.status).toBe(503);
        expect(await response.text()).toContain('https://m10z.de/test.xml');
    });

    test('handle returns 429 when rate limited', async () => {
        const cache = makeCache(async () => built({etag: '"x"'}), {
            checkRateLimitFn: () => ({ok: false, retryAfterSeconds: 30}),
            getClientIpFn: () => '127.0.0.1',
        });

        const response = await cache.handle(request());
        expect(response.status).toBe(429);
        expect(response.headers.get('Retry-After')).toBe('30');
        // Body-less: an empty-but-valid RSS body would make podcatchers treat
        // the feed as emptied.
        expect(await response.text()).toBe('');
    });

    test('runs a follow-up build when an invalidation lands during an in-flight build', async () => {
        const {build, resolvers} = pendingBuild();
        const cache = makeCache(build);

        const first = cache.refresh();
        expect(build).toHaveBeenCalledTimes(1);

        // Invalidation debounce fires while the first build is still running.
        cache.scheduleDebouncedRefresh();
        vi.advanceTimersByTime(10_000);
        resolvers[0]?.(built({xml: '<rss><v>1</v></rss>', etag: '"1"', itemCount: 1}));
        await first;

        // The skipped refresh is re-run once the in-flight build settles.
        expect(build).toHaveBeenCalledTimes(2);
        resolvers[1]?.(built({xml: '<rss><v>2</v></rss>', etag: '"2"', itemCount: 2}));
        expect(await cache.refresh()).toMatchObject({itemCount: 2});
    });

    test('rejects a disk sidecar with an invalid lastModified timestamp', async () => {
        const build = vi.fn(async () => built());
        const cache = makeCache(build, {disk: diskFeed('<rss><v>1</v></rss>', {lastModified: 'not-a-date'})});

        const response = await cache.handle(request());
        expect(response.status).toBe(200);
        expect(build).toHaveBeenCalledOnce();
        expect(response.headers.get('ETag')).toBe('"fresh"');
        expect(await response.text()).toBe('<rss/>');
    });

    test('serves a disk sidecar with a valid lastModified timestamp', async () => {
        // Keep the background build pending so the first request is served from
        // disk, which is what this test is about.
        const {build, resolvers} = pendingBuild();
        const cache = makeCache(build, {
            disk: diskFeed('<rss><v>1</v></rss>', {lastModified: '2024-01-01T00:00:00.000Z'}),
        });

        const response = await cache.handle(request());
        expect(response.status).toBe(200);
        expect(build).toHaveBeenCalledOnce();
        expect(response.headers.get('ETag')).toBe('"disk"');
        expect(await response.text()).toBe('<rss><v>1</v></rss>');

        resolvers[0]?.(built());
        await Promise.resolve();
    });
});

describe('createFeedCache cold-start disk race', () => {
    test('a slow disk read does not replace a feed a refresh already built', async () => {
        let releaseDisk: (() => void) | undefined;
        const diskGate = new Promise<void>((resolve) => {
            releaseDisk = resolve;
        });
        const oldFeed = diskFeed('<rss>old</rss>', {etag: '"old"', builtAtMs: 1, lastModified: null, itemCount: 0});

        const cache = makeCache(async () => built({xml: '<rss>new</rss>', etag: '"new"', itemCount: 1}), {
            checkRateLimitFn: () => ({ok: true, retryAfterSeconds: 0}),
            getClientIpFn: () => '127.0.0.1',
            disk: async (filePath) => {
                await diskGate;
                return oldFeed(filePath);
            },
        });

        const responsePromise = cache.handle(new Request('https://m10z.de/race.xml'));
        // Let the scheduler's immediate build land before releasing the disk read.
        await vi.advanceTimersByTimeAsync(0);
        releaseDisk?.();

        const response = await responsePromise;
        await expect(response.text()).resolves.toBe('<rss>new</rss>');
    });
});

describe('createFeedCache reset()', () => {
    test('does not start a second concurrent build when called mid-build', async () => {
        const {build, resolvers} = pendingBuild();
        const cache = makeCache(build);

        const first = cache.refresh();
        expect(build).toHaveBeenCalledTimes(1);

        // The slow-build health reset fires while build #1 is still running.
        cache.reset();

        // Before the fix, `reset()` cleared `inflight`, so its immediate
        // `refreshInBackground()` started build #2 right here.
        expect(build).toHaveBeenCalledTimes(1);

        resolvers[0]?.(built({etag: '"a"', itemCount: 1}));
        await first;

        // The queued follow-up runs only after the in-flight build settled.
        await vi.waitFor(() => expect(build).toHaveBeenCalledTimes(2));
        resolvers[1]?.(built({etag: '"b"', itemCount: 1}));
    });

    test('still forces a fresh build when nothing is in flight', async () => {
        let counter = 0;
        const build = vi.fn(async () => built({xml: `<rss>${++counter}</rss>`, etag: `"${counter}"`, itemCount: 1}));
        const cache = makeCache(build);

        const before = await cache.refresh();
        expect(before.xml).toBe('<rss>1</rss>');

        cache.reset();

        const after = await cache.refresh();
        expect(after.xml).toBe('<rss>2</rss>');
    });
});
