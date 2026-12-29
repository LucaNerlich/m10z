import {cache} from 'react';

import {type StrapiArticle, type StrapiPodcast} from '@/src/lib/strapi/contentTypes';
import {type StrapiAuthor, type StrapiCategoryRef} from '@/src/lib/strapi/media';
import {CACHE_REVALIDATE_CONTENT_PAGE, CACHE_REVALIDATE_DEFAULT} from '@/src/lib/cache/constants';
import {RELATED_CONTENT_TAG, buildAuthorPageTags, bySlugsTag, entityTag, listPageTag, listTag, typeTag} from '@/src/lib/shared/contracts/strapi-contract/tags';
import {readStrapi, type StrapiReadOptions} from '@/src/lib/strapiTransport';
import {type PaginatedResult, type PaginationMeta} from '@/src/lib/strapi/responses';
import {sortByDateDesc} from '@/src/lib/effectiveDate';
import {
    ARTICLE_DETAIL_FIELDS,
    ARTICLE_LIST_FIELDS,
    articleDetailPopulate,
    articleListPopulate,
    articleRelatedPopulate,
    AUTHOR_FIELDS_LIST,
    authorBySlugPopulate,
    authorListPopulate,
    CATEGORY_FIELDS_LIST,
    categoryWithContentPopulate,
    PODCAST_DETAIL_FIELDS,
    PODCAST_LIST_FIELDS,
    podcastDetailPopulate,
    podcastListPopulate,
    podcastRelatedPopulate,
    type StrapiPopulate,
} from '@/src/lib/strapi-queries/populate';
import {buildBySlugQuery, buildBySlugsQuery, buildListQuery, type StrapiContentStatus, type StrapiFilter} from '@/src/lib/strapi-queries/queries';

export type {PaginatedResult, PaginationMeta} from '@/src/lib/strapi/responses';

type FetchListOptions = {
    limit?: number;
    tags?: string[];
};

type FetchPageOptions = {
    page?: number;
    pageSize?: number;
    tags?: string[];
};
// The backend REST config caps pagination at maxLimit: 100 (backend/config/api.ts).
// Chunk sizes must stay at or below that limit or Strapi silently truncates results.
const MAX_SLUGS = 100;

export function normalizePagination(
    meta: {pagination?: Partial<PaginationMeta>} | undefined,
    fallbackPage: number,
    fallbackPageSize: number,
): PaginationMeta {
    const raw = meta?.pagination ?? {};
    const page = Number.isFinite(raw.page) ? Math.max(1, Math.floor(raw.page as number)) : fallbackPage;
    const pageSize =
        Number.isFinite(raw.pageSize) && (raw.pageSize as number) > 0
            ? Math.min(100, Math.floor(raw.pageSize as number))
            : fallbackPageSize;
    const totalRaw = Number.isFinite(raw.total) ? Math.max(0, Math.floor(raw.total as number)) : 0;
    const pageCountRaw =
        Number.isFinite(raw.pageCount) && (raw.pageCount as number) > 0
            ? Math.floor(raw.pageCount as number)
            : pageSize > 0
                ? Math.max(1, Math.ceil(totalRaw / pageSize))
                : 1;

    return {page, pageSize, total: totalRaw, pageCount: pageCountRaw};
}

export function toPaginatedResult<T>(
    res: {data?: T[]; meta?: {pagination?: Partial<PaginationMeta>}},
    requestedPage: number,
    requestedPageSize: number,
): PaginatedResult<T> {
    const pagination = normalizePagination(res.meta, requestedPage, requestedPageSize);
    const items = res.data ?? [];
    const hasNextPage = pagination.page < pagination.pageCount;
    return {items, pagination, hasNextPage};
}

export function clampPage(p: number): number {
    return Math.max(1, Math.floor(p));
}

export function clampPageSize(s: number): number {
    return Math.max(1, Math.min(100, Math.floor(s)));
}

type CollectionResponse<T> = {data: T[]; meta?: {pagination?: Partial<PaginationMeta>}};

function fetchCollection<T>(
    apiPath: string,
    query: string,
    tags: string[],
    options: Omit<StrapiReadOptions, 'tags'> = {},
): Promise<CollectionResponse<T>> {
    return readStrapi<CollectionResponse<T>>(`${apiPath}?${query}`, {revalidate: CACHE_REVALIDATE_DEFAULT, ...options, tags});
}

// ─── Content-type fetchers (articles + podcasts) ─────────────────────────────
//
// Articles and Podcasts are read the same seven ways (by slug, preview by slug,
// paginated list, by-slug list, batched by-slug list, by author, related). A
// ContentDescriptor captures everything that differs between the two — endpoint,
// content-type (used for tags and diagnostics), populate presets, field sets — so the
// read behaviour (batching, tags, pagination, fallbacks) lives in one place instead of
// in mirrored twin functions. The exported per-type fetchers stay the public interface.

const RELATED_CONTENT_LIMIT = 5;

type ContentDescriptor = {
    apiPath: string;
    contentType: 'article' | 'podcast';
    detailPopulate: StrapiPopulate;
    listPopulate: StrapiPopulate;
    relatedPopulate: StrapiPopulate;
    // by-slugs reuses the detail population for Articles (authors are needed there) and
    // the list population for Podcasts; both include author attribution because the
    // category cards render it.
    bySlugsPopulate: StrapiPopulate;
    detailFields: readonly string[];
    listFields: readonly string[];
};

const ARTICLE_DESCRIPTOR: ContentDescriptor = {
    apiPath: '/api/articles',
    contentType: 'article',
    detailPopulate: articleDetailPopulate,
    listPopulate: articleListPopulate,
    relatedPopulate: articleRelatedPopulate,
    bySlugsPopulate: articleDetailPopulate,
    detailFields: ARTICLE_DETAIL_FIELDS,
    listFields: ARTICLE_LIST_FIELDS,
};

const PODCAST_DESCRIPTOR: ContentDescriptor = {
    apiPath: '/api/podcasts',
    contentType: 'podcast',
    detailPopulate: podcastDetailPopulate,
    listPopulate: podcastListPopulate,
    relatedPopulate: podcastRelatedPopulate,
    bySlugsPopulate: podcastListPopulate,
    detailFields: PODCAST_DETAIL_FIELDS,
    listFields: PODCAST_LIST_FIELDS,
};

// Upper bound for one date window; a month has never come close (the busiest had ~20).
const DATE_RANGE_LIMIT = 100;

function createContentFetchers<T>(desc: ContentDescriptor) {
    const {apiPath, contentType} = desc;

    const fetchList = (query: string, tag: string): Promise<T[]> =>
        fetchCollection<T>(apiPath, query, [typeTag(contentType), tag]).then((res) => res.data ?? []);

    const listQuery = (page: number, pageSize: number, filters?: StrapiFilter, populate = desc.listPopulate) =>
        buildListQuery({page, pageSize, sort: ['date:desc'], status: 'published', filters, populate, fields: desc.listFields});

    const bySlugQuery = (slug: string, status: StrapiContentStatus) =>
        buildBySlugQuery({slug, populate: desc.detailPopulate, fields: desc.detailFields, status});

    const bySlug = cache(
        (slug: string): Promise<T | null> =>
            fetchCollection<T>(apiPath, bySlugQuery(slug, 'published'), [typeTag(contentType), entityTag(contentType, slug)], {
                revalidate: CACHE_REVALIDATE_CONTENT_PAGE,
                context: {slug, contentType, populateOptions: desc.detailPopulate},
            }).then((res) => res.data?.[0] ?? null),
    );

    // Draft reads must be privileged: the backend pins anonymous `status=draft`
    // queries to published (#726), so without the API token the preview page can
    // never receive a draft (draft-only entries come back empty → 404).
    const bySlugForPreview = (slug: string, status: StrapiContentStatus = 'draft'): Promise<T | null> =>
        readStrapi<CollectionResponse<T>>(`${apiPath}?${bySlugQuery(slug, status)}`, {
            tags: [],
            auth: 'privileged',
            cache: 'no-store',
            context: {slug, contentType, populateOptions: desc.detailPopulate},
        }).then((res) => res.data?.[0] ?? null);

    const page = cache(async (options: FetchPageOptions = {}): Promise<PaginatedResult<T>> => {
        const safePage = clampPage(options.page ?? 1);
        const pageSize = clampPageSize(options.pageSize ?? 20);
        const tags = options.tags ?? [typeTag(contentType), listPageTag(contentType)];
        const res = await fetchCollection<T>(apiPath, listQuery(safePage, pageSize), tags);
        return toPaginatedResult(res, safePage, pageSize);
    });

    const bySlugs = cache(async (slugs: string[]): Promise<T[]> => {
        if (slugs.length === 0) return [];
        if (slugs.length > MAX_SLUGS) {
            throw new Error(
                `fetchBySlugs(${contentType}): Maximum ${MAX_SLUGS} slugs allowed, but ${slugs.length} were provided. Please batch your requests.`,
            );
        }

        const query = buildBySlugsQuery({
            slugs,
            pageSize: MAX_SLUGS,
            populate: desc.bySlugsPopulate,
            fields: desc.listFields,
            status: 'published',
        });
        return fetchList(query, bySlugsTag(contentType));
    });

    // Splits an over-length slug list into MAX_SLUGS chunks and fans out through the
    // cached by-slugs fetcher, so each chunk is still memoised per request.
    const bySlugsBatched = cache(async (slugs: string[]): Promise<T[]> => {
        if (slugs.length === 0) return [];
        if (slugs.length <= MAX_SLUGS) return bySlugs(slugs);

        const chunks: string[][] = [];
        for (let i = 0; i < slugs.length; i += MAX_SLUGS) {
            chunks.push(slugs.slice(i, i + MAX_SLUGS));
        }
        const batches = await Promise.all(chunks.map((chunk) => bySlugs(chunk)));
        return batches.flat();
    });

    const byAuthorPaginated = cache(
        async (authorSlug: string, page: number, pageSize: number, categorySlug?: string): Promise<PaginatedResult<T>> => {
            const safePage = clampPage(page);
            const safePageSize = clampPageSize(pageSize);
            const query = listQuery(safePage, safePageSize, {
                authors: {slug: {$eq: authorSlug}},
                ...(categorySlug ? {categories: {slug: {$eq: categorySlug}}} : {}),
            });
            const res = await fetchCollection<T>(apiPath, query, buildAuthorPageTags({contentType, authorSlug, categorySlug}), {
                context: {slug: authorSlug, contentType, populateOptions: desc.listPopulate},
            });
            return toPaginatedResult(res, safePage, safePageSize);
        },
    );

    const related = cache(async (categorySlugs: string[], excludeSlug: string): Promise<T[]> => {
        if (categorySlugs.length === 0) return [];
        const filters = {slug: {$ne: excludeSlug}, categories: {slug: {$in: categorySlugs}}};
        return fetchList(listQuery(1, RELATED_CONTENT_LIMIT, filters, desc.relatedPopulate), RELATED_CONTENT_TAG);
    });

    const inDateRange = cache(
        (from: string, to: string): Promise<T[]> =>
            fetchList(listQuery(1, DATE_RANGE_LIMIT, {date: {$gte: from, $lt: to}}), listPageTag(contentType)),
    );

    return {bySlug, bySlugForPreview, page, bySlugsBatched, byAuthorPaginated, related, inDateRange};
}

// `*BySlugsBatched` resolves Statistik reach detail titles; `*InDateRange` returns
// published entries whose `date` lies in `[from, to)` (ISO timestamps), newest first.
export const {
    bySlug: fetchArticleBySlug,
    bySlugForPreview: fetchArticleBySlugForPreview,
    page: fetchArticlesPage,
    bySlugsBatched: fetchArticlesBySlugsBatched,
    byAuthorPaginated: fetchArticlesByAuthorPaginated,
    related: fetchRelatedArticles,
    inDateRange: fetchArticlesInDateRange,
} = createContentFetchers<StrapiArticle>(ARTICLE_DESCRIPTOR);

export const {
    bySlug: fetchPodcastBySlug,
    bySlugForPreview: fetchPodcastBySlugForPreview,
    page: fetchPodcastsPage,
    bySlugsBatched: fetchPodcastsBySlugsBatched,
    byAuthorPaginated: fetchPodcastsByAuthorPaginated,
    related: fetchRelatedPodcasts,
    inDateRange: fetchPodcastsInDateRange,
} = createContentFetchers<StrapiPodcast>(PODCAST_DESCRIPTOR);

// ─── Authors + Categories ──────────────────────────────────────────────────
//
// Authors and categories are read two shared ways (list, by slug) rather than the
// seven article/podcast share, so they get a lighter descriptor covering just those.

type SimpleDescriptor = {
    apiPath: string;
    contentType: 'author' | 'category';
    listPopulate: StrapiPopulate;
    bySlugPopulate: StrapiPopulate;
    fields: readonly string[];
};

function createEntityFetchers<T>(desc: SimpleDescriptor) {
    const {apiPath, contentType, fields} = desc;

    const list = cache((options: FetchListOptions = {}): Promise<T[]> => {
        const query = buildListQuery({
            page: 1,
            pageSize: options.limit ?? 100,
            sort: ['title:asc'],
            populate: desc.listPopulate,
            fields,
        });
        const tags = options.tags ?? [typeTag(contentType), listTag(contentType)];
        return fetchCollection<T>(apiPath, query, tags).then((res) => res.data ?? []);
    });

    const bySlug = cache((slug: string): Promise<T | null> => {
        const query = buildBySlugQuery({slug, populate: desc.bySlugPopulate, fields});
        return fetchCollection<T>(apiPath, query, [typeTag(contentType), entityTag(contentType, slug)], {
            revalidate: CACHE_REVALIDATE_CONTENT_PAGE,
            context: {slug, contentType, populateOptions: desc.bySlugPopulate},
        }).then((res) => res.data?.[0] ?? null);
    });

    return {list, bySlug};
}

// ─── Authors ───────────────────────────────────────────────────────────────

/** Minimal shape of the article/podcast teasers populated into author/category responses. */
type NestedContentTeaser = {
    slug: string;
    publishedAt?: string | null;
    title: string;
    date?: string | null;
    categories?: StrapiCategoryRef[];
};

export type StrapiAuthorWithContent = StrapiAuthor & {
    articles?: NestedContentTeaser[];
    podcasts?: NestedContentTeaser[];
};

const AUTHOR_DESCRIPTOR: SimpleDescriptor = {
    apiPath: '/api/authors',
    contentType: 'author',
    listPopulate: authorListPopulate,
    bySlugPopulate: authorBySlugPopulate,
    fields: AUTHOR_FIELDS_LIST,
};

export const {list: fetchAuthorsList, bySlug: fetchAuthorBySlug} =
    createEntityFetchers<StrapiAuthorWithContent>(AUTHOR_DESCRIPTOR);

// ─── Categories ────────────────────────────────────────────────────────────

export type StrapiCategoryWithContent = StrapiCategoryRef & {
    id: number;
    slug: string;
    date?: string | null;
    articles?: NestedContentTeaser[];
    podcasts?: NestedContentTeaser[];
};

export type CategoryPageData = {
    category: StrapiCategoryWithContent;
    articles: StrapiArticle[];
    podcasts: StrapiPodcast[];
};

const CATEGORY_DESCRIPTOR: SimpleDescriptor = {
    apiPath: '/api/categories',
    contentType: 'category',
    listPopulate: categoryWithContentPopulate,
    bySlugPopulate: categoryWithContentPopulate,
    fields: CATEGORY_FIELDS_LIST,
};

export const {list: fetchCategoriesWithContent, bySlug: fetchCategoryBySlug} =
    createEntityFetchers<StrapiCategoryWithContent>(CATEGORY_DESCRIPTOR);

export const fetchCategoryPageData = cache(async (slug: string): Promise<CategoryPageData | null> => {
    const category = await fetchCategoryBySlug(slug);
    if (!category) return null;

    const articleSlugs = category.articles?.map((a) => a.slug).filter(Boolean) ?? [];
    const podcastSlugs = category.podcasts?.map((p) => p.slug).filter(Boolean) ?? [];

    // No fallback here: failures propagate to the route boundary (the category
    // page logs them via getErrorMessage and renders notFound) instead of
    // silently rendering an existing category as empty.
    const [articles, podcasts] = await Promise.all([
        fetchArticlesBySlugsBatched(articleSlugs),
        fetchPodcastsBySlugsBatched(podcastSlugs),
    ]);

    return {
        category,
        articles: sortByDateDesc(articles),
        podcasts: sortByDateDesc(podcasts),
    };
});

