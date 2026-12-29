import {generateArticleFeedXml} from '@/src/lib/rss/articlefeed';
import {
    computeFeedEtag,
    FEED_CHANNEL_SINGLE_QUERY,
    feedListPopulate,
    fetchFeedSourceData,
} from '@/src/lib/rss/feedDefinition';
import {routes} from '@/src/lib/routes';
import {createPrivilegedFeedReader} from '@/src/lib/strapiTransport';
import {buildFeedListQuery} from '@/src/lib/strapi-queries/queries';
import {type FeedBuilt} from '@/src/lib/rss/feedCache';
import {type StrapiArticle, type StrapiArticleFeedSingle} from '@/src/lib/strapi/contentTypes';
import {feedSourceTag, feedTag, typeTag} from '@/src/lib/shared/contracts/strapi-contract/tags';
const fetcher = createPrivilegedFeedReader([feedTag('article'), typeTag('article'), feedSourceTag('article')]);

const buildArticleListQuery = buildFeedListQuery({
    populate: feedListPopulate,
    fields: ['slug', 'content', 'publishedAt', 'title', 'description', 'date'],
});

/** Build the article RSS feed document (fetch → generate → etag). */
export async function buildArticleFeed(): Promise<FeedBuilt> {
    const {single: feed, items: articles} = await fetchFeedSourceData<StrapiArticleFeedSingle, StrapiArticle>({
        fetcher,
        singlePathWithQuery: `/api/article-feed?${FEED_CHANNEL_SINGLE_QUERY}`,
        listBasePath: '/api/articles',
        listQueryBuilder: buildArticleListQuery,
        resolveMaxItems: () => Number(process.env.FEED_ARTICLE_MAX_ITEMS ?? '') || 1000,
    });

    const {xml, lastModified} = generateArticleFeedXml({
        siteUrl: routes.siteUrl,
        channel: feed.channel,
        articles,
    });
    return {xml, etag: computeFeedEtag(xml), lastModified, itemCount: articles.length};
}
