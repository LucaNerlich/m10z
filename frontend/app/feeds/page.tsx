import {type Metadata} from 'next';
import {Markdown} from '@/src/lib/markdown/Markdown';
import {getFeedsInfo} from '@/src/lib/strapi/singleTypes';
import {buildStaticListMetadata} from '@/src/lib/metadata/staticListMetadata';

export const metadata: Metadata = buildStaticListMetadata({
    title: 'RSS-Feeds',
    description:
        'RSS-Feeds von Mindestens 10 Zeichen. Abonnieren Sie unsere Artikel und Podcasts über RSS-Feeds.',
    path: '/feeds',
    ogImageAlt: 'RSS-Feeds von Mindestens 10 Zeichen',
});

export default async function FeedsPage() {
    // Use the default `strapi:article-feed` tag: the about-feed registry entry
    // busts it, while the previous ad-hoc strings matched no invalidation path.
    const feeds = await getFeedsInfo();


    return (
        <div data-list-page>
            <h1>{feeds.title}</h1>
            <Markdown markdown={feeds.content} />
        </div>
    );
}
