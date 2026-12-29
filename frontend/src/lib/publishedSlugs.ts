import {readStrapi} from '@/src/lib/strapiTransport';
import {type StrapiCollectionResponse} from '@/src/lib/strapi/responses';
import {buildSlugIndexQuery} from '@/src/lib/strapi-queries/queries';
import {CACHE_REVALIDATE_DEFAULT} from '@/src/lib/cache/constants';
import {getErrorMessage} from '@/src/lib/errors';

type StrapiSlugItem = {
    slug: string;
    updatedAt?: string | null;
    publishedAt?: string | null;
};

export type PublishedSlugEntry = {slug: string; lastModified?: string};

async function collectPublishedSlugs(
    endpoint: string,
    tags: string[],
    requireComplete: boolean,
): Promise<PublishedSlugEntry[]> {
    // A CMS-less build (CI) has nothing to fetch; keep prerendering. A
    // configured but failing CMS is the case that must not cache truncation.
    const cmsConfigured = Boolean(
        process.env.STRAPI_URL?.trim() || process.env.NEXT_PUBLIC_STRAPI_URL?.trim(),
    );
    const pageSize = 100;
    let page = 1;
    const entries: PublishedSlugEntry[] = [];

    while (true) {
        const query = buildSlugIndexQuery({page, pageSize});

        let res: StrapiCollectionResponse<StrapiSlugItem>;
        try {
            res = await readStrapi<StrapiCollectionResponse<StrapiSlugItem>>(`/api/${endpoint}?${query}`, {
                tags,
                // Without an explicit revalidate the fetch is uncached (Next 15+),
                // making the tags inert and hammering Strapi on every sitemap
                // regeneration.
                revalidate: CACHE_REVALIDATE_DEFAULT,
            });
        } catch (error) {
            if (requireComplete && cmsConfigured) throw error;
            // CMS unreachable: callers that must keep a partial list (static
            // params) degrade to the entries collected so far.
            console.error(`fetchPublishedSlugs(${endpoint}): ${getErrorMessage(error)}`);
            break;
        }

        const data = Array.isArray(res.data) ? res.data : [];
        data.forEach(({slug, updatedAt, publishedAt}) => {
            if (!slug || !publishedAt) return;
            entries.push({slug, lastModified: updatedAt ?? publishedAt ?? undefined});
        });

        const pagination = res.meta?.pagination;
        const done =
            !pagination ||
            (pagination.page ?? 0) >= (pagination.pageCount ?? 0) ||
            data.length === 0;
        if (done) break;
        page++;
    }

    return entries;
}

/**
 * Degrading read: returns the entries collected before the first failure. Use
 * it where a partial list is better than none (static params).
 */
export function fetchPublishedSlugs(
    endpoint: string,
    tags: string[],
): Promise<PublishedSlugEntry[]> {
    return collectPublishedSlugs(endpoint, tags, false);
}

/**
 * Strict read: throws when a page fails, so the sitemap render can
 * keep the previous cached artifact instead of caching a truncated list.
 */
export function fetchPublishedSlugsStrict(
    endpoint: string,
    tags: string[],
): Promise<PublishedSlugEntry[]> {
    return collectPublishedSlugs(endpoint, tags, true);
}
