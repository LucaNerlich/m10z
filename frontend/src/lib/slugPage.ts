import {notFound} from 'next/navigation';

import {getErrorMessage, isNotFoundError} from '@/src/lib/errors';
import {type SlugParams} from '@/src/lib/params';
import {validateSlugSafe} from '@/src/lib/security/slugValidation';
import {fetchRelatedArticles, fetchRelatedPodcasts} from '@/src/lib/strapiContent';
import {type StrapiCategoryRef} from '@/src/lib/strapi/media';
import {logSlugFetchError, transientPageFallback} from '@/src/lib/transientPageFallback';

/** Resolves and validates the route slug; an invalid slug is a 404. */
export async function requireSlug(params: Promise<SlugParams>): Promise<string> {
    const {slug: rawSlug} = await params;
    const slug = validateSlugSafe(rawSlug);
    if (!slug) notFound();
    return slug;
}

/**
 * Loads the entity behind a `[slug]` page. Invalid slugs and missing entities
 * are 404s. Other fetch failures are logged and rethrown at runtime so ISR keeps
 * the last good page; during `next build` they degrade to a 404.
 *
 * With `notFoundErrorsAreMissing`, a thrown 404-like error counts as absence.
 */
export async function loadSlugPage<T>(
    params: Promise<SlugParams>,
    label: string,
    fetchBySlug: (slug: string) => Promise<T | null>,
    notFoundErrorsAreMissing = false,
): Promise<{slug: string; data: T}> {
    const slug = await requireSlug(params);
    let data: T | null;
    try {
        data = await fetchBySlug(slug);
    } catch (error) {
        if (notFoundErrorsAreMissing && isNotFoundError(error)) notFound();
        logSlugFetchError(error, label, slug);
        return transientPageFallback(error, () => notFound());
    }
    if (!data) notFound();
    return {slug, data};
}

/**
 * Related content is optional enrichment: a failure here must not take the
 * whole page down, but it must stay observable.
 */
export async function loadRelatedContent(slug: string, categories: StrapiCategoryRef[] | undefined) {
    const categorySlugs = (categories?.map((c) => c.slug).filter(Boolean) as string[]) ?? [];
    const load = <T>(label: string, fetchRelated: (slugs: string[], exclude: string) => Promise<T[]>) =>
        fetchRelated(categorySlugs, slug).catch((error: unknown): T[] => {
            console.error(`Failed to fetch related ${label} for slug "${slug}":`, getErrorMessage(error));
            return [];
        });
    const [articles, podcasts] = await Promise.all([
        load('articles', fetchRelatedArticles),
        load('podcasts', fetchRelatedPodcasts),
    ]);
    return {articles, podcasts};
}
