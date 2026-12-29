import {type Metadata} from 'next';
import {notFound} from 'next/navigation';
import {type ReactNode} from 'react';

import {
    fetchArticlesByAuthorPaginated,
    fetchAuthorBySlug,
    fetchPodcastsByAuthorPaginated,
} from '@/src/lib/strapiContent';
import {requireSlug} from '@/src/lib/slugPage';
import {buildContentSlugMetadata} from '@/src/lib/metadata/contentSlugMetadata';
import {logSlugFetchError, transientPageFallback} from '@/src/lib/transientPageFallback';
import {ContentGrid} from '@/src/components/ContentGrid';
import {ArticleCard} from '@/src/components/ArticleCard';
import {PodcastCard} from '@/src/components/PodcastCard';
import {AuthorHeader} from '@/src/components/AuthorHeader';

import {EmptyState} from '@/src/components/EmptyState';
import {sortByDateDesc} from '@/src/lib/effectiveDate';
import {AuthorNav} from '@/src/components/AuthorNav';
import Link from 'next/link';
import {Tag} from '@/src/components/Tag';
import {computeAuthorContentStats, type AuthorContentStats} from '@/src/lib/authorContentStats';
import {generateBreadcrumbJsonLd} from '@/src/lib/jsonld/breadcrumb';
import {generateAuthorProfileJsonLd} from '@/src/lib/jsonld/author';
import {fetchPublishedSlugs} from '@/src/lib/publishedSlugs';
import {type SlugPageParams} from '@/src/lib/params';
import {sitemapTag} from '@/src/lib/shared/contracts/strapi-contract/tags';
import {JsonLdScripts} from '@/src/components/JsonLdScripts';
import styles from './page.module.css';

/**
 * Pre-generate static params for all published authors at build time.
 * `fetchPublishedSlugs` degrades to the entries collected so far (possibly
 * empty) when the CMS is unreachable, allowing ISR at runtime.
 */
export async function generateStaticParams() {
    const entries = await fetchPublishedSlugs('authors', [sitemapTag('authors')]);
    return entries.map(({slug}) => ({slug}));
}

/**
 * Generate page metadata (title, description, Open Graph and Twitter cards) for an author page identified by slug.
 *
 * If the slug is invalid or no matching author is found, returns an empty metadata object.
 *
 * @param params - An object (awaitable) whose resolved `slug` value identifies the author route.
 * @returns A `Metadata` object containing the page `title`, `description`, canonical alternate URL, `openGraph` data (type `'profile'`, `locale: 'de_DE'`, `siteName`, URL, `title`, `description`, and `images` when available) and `twitter` card data; or an empty object if no valid slug or author is found.
 */
export async function generateMetadata({params}: SlugPageParams): Promise<Metadata> {
    return buildContentSlugMetadata({
        params,
        canonicalPath: (slug) => `/team/${slug}`,
        contentLabel: 'author',
        fetchBySlug: fetchAuthorBySlug,
        getTitle: (author) => author.title || 'Autor',
        getDescription: (author) => author.description || undefined,
        ogType: 'profile',
        twitterCard: 'summary',
        getMediaSource: (author) => ({title: author.title, cover: author.avatar, banner: null}),
    });
}

type AuthorSectionProps = {
    path: string;
    label: string;
    total: number;
    categories: AuthorContentStats['articles']['categories'];
    cards: ReactNode[];
};

function AuthorSection({path, label, total, categories, cards}: AuthorSectionProps) {
    if (!(total > 0)) return null;
    return (
        <section>
            <h2>{`${label} (${total})`}</h2>
            <div className={styles.summaryRow}>
                {categories.slice(0, 6).map((c) => (
                    <Link
                        key={c.slug}
                        href={`${path}?category=${encodeURIComponent(c.slug)}`}
                        className={styles.categoryLink}
                    >
                        <Tag>{c.title} ({c.count})</Tag>
                    </Link>
                ))}
                <div className={styles.viewAll}>
                    <Link href={path}>Alle ansehen</Link>
                </div>
            </div>
            {cards.length > 0 ? (
                <ContentGrid gap="comfortable">{cards}</ContentGrid>
            ) : (
                <EmptyState
                    message={`${label} konnten gerade nicht geladen werden. Bitte später erneut versuchen.`} />
            )}
        </section>
    );
}

/**
 * Render the author page for the given route slug.
 *
 * Validates the slug and, if a matching author exists, resolves the author's avatar URL and renders the author's profile including title, optional description, and optional lists of articles and podcasts. If the slug is invalid or no author is found, the function triggers Next.js's notFound response.
 *
 * @param params - A promise resolving to route parameters containing the `slug` string.
 * @returns The page's JSX element containing the author's profile and any associated articles or podcasts.
 */
export default async function AuthorPage({params}: SlugPageParams) {
    const slug = await requireSlug(params);

    let author;
    try {
        author = await fetchAuthorBySlug(slug);
    } catch (error) {
        logSlugFetchError(error, 'author', slug);

        // Transient failure, not a genuine absence: at runtime the error is rethrown so
        // Next's ISR keeps serving the last successfully cached page instead of caching
        // the fallback panel; during `next build` the friendly fallback is shown.
        return transientPageFallback(error, () => (
            <div data-list-page>
                <section>
                    <h1>Team</h1>
                    <EmptyState message="Dieses Teammitglied konnte gerade nicht geladen werden. Bitte später erneut versuchen." />
                </section>
            </div>
        ));
    }
    if (!author) return notFound();

    // Fetch a limited page for previews + category signal; totals come from pagination meta.
    const previewFetchPageSize = 20;
    const previewRenderLimit = 4;

    const [articlesResult, podcastsResult] = await Promise.allSettled([
        fetchArticlesByAuthorPaginated(slug, 1, previewFetchPageSize),
        fetchPodcastsByAuthorPaginated(slug, 1, previewFetchPageSize),
    ]);

    const articlesPage = articlesResult.status === 'fulfilled' ? articlesResult.value : null;
    const podcastsPage = podcastsResult.status === 'fulfilled' ? podcastsResult.value : null;

    if (articlesResult.status === 'rejected') {
        console.error('Failed to fetch articles for author:', articlesResult.reason);
    }
    if (podcastsResult.status === 'rejected') {
        console.error('Failed to fetch podcasts for author:', podcastsResult.reason);
    }

    // Category counts should reflect ALL author content (not just the preview page).
    const allAuthorArticles = (author.articles ?? []).filter((a) => Boolean(a.publishedAt));
    const allAuthorPodcasts = (author.podcasts ?? []).filter((p) => Boolean(p.publishedAt));
    const stats = computeAuthorContentStats(allAuthorArticles, allAuthorPodcasts);

    const sortedArticles = sortByDateDesc(articlesPage?.items ?? []).slice(0, previewRenderLimit);
    const sortedPodcasts = sortByDateDesc(podcastsPage?.items ?? []).slice(0, previewRenderLimit);

    const articleTotal = articlesPage?.pagination.total ?? stats.articles.total;
    const podcastTotal = podcastsPage?.pagination.total ?? stats.podcasts.total;

    const breadcrumbJsonLd = generateBreadcrumbJsonLd([
        {name: 'Startseite', path: '/'},
        {name: 'Team', path: '/team'},
        {name: author.title || 'Autor', path: `/team/${slug}`},
    ]);

    const profileJsonLd = generateAuthorProfileJsonLd(author);

    return (
        <div data-list-page>
            <JsonLdScripts
                entries={[
                    {id: `jsonld-breadcrumb-${slug}`, jsonLd: breadcrumbJsonLd},
                    {id: `jsonld-profile-${slug}`, jsonLd: profileJsonLd},
                ]}
            />
            <AuthorHeader author={author} />
            <AuthorNav authorSlug={slug} activeSection="overview" />

            <AuthorSection
                path={`/team/${slug}/artikel`}
                label="Artikel"
                total={articleTotal}
                categories={stats.articles.categories}
                cards={sortedArticles.map((article) => (
                    <ArticleCard key={article.slug} article={article} showAuthors={false} showCategories={true} />
                ))}
            />

            <AuthorSection
                path={`/team/${slug}/podcasts`}
                label="Podcasts"
                total={podcastTotal}
                categories={stats.podcasts.categories}
                cards={sortedPodcasts.map((podcast) => (
                    <PodcastCard key={podcast.slug} podcast={podcast} showAuthors={false} showCategories={true} />
                ))}
            />

            {articleTotal === 0 && podcastTotal === 0 ? (
                <EmptyState message="Keine Inhalte von diesem Autor gefunden." />
            ) : null}
        </div>
    );
}
