import {describe, expect, test, vi} from 'vitest';

import {createFeedCache, type FeedBuilt, type FeedCacheDeps} from './feedCache';

type FsReadFile = NonNullable<FeedCacheDeps['fs']>['readFile'];

describe('createFeedCache', () => {
    test('refresh builds and caches feed from spec.build', async () => {
        const built: FeedBuilt = {
            xml: '<rss/>',
            etag: '"abc"',
            lastModified: new Date('2024-01-01'),
            itemCount: 3,
        };
        const build = vi.fn(async () => built);

        const cache = createFeedCache(
            {
                feedKey: 'test',
                diskFileName: 'test.xml',
                fallback: {title: 'Test', selfPath: '/test.xml'},
                build,
            },
            {
                feedCacheDir: '/tmp/feed-cache-test',
                now: () => 1_700_000_000_000,
                setIntervalFn: ((fn: () => void) => {
                    fn();
                    return 1 as unknown as ReturnType<typeof setInterval>;
                }) as typeof setInterval,
                clearIntervalFn: vi.fn(),
                setTimeoutFn: ((fn: () => void) => {
                    fn();
                    return 1 as unknown as ReturnType<typeof setTimeout>;
                }) as typeof setTimeout,
                clearTimeoutFn: vi.fn(),
                fs: {
                    mkdir: vi.fn(async () => undefined),
                    writeFile: vi.fn(async () => undefined),
                    readFile: vi.fn(async () => {
                        throw new Error('missing');
                    }),
                    rename: vi.fn(async () => undefined),
                },
            },
        );

        const result = await cache.refresh();
        expect(build).toHaveBeenCalledOnce();
        expect(result.xml).toBe('<rss/>');
        expect(result.etag).toBe('"abc"');
        expect(result.itemCount).toBe(3);
    });

    test('uses the default site URL when NEXT_PUBLIC_DOMAIN is whitespace', async () => {
        vi.stubEnv('NEXT_PUBLIC_DOMAIN', '   ');
        try {
            const cache = createFeedCache(
                {
                    feedKey: 'test',
                    diskFileName: 'test-env.xml',
                    fallback: {title: 'Test', selfPath: '/test.xml'},
                    build: async () => {
                        throw new Error('cms down');
                    },
                },
                {
                    feedCacheDir: '/tmp/feed-cache-env-test',
                    fs: {
                        mkdir: vi.fn(async () => undefined),
                        writeFile: vi.fn(async () => undefined),
                        readFile: vi.fn(async () => {
                            throw new Error('missing');
                        }),
                        rename: vi.fn(async () => undefined),
                    },
                },
            );

            const response = await cache.handle(new Request('http://localhost/test.xml'));

            expect(response.status).toBe(503);
            expect(await response.text()).toContain('https://m10z.de/test.xml');
        } finally {
            vi.unstubAllEnvs();
        }
    });

    test('handle returns 429 when rate limited', async () => {
        const cache = createFeedCache(
            {
                feedKey: 'test',
                diskFileName: 'test429.xml',
                fallback: {title: 'Test', selfPath: '/test.xml'},
                build: async () => ({
                    xml: '<rss/>',
                    etag: '"x"',
                    lastModified: null,
                    itemCount: 0,
                }),
            },
            {
                feedCacheDir: '/tmp/feed-cache-429',
                checkRateLimitFn: () => ({ok: false, retryAfterSeconds: 30}),
                getClientIpFn: () => '127.0.0.1',
                fs: {
                    mkdir: vi.fn(async () => undefined),
                    writeFile: vi.fn(async () => undefined),
                    readFile: vi.fn(async () => {
                        throw new Error('missing');
                    }),
                    rename: vi.fn(async () => undefined),
                },
            },
        );

        const response = await cache.handle(new Request('http://localhost/test.xml'));
        expect(response.status).toBe(429);
        expect(response.headers.get('Retry-After')).toBe('30');
        // Body-less: an empty-but-valid RSS body would make podcatchers treat
        // the feed as emptied.
        expect(await response.text()).toBe('');
    });

    test('runs a follow-up build when an invalidation lands during an in-flight build', async () => {
        const built1: FeedBuilt = {xml: '<rss><v>1</v></rss>', etag: '"1"', lastModified: null, itemCount: 1};
        const built2: FeedBuilt = {xml: '<rss><v>2</v></rss>', etag: '"2"', lastModified: null, itemCount: 2};
        const resolvers: {resolveBuild?: (built: FeedBuilt) => void; debounceCb?: () => void} = {};
        const build = vi.fn(
            () =>
                new Promise<FeedBuilt>((resolve) => {
                    resolvers.resolveBuild = resolve;
                }),
        );

        const cache = createFeedCache(
            {
                feedKey: 'test',
                diskFileName: 'test-pending.xml',
                fallback: {title: 'Test', selfPath: '/test.xml'},
                build,
            },
            {
                feedCacheDir: '/tmp/feed-cache-pending',
                setTimeoutFn: ((fn: () => void) => {
                    resolvers.debounceCb = fn;
                    return 1 as unknown as ReturnType<typeof setTimeout>;
                }) as typeof setTimeout,
                clearTimeoutFn: vi.fn(),
                fs: {
                    mkdir: vi.fn(async () => undefined),
                    writeFile: vi.fn(async () => undefined),
                    readFile: vi.fn(async () => {
                        throw new Error('missing');
                    }),
                    rename: vi.fn(async () => undefined),
                },
            },
        );

        const first = cache.refresh();
        expect(build).toHaveBeenCalledTimes(1);

        // Invalidation debounce fires while the first build is still running.
        cache.scheduleDebouncedRefresh();
        resolvers.debounceCb?.();
        resolvers.resolveBuild?.(built1);
        await first;

        // The skipped refresh is re-run once the in-flight build settles.
        expect(build).toHaveBeenCalledTimes(2);
        resolvers.resolveBuild?.(built2);
        expect(await cache.refresh()).toMatchObject({itemCount: 2});
    });

    test('rejects a disk sidecar with an invalid lastModified timestamp', async () => {
        const build = vi.fn(
            async (): Promise<FeedBuilt> => ({
                xml: '<rss/>',
                etag: '"fresh"',
                lastModified: null,
                itemCount: 0,
            }),
        );

        const cache = createFeedCache(
            {
                feedKey: 'test',
                diskFileName: 'test-invalid-meta.xml',
                fallback: {title: 'Test', selfPath: '/test.xml'},
                build,
            },
            {
                feedCacheDir: '/tmp/feed-cache-invalid-meta',
                setIntervalFn: (() => 1) as unknown as typeof setInterval,
                clearIntervalFn: vi.fn(),
                fs: {
                    mkdir: vi.fn(async () => undefined),
                    writeFile: vi.fn(async () => undefined),
                    readFile: vi.fn(async (filePath: unknown) => {
                        if (String(filePath).endsWith('.meta.json')) {
                            return JSON.stringify({
                                etag: '"disk"',
                                builtAtMs: 1_700_000_000_000,
                                lastModified: 'not-a-date',
                                itemCount: 3,
                            });
                        }
                        return '<rss><v>1</v></rss>';
                    }) as unknown as FsReadFile,
                    rename: vi.fn(async () => undefined),
                },
            },
        );

        const response = await cache.handle(new Request('http://localhost/test.xml'));
        expect(response.status).toBe(200);
        expect(build).toHaveBeenCalledOnce();
        expect(response.headers.get('ETag')).toBe('"fresh"');
        expect(await response.text()).toBe('<rss/>');
    });

    test('serves a disk sidecar with a valid lastModified timestamp', async () => {
        // Keep the background build pending so the first request is served from
        // disk, which is what this test is about.
        let resolveBuild: ((value: FeedBuilt) => void) | undefined;
        const build = vi.fn(
            () =>
                new Promise<FeedBuilt>((resolve) => {
                    resolveBuild = resolve;
                }),
        );

        const cache = createFeedCache(
            {
                feedKey: 'test',
                diskFileName: 'test-valid-meta.xml',
                fallback: {title: 'Test', selfPath: '/test.xml'},
                build,
            },
            {
                feedCacheDir: '/tmp/feed-cache-valid-meta',
                setIntervalFn: (() => 1) as unknown as typeof setInterval,
                clearIntervalFn: vi.fn(),
                fs: {
                    mkdir: vi.fn(async () => undefined),
                    writeFile: vi.fn(async () => undefined),
                    readFile: vi.fn(async (filePath: unknown) => {
                        if (String(filePath).endsWith('.meta.json')) {
                            return JSON.stringify({
                                etag: '"disk"',
                                builtAtMs: 1_700_000_000_000,
                                lastModified: '2024-01-01T00:00:00.000Z',
                                itemCount: 3,
                            });
                        }
                        return '<rss><v>1</v></rss>';
                    }) as unknown as FsReadFile,
                    rename: vi.fn(async () => undefined),
                },
            },
        );

        const response = await cache.handle(new Request('http://localhost/test.xml'));
        expect(response.status).toBe(200);
        expect(build).toHaveBeenCalledOnce();
        expect(response.headers.get('ETag')).toBe('"disk"');
        expect(await response.text()).toBe('<rss><v>1</v></rss>');

        resolveBuild?.({xml: '<rss/>', etag: '"fresh"', lastModified: null, itemCount: 0});
        await Promise.resolve();
    });
});

describe('createFeedCache cold-start disk race', () => {
    test('a slow disk read does not replace a feed a refresh already built', async () => {
        let releaseDisk: (() => void) | undefined;
        const diskGate = new Promise<void>((resolve) => {
            releaseDisk = resolve;
        });

        const cache = createFeedCache(
            {
                feedKey: 'race',
                diskFileName: 'race.xml',
                fallback: {title: 'Test', selfPath: '/race.xml'},
                build: async () => ({
                    xml: '<rss>new</rss>',
                    etag: '"new"',
                    lastModified: null,
                    itemCount: 1,
                }),
            },
            {
                feedCacheDir: '/tmp/feed-cache-race',
                now: () => 1_700_000_000_000,
                setIntervalFn: (() => 1) as unknown as typeof setInterval,
                clearIntervalFn: vi.fn(),
                setTimeoutFn: (() => 1) as unknown as typeof setTimeout,
                clearTimeoutFn: vi.fn(),
                checkRateLimitFn: () => ({ok: true, retryAfterSeconds: 0}),
                getClientIpFn: () => '127.0.0.1',
                fs: {
                    mkdir: vi.fn(async () => undefined),
                    writeFile: vi.fn(async () => undefined),
                    rename: vi.fn(async () => undefined),
                    readFile: vi.fn(async (filePath: string) => {
                        await diskGate;
                        if (filePath.endsWith('.meta.json')) {
                            return JSON.stringify({
                                etag: '"old"',
                                builtAtMs: 1,
                                lastModified: null,
                                itemCount: 0,
                            });
                        }
                        return '<rss>old</rss>';
                    }) as unknown as FeedCacheDeps['fs'] extends {readFile?: infer R} ? R : never,
                },
            },
        );

        const responsePromise = cache.handle(new Request('https://m10z.de/race.xml'));
        // Let the scheduler's immediate build land before releasing the disk read.
        await new Promise((resolve) => setTimeout(resolve, 0));
        releaseDisk?.();

        const response = await responsePromise;
        await expect(response.text()).resolves.toBe('<rss>new</rss>');
    });
});
