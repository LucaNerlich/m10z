import {type Metadata} from 'next';
import {Suspense} from 'react';

import {ArticleCard} from '@/src/components/ArticleCard';
import {ContentListPage} from '@/src/components/ContentListPage';
import {ContentListSkeleton} from '@/src/components/ContentListSkeleton';
import {parsePageParam, type PageSearchParams} from '@/src/lib/params';
import {fetchArticlesPage} from '@/src/lib/strapiContent';
import {buildStaticListMetadata} from '@/src/lib/metadata/staticListMetadata';

export async function generateMetadata({
    searchParams,
}: {
    searchParams?: Promise<PageSearchParams>;
}): Promise<Metadata> {
    const sp = await Promise.resolve(searchParams ?? {});
    const page = parsePageParam(sp);
    return buildStaticListMetadata({
        title: 'Artikel',
        description:
            'Alle Artikel von Mindestens 10 Zeichen. Lesen Sie unsere Beiträge zu Gaming, Organisationskultur, HR-Themen und mehr.',
        path: page > 1 ? `/artikel?page=${page}` : '/artikel',
        ogImageAlt: 'Artikel auf Mindestens 10 Zeichen',
    });
}

/**
 * Renders the article listing page for the /artikel route.
 *
 * Wraps the ContentListPage component in a Suspense boundary and provides a skeleton fallback.
 *
 * @returns The JSX element that displays the article list page.
 */
export default function ArticlePage({
                                        searchParams,
                                    }: {
    searchParams?: Promise<PageSearchParams>;
}) {
    return (
        <Suspense fallback={<ContentListSkeleton title="Artikel" />}>
            <ContentListPage
                title="Artikel"
                basePath="/artikel"
                searchParams={searchParams}
                fetchPage={fetchArticlesPage}
                renderCard={(article) => (
                    <ArticleCard key={article.slug} article={article} showAuthors={true} showCategories={true} />
                )}
            />
        </Suspense>
    );
}
