import {type Metadata} from 'next';

import {HomePage} from '@/src/components/HomePage';
import {parsePageParam, type PageSearchParams} from '@/src/lib/params';
import {buildStaticListMetadata} from '@/src/lib/metadata/staticListMetadata';

const HOME_MAX_PAGE = 50;

export async function generateMetadata({
    searchParams,
}: {
    searchParams?: Promise<PageSearchParams>;
}): Promise<Metadata> {
    const sp = await Promise.resolve(searchParams ?? {});
    const page = parsePageParam(sp, {maxPage: HOME_MAX_PAGE});
    return buildStaticListMetadata({
        description:
            'Ein offener Kanal für Videospielcontent und das Drumherum – unentgeltlich, unabhängig, ungezwungen. Artikel, Podcasts und mehr zu Gaming, Organisationskultur und HR-Themen.',
        path: page > 1 ? `/?page=${page}` : '/',
        ogImageAlt: 'Mindestens 10 Zeichen Logo',
    });
}

/**
 * Resolves the home feed before rendering so `notFound()` for an out-of-range
 * page throws before any response shell is flushed (a Suspense boundary would
 * commit a 200 shell first).
 *
 * @returns A root element with `data-homepage` containing `HomePage`.
 */
export default async function HomePageWrapper({searchParams}: {searchParams?: Promise<PageSearchParams>}) {
    const sp = await Promise.resolve(searchParams ?? {});
    const page = parsePageParam(sp, {maxPage: HOME_MAX_PAGE});
    return (
        <div data-homepage>
            <HomePage page={page} maxPage={HOME_MAX_PAGE} />
        </div>
    );
}