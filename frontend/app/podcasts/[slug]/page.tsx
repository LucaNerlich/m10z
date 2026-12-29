import {type Metadata} from 'next';

import {loadRelatedContent, loadSlugPage} from '@/src/lib/slugPage';
import {fetchPodcastBySlug} from '@/src/lib/strapiContent';
import {buildContentSlugMetadata} from '@/src/lib/metadata/contentSlugMetadata';
import {deriveContentDescription} from '@/src/lib/metadata/excerpt';
import {PodcastDetail} from '@/src/components/PodcastDetail';
import {RelatedContent} from '@/src/components/RelatedContent';
import {fetchPublishedSlugs} from '@/src/lib/publishedSlugs';
import {type SlugPageParams} from '@/src/lib/params';
import {typeTag} from '@/src/lib/shared/contracts/strapi-contract/tags';
/**
 * Pre-generate static params for all published podcasts at build time.
 * `fetchPublishedSlugs` degrades to the entries collected so far (possibly
 * empty) when the CMS is unreachable, allowing ISR at runtime.
 */
export async function generateStaticParams() {
    const entries = await fetchPublishedSlugs('podcasts', [typeTag('podcast')]);
    return entries.map(({slug}) => ({slug}));
}

/**
 * Generate page metadata for a podcast episode identified by the route slug.
 *
 * Fetches the episode referenced by `params.slug` and, if found, produces metadata
 * containing the page title, description, canonical alternate URL, OpenGraph article
 * data (including `locale: 'de_DE'`, `siteName`, `url`, `title`, `description`, and `images`)
 * and Twitter card fields. Returns an empty object when the slug is invalid or the episode
 * cannot be found.
 *
 * @param params - Route params resolving to an object with a `slug` string
 * @returns A Metadata object with title, description, alternates.canonical, `openGraph`, and `twitter` fields, or an empty object if metadata cannot be generated
 */
export async function generateMetadata({params}: SlugPageParams): Promise<Metadata> {
    return buildContentSlugMetadata({
        params,
        canonicalPath: (slug) => `/podcasts/${slug}`,
        contentLabel: 'podcast',
        fetchBySlug: fetchPodcastBySlug,
        getTitle: (episode) => episode.title,
        getDescription: (episode) => deriveContentDescription(episode.description, episode.shownotes),
        ogType: 'article',
    });
}

/**
 * Render the podcast episode detail page for the given route slug; if the slug is invalid or the episode is not found, return a 404.
 *
 * @param params - Route parameters object containing the `slug` string
 * @returns The `PodcastDetail` React element for the resolved episode
 */
export default async function PodcastDetailPage({params}: SlugPageParams) {
    const {slug, data: episode} = await loadSlugPage(params, 'podcast', fetchPodcastBySlug, true);
    const related = await loadRelatedContent(slug, episode.categories);

    return (
        <>
            <PodcastDetail slug={slug} podcast={episode} />
            <RelatedContent {...related} />
        </>
    );
}
