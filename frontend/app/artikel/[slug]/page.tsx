import {type Metadata} from 'next';

import {loadRelatedContent, loadSlugPage} from '@/src/lib/slugPage';
import {getEffectiveDate} from '@/src/lib/effectiveDate';
import {fetchArticleBySlug} from '@/src/lib/strapiContent';
import {buildContentSlugMetadata} from '@/src/lib/metadata/contentSlugMetadata';
import {deriveContentDescription} from '@/src/lib/metadata/excerpt';
import {formatIso8601Date} from '@/src/lib/jsonld/helpers';
import {ArticleDetail} from '@/src/components/ArticleDetail';
import {RelatedContent} from '@/src/components/RelatedContent';
import {type SlugPageParams} from '@/src/lib/params';

/**
 * Detail pages render on demand and stay cached via ISR. Enumerating every
 * published slug here made `next build` prerender the whole CMS archive.
 */
export function generateStaticParams() {
    return [];
}

/**
 * Build OpenGraph, Twitter, author, and alternate metadata for an article identified by slug.
 *
 * @param params - Page route params containing a `slug` that identifies the article
 * @returns A Metadata object with `title`, `description`, `alternates` (canonical URL), `openGraph` (type 'article', `locale`, `siteName`, `url`, `title`, `description`, `images`, `publishedTime`, `modifiedTime`, `authors`), `twitter` (card, `title`, `description`, `images`), and `authors`; or an empty object if the slug is invalid or the article cannot be found.
 */
export async function generateMetadata({params}: SlugPageParams): Promise<Metadata> {
    return buildContentSlugMetadata({
        params,
        canonicalPath: (slug) => `/artikel/${slug}`,
        contentLabel: 'article',
        fetchBySlug: fetchArticleBySlug,
        getTitle: (article) => article.title,
        getDescription: (article) => deriveContentDescription(article.description, article.content),
        ogType: 'article',
        getAuthors: (article) => article.authors?.map((a) => a.title).filter(Boolean) as string[] | undefined,
        getOpenGraphExtras: (article) => ({
            publishedTime: formatIso8601Date(getEffectiveDate(article)),
            modifiedTime: formatIso8601Date(article.publishedAt),
            authors: article.authors?.map((a) => a.title).filter(Boolean) as string[] | undefined,
        }),
    });
}

/**
 * Render the article detail page for the given slug.
 *
 * Fetches the article server-side and returns the ArticleDetail client component. If the slug is invalid, the article does not exist, or a fetch error/404 occurs, this will trigger a 404 response via `notFound()`.
 *
 * @returns The React element that renders the article detail view, or triggers a 404 response.
 */
export default async function ArticleDetailPage({params}: SlugPageParams) {
    const {slug, data: article} = await loadSlugPage(params, 'article', fetchArticleBySlug, true);
    const related = await loadRelatedContent(slug, article.categories);

    return (
        <>
            <ArticleDetail slug={slug} article={article} />
            <RelatedContent {...related} />
        </>
    );
}
