import {recordDiagnosticEvent} from '@/src/lib/diagnostics/runtimeDiagnostics';
import {buildContentFeed, type ContentFeedResponse} from '@/src/lib/contentFeed';
import {clampContentFeedPageSize} from '@/src/lib/contentFeed/mergeFeedItems';
import {getClientIp} from '@/src/lib/net/getClientIp';
import {parsePageParam} from '@/src/lib/params';
import {createRateLimiter} from '@/src/lib/security/rateLimit';
import {HOME_PAGE_TAG} from '@/src/lib/shared/contracts/strapi-contract/tags';

/** Same depth as the home feed: a valid deep page still reads the archive. */
const MAX_CONTENT_FEED_PAGE = 50;

// Own bucket store, so another endpoint's limiter filling up cannot fail this one closed.
const contentFeedLimiter = createRateLimiter({windowMs: 60_000, max: 60});
/**
 * Serve a merged, paginated content feed of articles and podcasts.
 *
 * Accepts `page` and `pageSize` query parameters to select the page (defaults: page=1, pageSize=10; pageSize capped at 100, page capped at 50). On success returns the combined feed JSON and sets caching headers; a client over the limit gets 429 with `Retry-After`, and a build failure returns a 500 JSON error payload.
 *
 * @param request - Incoming request whose URL query may include `page` and `pageSize`
 * @returns The combined content feed JSON on success, `{ error: 'Too Many Requests' }` with 429 over the limit, or `{ error: 'Failed to fetch content feed' }` with status 500 on failure
 */
export async function GET(request: Request) {
    const limit = contentFeedLimiter.check(getClientIp(request));
    if (!limit.ok) {
        return Response.json(
            {error: 'Too Many Requests'},
            {
                status: 429,
                headers: {
                    'Retry-After': String(limit.retryAfterSeconds),
                    'Cache-Control': 'no-store',
                },
            },
        );
    }

    const {searchParams} = new URL(request.url);
    const page = parsePageParam(
        {page: searchParams.get('page') ?? undefined},
        {maxPage: MAX_CONTENT_FEED_PAGE},
    );
    const pageSize = clampContentFeedPageSize(Number(searchParams.get('pageSize')));
    const startedAt = Date.now();

    try {
        const built: ContentFeedResponse = await buildContentFeed(page, pageSize, {tags: [HOME_PAGE_TAG]});
        // The request page is clamped; report the same clamp so a client paging
        // by pageCount or hasNextPage does not loop on page 50.
        const pageCount = Math.min(built.pagination.pageCount, MAX_CONTENT_FEED_PAGE);
        const response: ContentFeedResponse = {
            ...built,
            pagination: {...built.pagination, pageCount},
            hasNextPage: built.pagination.page < pageCount,
        };

        const durationMs = Date.now() - startedAt;
        if (durationMs >= 500) {
            recordDiagnosticEvent({
                ts: Date.now(),
                kind: 'route',
                name: 'api.contentfeed',
                ok: true,
                durationMs,
                detail: {
                    page: response.pagination.page,
                    pageSize: response.pagination.pageSize,
                    total: response.pagination.total,
                    returned: response.items.length,
                },
            });
        }

        return Response.json(response, {
            headers: {
                'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
            },
        });
    } catch (error) {
        console.error('Error fetching content feed:', error);

        recordDiagnosticEvent({
            ts: Date.now(),
            kind: 'route',
            name: 'api.contentfeed',
            ok: false,
            durationMs: Date.now() - startedAt,
            detail: {
                page,
                pageSize,
            },
        });

        return Response.json({error: 'Failed to fetch content feed'}, {status: 500});
    }
}

