import {type Metadata} from 'next';
import {loadSlugPage} from '@/src/lib/slugPage';
import {fetchCategoryBySlug, fetchCategoryPageData} from '@/src/lib/strapiContent';
import {buildContentSlugMetadata} from '@/src/lib/metadata/contentSlugMetadata';
import {ContentGrid} from '@/src/components/ContentGrid';
import {ArticleCard} from '@/src/components/ArticleCard';
import {PodcastCard} from '@/src/components/PodcastCard';

import {EmptyState} from '@/src/components/EmptyState';
import {generateBreadcrumbJsonLd} from '@/src/lib/jsonld/breadcrumb';
import {generateCategoryJsonLd} from '@/src/lib/jsonld/category';
import {fetchPublishedSlugs} from '@/src/lib/publishedSlugs';
import {sitemapTag} from '@/src/lib/shared/contracts/strapi-contract/tags';
import {type SlugPageParams} from '@/src/lib/params';
import {JsonLdScripts} from '@/src/components/JsonLdScripts';
import styles from './page.module.css';

/**
 * Pre-generate static params for all published categories at build time.
 * `fetchPublishedSlugs` degrades to the entries collected so far (possibly
 * empty) when the CMS is unreachable, allowing ISR at runtime.
 */
export async function generateStaticParams() {
    const entries = await fetchPublishedSlugs('categories', [sitemapTag('categories')]);
    return entries.map(({slug}) => ({slug}));
}

/**
 * Builds metadata for a category page based on the route `slug`.
 *
 * Fetches the category by slug and constructs title, description, canonical alternates,
 * Open Graph (including locale, siteName, url, images), Twitter card data, and robots directives.
 *
 * @param params - Route parameters object. Expects `params.slug` to identify the category.
 * @returns The assembled `Metadata` for the category page (title, description, alternates, `openGraph`, `twitter`, and `robots`).
 */
export async function generateMetadata({params}: SlugPageParams): Promise<Metadata> {
    return buildContentSlugMetadata({
        params,
        canonicalPath: (slug) => `/kategorien/${slug}`,
        contentLabel: 'category',
        fetchBySlug: fetchCategoryBySlug,
        getTitle: (category) => category.title || category.slug || 'Kategorie',
        getDescription: (category) => category.description || undefined,
        getMetadataExtras: () => ({
            robots: {index: true, follow: true},
        }),
    });
}

/**
 * Renders the category detail page for a validated route slug.
 *
 * Validates the incoming `slug` route parameter and returns a 404 page when the slug is invalid; otherwise renders the category detail JSX.
 *
 * @param params - An object providing route parameters (must include `slug`)
 * @returns The page's JSX content when `slug` is valid; invokes a 404 response when `slug` is invalid
 */
export default async function CategoryDetailPage({params}: SlugPageParams) {
    const {slug, data: pageData} = await loadSlugPage(params, 'category', fetchCategoryPageData);
    const {category, articles: sortedArticles, podcasts: sortedPodcasts} = pageData;
    const title = category.title ?? category.slug ?? 'Kategorie';

    const breadcrumbJsonLd = generateBreadcrumbJsonLd([
        {name: 'Startseite', path: '/'},
        {name: 'Kategorien', path: '/kategorien'},
        {name: title, path: `/kategorien/${slug}`},
    ]);

    const categoryJsonLd = generateCategoryJsonLd({
        title,
        description: category.description ?? undefined,
        slug,
        articleSlugs: sortedArticles.map((a) => a.slug),
        podcastSlugs: sortedPodcasts.map((p) => p.slug),
    });

    return (
        <div data-list-page>
            <JsonLdScripts
                entries={[
                    {id: `jsonld-breadcrumb-${slug}`, jsonLd: breadcrumbJsonLd},
                    {id: `jsonld-category-${slug}`, jsonLd: categoryJsonLd},
                ]}
            />
            <header className={styles.header}>
                <h1 className={styles.title}>{title}</h1>
                {category.description ? (
                    <p className={styles.description}>
                        {category.description}
                    </p>
                ) : null}
            </header>

            {sortedArticles.length > 0 ? (
                <section>
                    <h2>{`Artikel (${sortedArticles.length})`}</h2>
                    <ContentGrid gap="comfortable">
                        {sortedArticles.map((article) => (
                            <ArticleCard key={article.slug} article={article} showAuthors={true}
                                         showCategories={false} />
                        ))}
                    </ContentGrid>
                </section>
            ) : null}

            {sortedPodcasts.length > 0 ? (
                <section>
                    <h2>{`Podcasts (${sortedPodcasts.length})`}</h2>
                    <ContentGrid gap="comfortable">
                        {sortedPodcasts.map((podcast) => (
                            <PodcastCard key={podcast.slug} podcast={podcast} showAuthors={true}
                                         showCategories={false} />
                        ))}
                    </ContentGrid>
                </section>
            ) : null}

            {sortedArticles.length === 0 && sortedPodcasts.length === 0 ? (
                <EmptyState message="Keine Inhalte in dieser Kategorie gefunden." />
            ) : null}
        </div>
    );
}
