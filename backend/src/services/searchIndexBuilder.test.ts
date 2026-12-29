import {describe, expect, test, vi} from 'vitest';

import {buildAndPersistSearchIndex, getLastSearchIndexMetrics} from './searchIndexBuilder';

function makeArticle(i: number) {
    return {
        documentId: `article-${i}`,
        slug: `article-${i}`,
        title: `Artikel ${i}`,
        publishedAt: '2026-04-20T10:00:00.000Z',
    };
}

function makeStrapi(articleCount: number) {
    const articles = Array.from({length: articleCount}, (_, i) => makeArticle(i + 1));
    const articleFindMany = vi.fn((params: {limit?: number; start?: number; sort?: string}) => {
        const pageSize = params.limit ?? 100;
        const start = params.start ?? 0;
        return Promise.resolve(articles.slice(start, start + pageSize));
    });
    const emptyFindMany = vi.fn(() => Promise.resolve([]));
    const create = vi.fn(() => Promise.resolve({}));
    const update = vi.fn(() => Promise.resolve({}));
    const findFirst = vi.fn(() => Promise.resolve(null));

    const strapi = {
        documents: vi.fn((uid: string) => {
            if (uid === 'api::article.article') return {findMany: articleFindMany};
            if (uid === 'api::search-index.search-index') return {findFirst, create, update};
            return {findMany: emptyFindMany};
        }),
        log: {info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn()},
    };

    return {strapi, articleFindMany, create, update, findFirst};
}

describe('buildAndPersistSearchIndex pagination', () => {
    test('fetches all pages when a content type exceeds the page size', async () => {
        const {strapi, articleFindMany, create} = makeStrapi(250);

        const {index} = await buildAndPersistSearchIndex(strapi as any);

        // 250 articles => pages 1..3 (100 + 100 + 50)
        expect(articleFindMany).toHaveBeenCalledTimes(3);
        expect(index.total).toBe(250);
        expect(index.records).toHaveLength(250);
        expect(create).toHaveBeenCalledTimes(1);
    });

    test('stops after a single page when a content type fits within it', async () => {
        const {strapi, articleFindMany} = makeStrapi(42);

        const {index} = await buildAndPersistSearchIndex(strapi as any);

        expect(articleFindMany).toHaveBeenCalledTimes(1);
        expect(index.total).toBe(42);
    });

    test('requests a stable sort on every page', async () => {
        const {strapi, articleFindMany} = makeStrapi(250);

        await buildAndPersistSearchIndex(strapi as any);

        expect(articleFindMany.mock.calls.length).toBeGreaterThan(1);
        for (const [params] of articleFindMany.mock.calls) {
            expect(params.sort).toBe('documentId:asc');
        }
    });

    test('loads only the version field when reading the current index', async () => {
        const {strapi, findFirst} = makeStrapi(1);

        await buildAndPersistSearchIndex(strapi as any);

        expect(findFirst).toHaveBeenCalledWith({fields: ['version']});
    });
});

describe('buildAndPersistSearchIndex media urls', () => {
    const ORIGIN = 'https://cms.m10z.de';

    function makeMediaStrapi() {
        const empty = () => Promise.resolve([]);
        const documents = vi.fn((uid: string) => {
            if (uid === 'api::author.author') {
                return {
                    findMany: vi.fn(() =>
                        Promise.resolve([
                            {documentId: 'a1', slug: 'luca', title: 'Luca', avatar: {url: '/uploads/luca.jpg'}},
                            {documentId: 'a2', slug: 'ohne-bild', title: 'Ohne Bild'},
                        ]),
                    ),
                };
            }
            if (uid === 'api::category.category') {
                return {
                    findMany: vi.fn(() =>
                        Promise.resolve([
                            // Absolute cover: kept as-is, and wins over the banner.
                            {
                                documentId: 'c1',
                                slug: 'games',
                                title: 'Games',
                                cover: {url: 'https://cdn.example/cover.jpg'},
                                banner: {url: '/uploads/games-banner.jpg'},
                            },
                            // No cover: the banner fallback applies.
                            {documentId: 'c2', slug: 'tech', title: 'Tech', banner: {url: '/uploads/tech-banner.jpg'}},
                        ]),
                    ),
                };
            }
            if (uid === 'api::search-index.search-index') {
                return {
                    findFirst: vi.fn(() => Promise.resolve(null)),
                    create: vi.fn(() => Promise.resolve({})),
                    update: vi.fn(() => Promise.resolve({})),
                };
            }
            return {findMany: vi.fn(empty)};
        });

        return {
            documents,
            log: {info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn()},
        };
    }

    function record(index: {records: {id: string; coverImageUrl: string | null}[]}, id: string) {
        const found = index.records.find((entry) => entry.id === id);
        if (!found) throw new Error(`record ${id} missing from the index`);
        return found;
    }

    test('resolves author avatars and category covers through the shared media resolvers', async () => {
        const previousDomain = process.env.BASE_DOMAIN;
        process.env.BASE_DOMAIN = ORIGIN;
        try {
            const {index} = await buildAndPersistSearchIndex(makeMediaStrapi() as any);

            // Relative upload path -> resolved against the CMS origin.
            expect(record(index, 'author:luca').coverImageUrl).toBe(`${ORIGIN}/uploads/luca.jpg`);
            // No avatar at all -> no image.
            expect(record(index, 'author:ohne-bild').coverImageUrl).toBeNull();
            // Absolute URL -> kept verbatim, cover before banner.
            expect(record(index, 'category:games').coverImageUrl).toBe('https://cdn.example/cover.jpg');
            // Cover missing -> banner, resolved against the CMS origin.
            expect(record(index, 'category:tech').coverImageUrl).toBe(`${ORIGIN}/uploads/tech-banner.jpg`);
        } finally {
            if (previousDomain === undefined) delete process.env.BASE_DOMAIN;
            else process.env.BASE_DOMAIN = previousDomain;
        }
    });
});

describe('buildAndPersistSearchIndex metrics', () => {
    test('reports wall-clock fetch time, not the sum of concurrent fetches', async () => {
        let tick = 0;
        const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => 1_000_000 + tick++);
        try {
            const {strapi} = makeStrapi(1);
            await buildAndPersistSearchIndex(strapi);

            const metrics = getLastSearchIndexMetrics();
            expect(metrics).not.toBeNull();
            const {fetchMs, buildMs} = metrics!;
            const sum =
                fetchMs.articles + fetchMs.podcasts + fetchMs.authors + fetchMs.categories;

            expect(fetchMs.total).toBeLessThanOrEqual(buildMs);
            expect(fetchMs.total).toBeLessThan(sum);
        } finally {
            nowSpy.mockRestore();
        }
    });
});

describe('buildAndPersistSearchIndex record shapes', () => {
    test('normalizes every content type', async () => {
        vi.stubEnv('BASE_DOMAIN', 'https://cms.m10z.de');
        const category = {slug: 'games', title: 'Games', banner: {url: '/uploads/g.jpg'}};
        const author = {slug: 'luca', title: 'Luca'};
        const docs: Record<string, unknown[]> = {
            'api::article.article': [{...makeArticle(1), content: 'Hallo', categories: [category], authors: [author]}],
            'api::podcast.podcast': [{slug: 'p1', title: 'P1', shownotes: 'Welt', date: '2026-01-01'}],
            'api::author.author': [author],
            'api::category.category': [{slug: 'ohne-titel'}],
        };
        const {strapi} = makeStrapi(0);
        const base = strapi.documents;
        strapi.documents = vi.fn((uid: string) => (docs[uid] ? {findMany: async () => docs[uid]} : base(uid))) as any;
        try {
            const {index, metrics} = await buildAndPersistSearchIndex(strapi as any);
            expect(index.records).toEqual([
                {
                    id: 'article:article-1', type: 'article', slug: 'article-1', title: 'Artikel 1', description: null,
                    content: 'Hallo', href: '/artikel/article-1', publishedAt: '2026-04-20T10:00:00.000Z',
                    tags: ['Artikel', 'Games', 'Luca'], coverImageUrl: 'https://cms.m10z.de/uploads/g.jpg',
                },
                {
                    id: 'podcast:p1', type: 'podcast', slug: 'p1', title: 'P1', description: null,
                    content: 'Welt', href: '/podcasts/p1', publishedAt: '2026-01-01', tags: ['Podcast'], coverImageUrl: null,
                },
                {
                    id: 'author:luca', type: 'author', slug: 'luca', title: 'Luca', description: null,
                    href: '/team/luca', tags: ['Autor-In'], coverImageUrl: null,
                },
                {
                    id: 'category:ohne-titel', type: 'category', slug: 'ohne-titel', title: 'ohne-titel', description: null,
                    href: '/kategorien/ohne-titel', tags: ['Kategorie'], coverImageUrl: null,
                },
            ]);
            expect(metrics.counts).toEqual({articles: 1, podcasts: 1, authors: 1, categories: 1, total: 4});
        } finally {
            vi.unstubAllEnvs();
        }
    });
});

describe('buildAndPersistSearchIndex concurrency', () => {
    test('serializes concurrent builds so versions never collide', async () => {
        const {strapi, articleFindMany, findFirst, create, update} = makeStrapi(1);
        // Stateful single type mirroring the read-modify-write in `saveIndex`.
        let current: {documentId: string; version: number} | null = null;
        const store = async ({data}: {data: {version: number}}) => {
            current = {documentId: 'search-index', version: data.version};
            return {};
        };
        findFirst.mockImplementation(async () => current as any);
        create.mockImplementation(store as any);
        update.mockImplementation(store as any);
        articleFindMany.mockImplementation(async () => {
            await new Promise((resolve) => setTimeout(resolve, 20));
            return [makeArticle(1)];
        });

        // Two overlapping builds (nightly cron + queue-triggered rebuild).
        const [first, second] = await Promise.all([
            buildAndPersistSearchIndex(strapi as any, {source: 'cron'}),
            buildAndPersistSearchIndex(strapi as any, {source: 'queue'}),
        ]);

        expect(create).toHaveBeenCalledTimes(1);
        expect(update).toHaveBeenCalledTimes(1);
        expect([first.index.version, second.index.version].sort((a, b) => a - b)).toEqual([1, 2]);
        expect(update).toHaveBeenCalledWith(
            expect.objectContaining({data: expect.objectContaining({version: 2})}),
        );
    });

    test('a failed build does not break the chain for the next one', async () => {
        const failing = makeStrapi(0);
        failing.create.mockRejectedValue(new Error('db down'));

        await expect(buildAndPersistSearchIndex(failing.strapi as any)).rejects.toThrow('db down');

        // A subsequent build still runs (and succeeds against a fresh mock state).
        const healthy = makeStrapi(1);
        const {index} = await buildAndPersistSearchIndex(healthy.strapi as any);
        expect(healthy.create).toHaveBeenCalledTimes(1);
        expect(index.version).toBe(1);
    });
});
