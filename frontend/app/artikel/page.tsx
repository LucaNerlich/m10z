import {type Metadata} from 'next';
import {Suspense} from 'react';

import {ArticleListPage} from '@/src/components/ArticleListPage';
import {ContentListSkeleton} from '@/src/components/ContentListSkeleton';
import {parsePageParam, type PageSearchParams} from '@/src/lib/params';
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
 * Wraps the ArticleListPage component in a Suspense boundary and provides a skeleton fallback.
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
            <ArticleListPage searchParams={searchParams} />
        </Suspense>
    );
}
