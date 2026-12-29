import {afterEach, describe, expect, test, vi} from 'vitest';

import {fetchPublishedSlugs, fetchPublishedSlugsStrict} from './publishedSlugs';
import {__resetStrapiTransport, __setStrapiTransport, type StrapiRequest} from './strapiTransport';

type SlugRow = {slug?: string; updatedAt?: string | null; publishedAt?: string | null};
type PageDef = {data: SlugRow[]; pageCount: number};

// In-memory transport keyed by the `pagination[page]=N` in the request path.
function mockTransport(pages: Record<number, PageDef>): StrapiRequest[] {
    const seen: StrapiRequest[] = [];
    __setStrapiTransport(async <T>(req: StrapiRequest): Promise<T> => {
        seen.push(req);
        const page = Number(req.path.match(/pagination\[page\]=(\d+)/)?.[1] ?? 1);
        const def = pages[page] ?? {data: [], pageCount: 1};
        return {
            data: def.data,
            meta: {pagination: {page, pageSize: 100, pageCount: def.pageCount, total: def.data.length}},
        } as T;
    });
    return seen;
}

afterEach(() => __resetStrapiTransport());

describe('fetchPublishedSlugs', () => {
    test('maps slugs and skips rows missing slug or publishedAt', async () => {
        mockTransport({
            1: {
                pageCount: 1,
                data: [
                    {slug: 'a', publishedAt: '2025-01-01', updatedAt: '2025-02-01'},
                    {slug: '', publishedAt: '2025-01-01'},
                    {slug: 'c', publishedAt: null},
                ],
            },
        });
        const entries = await fetchPublishedSlugs('articles', ['t']);
        expect(entries).toEqual([{slug: 'a', lastModified: '2025-02-01'}]);
    });

    test('prefers updatedAt over publishedAt, falling back to publishedAt', async () => {
        mockTransport({
            1: {
                pageCount: 1,
                data: [
                    {slug: 'a', publishedAt: '2025-01-01', updatedAt: '2025-03-01'},
                    {slug: 'b', publishedAt: '2025-01-02'},
                ],
            },
        });
        const entries = await fetchPublishedSlugs('articles', ['t']);
        expect(entries).toEqual([
            {slug: 'a', lastModified: '2025-03-01'},
            {slug: 'b', lastModified: '2025-01-02'},
        ]);
    });

    test('paginates across pages, requesting each once in order', async () => {
        const seen = mockTransport({
            1: {pageCount: 2, data: [{slug: 'a', publishedAt: '2025-01-01'}]},
            2: {pageCount: 2, data: [{slug: 'b', publishedAt: '2025-01-02'}]},
        });
        const entries = await fetchPublishedSlugs('podcasts', ['t']);
        expect(entries.map((e) => e.slug)).toEqual(['a', 'b']);
        expect(seen.map((r) => r.path.match(/pagination\[page\]=(\d+)/)?.[1])).toEqual(['1', '2']);
    });

    test('stops on an empty page despite a higher pageCount', async () => {
        const seen = mockTransport({1: {pageCount: 5, data: []}});
        const entries = await fetchPublishedSlugs('articles', ['t']);
        expect(entries).toEqual([]);
        expect(seen).toHaveLength(1);
    });

    test('passes an explicit revalidate so the fetch is cached by tags', async () => {
        const seen = mockTransport({1: {pageCount: 1, data: [{slug: 'a', publishedAt: '2025-01-01'}]}});
        await fetchPublishedSlugs('articles', ['t']);
        expect(seen[0]?.path).toMatch(/^\/api\/articles\?/);
        expect(seen[0]?.cache).toEqual({mode: 'tags', tags: ['t'], revalidate: 3600});
    });

    test('returns the entries collected so far when the CMS becomes unreachable mid-pagination', async () => {
        __setStrapiTransport(async <T>(req: StrapiRequest): Promise<T> => {
            const page = Number(req.path.match(/pagination\[page\]=(\d+)/)?.[1] ?? 1);
            if (page === 2) throw new Error('ECONNREFUSED');
            return {
                data: [{slug: 'a', publishedAt: '2025-01-01'}],
                meta: {pagination: {page: 1, pageSize: 100, pageCount: 3, total: 3}},
            } as T;
        });

        const entries = await fetchPublishedSlugs('articles', ['t']);
        expect(entries).toEqual([{slug: 'a', lastModified: '2025-01-01'}]);
    });

    test('returns an empty list when the CMS is unreachable from the start', async () => {
        __setStrapiTransport(async () => {
            throw new Error('ECONNREFUSED');
        });

        const entries = await fetchPublishedSlugs('articles', ['t']);
        expect(entries).toEqual([]);
    });
});

describe('fetchPublishedSlugsStrict', () => {
    test('rejects when a later page fails instead of returning a prefix', async () => {
        vi.stubEnv('STRAPI_URL', 'http://localhost:1337');
        __setStrapiTransport(async <T>(req: StrapiRequest): Promise<T> => {
            const page = Number(req.path.match(/pagination\[page\]=(\d+)/)?.[1] ?? 1);
            if (page === 2) throw new Error('cms down');
            return {
                data: [{slug: 'a', publishedAt: '2025-01-01'}],
                meta: {pagination: {page, pageSize: 100, pageCount: 2, total: 2}},
            } as T;
        });

        try {
            await expect(fetchPublishedSlugsStrict('articles', ['t'])).rejects.toThrow('cms down');
        } finally {
            vi.unstubAllEnvs();
        }
    });

    test.each(['', '   '])('degrades instead of throwing when the CMS is not configured (%j)', async (value) => {
        vi.stubEnv('STRAPI_URL', value);
        vi.stubEnv('NEXT_PUBLIC_STRAPI_URL', '');
        __setStrapiTransport(async () => {
            throw new Error('Missing STRAPI_URL');
        });

        try {
            await expect(fetchPublishedSlugsStrict('articles', ['t'])).resolves.toEqual([]);
        } finally {
            vi.unstubAllEnvs();
        }
    });
});
