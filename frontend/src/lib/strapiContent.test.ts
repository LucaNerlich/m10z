import {afterEach, describe, expect, test} from 'vitest';

import * as content from './strapiContent';
import {clampPage, clampPageSize, fetchArticleBySlugForPreview, fetchPodcastBySlugForPreview, normalizePagination, toPaginatedResult} from './strapiContent';
import {__resetStrapiTransport, __setStrapiTransport, type StrapiRequest} from '@/src/lib/strapiTransport';
import {buildAuthorPageTags, bySlugsTag, entityTag, listPageTag, listTag, RELATED_CONTENT_TAG, typeTag} from '@/src/lib/shared/contracts/strapi-contract/tags';
describe('clampPage', () => {
    test.each([
        [0, 1],
        [-5, 1],
        [1, 1],
        [2.9, 2],
        [3, 3],
    ])('%d → %d', (input, expected) => {
        expect(clampPage(input)).toBe(expected);
    });
});

describe('clampPageSize', () => {
    test.each([
        [0, 1],
        [-1, 1],
        [1, 1],
        [50, 50],
        [100, 100],
        [200, 100],
        [250, 100],
        [20.7, 20],
    ])('%d → %d', (input, expected) => {
        expect(clampPageSize(input)).toBe(expected);
    });
});

describe('normalizePagination', () => {
    test('uses fallbacks when meta is missing', () => {
        expect(normalizePagination(undefined, 2, 25)).toEqual({page: 2, pageSize: 25, total: 0, pageCount: 1});
    });

    test('clamps pageSize to the backend maxLimit (100)', () => {
        expect(normalizePagination({pagination: {pageSize: 500}}, 1, 20).pageSize).toBe(100);
    });

    test('derives pageCount from total/pageSize when absent', () => {
        expect(normalizePagination({pagination: {page: 1, pageSize: 10, total: 25}}, 1, 10).pageCount).toBe(3);
    });

    test('honors an explicit pageCount', () => {
        expect(
            normalizePagination({pagination: {page: 1, pageSize: 10, total: 25, pageCount: 5}}, 1, 10).pageCount,
        ).toBe(5);
    });
});

describe('toPaginatedResult', () => {
    test('hasNextPage is true when page < pageCount', () => {
        const r = toPaginatedResult({
            data: [1, 2],
            meta: {pagination: {page: 1, pageSize: 2, total: 6, pageCount: 3}},
        }, 1, 2);
        expect(r.items).toEqual([1, 2]);
        expect(r.hasNextPage).toBe(true);
    });

    test('hasNextPage is false on the last page; items default to []', () => {
        const r = toPaginatedResult({meta: {pagination: {page: 3, pageSize: 2, total: 6, pageCount: 3}}}, 3, 2);
        expect(r.items).toEqual([]);
        expect(r.hasNextPage).toBe(false);
    });
});

describe('buildAuthorPageTags', () => {
    test('builds the base hierarchy without a category', () => {
        expect(buildAuthorPageTags({contentType: 'article', authorSlug: 'jane'})).toEqual([
            'strapi:article',
            'strapi:article:list',
            'strapi:author',
            'strapi:author:jane',
            'strapi:article:list:author:jane',
            'strapi:article:list:author:jane:page',
        ]);
    });

    test('adds category tags when a category is given', () => {
        const tags = buildAuthorPageTags({contentType: 'podcast', authorSlug: 'jane', categorySlug: 'news'});
        expect(tags).toContain('strapi:category');
        expect(tags).toContain('strapi:category:news');
        expect(tags).toContain('strapi:podcast:list:author:jane:category:news');
        expect(tags).toContain('strapi:podcast:list:author:jane:category:news:page');
    });
});

function capture(data: unknown[] = []): StrapiRequest[] {
    const seen: StrapiRequest[] = [];
    __setStrapiTransport(async <T>(req: StrapiRequest): Promise<T> => {
        seen.push(req);
        return {data} as T;
    });
    return seen;
}

afterEach(() => {
    __resetStrapiTransport();
});

describe('preview fetches', () => {
    test.each([
        ['articles', fetchArticleBySlugForPreview],
        ['podcasts', fetchPodcastBySlugForPreview],
    ])('a draft %s preview read is privileged, uncached and asks for status=draft', async (endpoint, load) => {
        const seen = capture([{slug: 'x'}]);

        const entry = await load('x', 'draft');

        expect(entry).toEqual({slug: 'x'});
        expect(seen).toHaveLength(1);
        // The backend pins anonymous `status=draft` queries to published (#726), so a
        // preview that does not send the API token can never receive a draft.
        expect(seen[0].auth).toBe('privileged');
        expect(seen[0].cache).toEqual({mode: 'no-store', tags: []});
        expect(seen[0].path).toContain(`/api/${endpoint}?`);
        expect(seen[0].path).toContain('status=draft');
    });
});

describe('content fetchers', () => {
    test.each([
        ['article', 'articles', content.fetchArticleBySlug, content.fetchArticlesPage, content.fetchArticlesBySlugsBatched,
            content.fetchArticlesByAuthorPaginated, content.fetchRelatedArticles, content.fetchArticlesInDateRange],
        ['podcast', 'podcasts', content.fetchPodcastBySlug, content.fetchPodcastsPage, content.fetchPodcastsBySlugsBatched,
            content.fetchPodcastsByAuthorPaginated, content.fetchRelatedPodcasts, content.fetchPodcastsInDateRange],
    ] as const)('%s reads keep their endpoint, cache tags and revalidate', async (
        type, endpoint, bySlug, page, bySlugs, byAuthor, related, inDateRange,
    ) => {
        const seen = capture();
        await bySlug('x');
        await page();
        await bySlugs(['x']);
        await byAuthor('jane', 1, 10);
        await related(['news'], 'x');
        await inDateRange('2026-01-01', '2026-02-01');

        expect(seen.every((req) => req.path.startsWith(`/api/${endpoint}?`) && req.auth === 'public')).toBe(true);
        expect(seen.map((req) => req.cache)).toEqual([
            {mode: 'tags', tags: [typeTag(type), entityTag(type, 'x')], revalidate: 900},
            {mode: 'tags', tags: [typeTag(type), listPageTag(type)], revalidate: 3600},
            {mode: 'tags', tags: [typeTag(type), bySlugsTag(type)], revalidate: 3600},
            {mode: 'tags', tags: buildAuthorPageTags({contentType: type, authorSlug: 'jane'}), revalidate: 3600},
            {mode: 'tags', tags: [typeTag(type), RELATED_CONTENT_TAG], revalidate: 3600},
            {mode: 'tags', tags: [typeTag(type), listPageTag(type)], revalidate: 3600},
        ]);
    });

    test.each([
        ['author', 'authors', content.fetchAuthorsList, content.fetchAuthorBySlug],
        ['category', 'categories', content.fetchCategoriesWithContent, content.fetchCategoryBySlug],
    ] as const)('%s reads keep their endpoint, cache tags and revalidate', async (type, endpoint, list, bySlug) => {
        const seen = capture();
        await list();
        await bySlug('x');

        expect(seen.every((req) => req.path.startsWith(`/api/${endpoint}?`))).toBe(true);
        expect(seen.map((req) => req.cache)).toEqual([
            {mode: 'tags', tags: [typeTag(type), listTag(type)], revalidate: 3600},
            {mode: 'tags', tags: [typeTag(type), entityTag(type, 'x')], revalidate: 900},
        ]);
    });
});
