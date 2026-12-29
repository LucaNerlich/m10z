import {type Metadata} from 'next';
import {Suspense} from 'react';

import {ContentListSkeleton} from '@/src/components/ContentListSkeleton';
import {PodcastCard} from '@/src/components/PodcastCard';
import {ContentListPage} from '@/src/components/ContentListPage';
import {parsePageParam, type PageSearchParams} from '@/src/lib/params';
import {fetchPodcastsPage} from '@/src/lib/strapiContent';
import {buildStaticListMetadata} from '@/src/lib/metadata/staticListMetadata';

export async function generateMetadata({
    searchParams,
}: {
    searchParams?: Promise<PageSearchParams>;
}): Promise<Metadata> {
    const sp = await Promise.resolve(searchParams ?? {});
    const page = parsePageParam(sp);
    return buildStaticListMetadata({
        title: 'Podcasts',
        description:
            'Alle Podcast-Episoden von Mindestens 10 Zeichen. Hören Sie unsere Diskussionen zu Gaming, Organisationskultur und mehr.',
        path: page > 1 ? `/podcasts?page=${page}` : '/podcasts',
        ogImageAlt: 'Podcasts von Mindestens 10 Zeichen',
    });
}

/**
 * Render the podcasts listing page.
 *
 * Wraps the ContentListPage component in a Suspense boundary and provides a skeleton fallback.
 *
 * @returns The JSX element that renders the podcast list.
 */
export default function PodcastsPage({
                                         searchParams,
                                     }: {
    searchParams?: Promise<PageSearchParams>;
}) {
    return (
        <Suspense fallback={<ContentListSkeleton title="Podcasts" />}>
            <ContentListPage
                title="Podcasts"
                basePath="/podcasts"
                searchParams={searchParams}
                fetchPage={fetchPodcastsPage}
                renderCard={(podcast) => (
                    <PodcastCard key={podcast.slug} podcast={podcast} showAuthors={true} showCategories={true} />
                )}
            />
        </Suspense>
    );
}
