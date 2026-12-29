import {NextResponse} from 'next/server';

import {recordDiagnosticEvent} from '@/src/lib/diagnostics/runtimeDiagnostics';
import {getClientIp} from '@/src/lib/net/getClientIp';
import {sha256Hex} from '@/src/lib/rss/xml';
import {createRateLimiter, tooManyRequestsResponse} from '@/src/lib/security/rateLimit';
import {
    augmentIndexWithStaticPages,
    getCachedFuse,
    loadSearchIndex,
    SearchIndexFetchError,
    SearchIndexValidationError,
    stripRecordContent,
} from '@/src/lib/search/searchIndexService';
import {getStaticPageRecords} from '@/src/lib/search/staticPages';

// Own bucket store, so another endpoint's limiter filling up cannot fail this one closed.
const searchLimiter = createRateLimiter({windowMs: 60_000, max: 100});

type SearchIndexPhase = 'full' | 'query';

const ERROR_LOG_MESSAGES: Record<SearchIndexPhase, {fetch: string; validation: string; unexpected: string}> = {
    full: {
        fetch: 'Failed to fetch search index',
        validation: 'Malformed search index',
        unexpected: 'Unexpected error while fetching search index',
    },
    query: {
        fetch: 'Failed to fetch search index during search',
        validation: 'Malformed search index during search',
        unexpected: 'Unexpected error during search',
    },
};

/** One status/log/telemetry mapping for both branches of the route. */
function searchIndexErrorResponse(
    error: unknown,
    startedAt: number,
    phase: SearchIndexPhase,
): NextResponse {
    const messages = ERROR_LOG_MESSAGES[phase];
    const isFetch = error instanceof SearchIndexFetchError;
    const isValidation = error instanceof SearchIndexValidationError;

    if (isFetch || isValidation) {
        console.error(`[search-index] ${isFetch ? messages.fetch : messages.validation}:`, error.message, error.stack);
    } else {
        console.error(`[search-index] ${messages.unexpected}:`, error);
    }
    recordDiagnosticEvent({
        kind: 'route',
        name: `api.search-index.${phase}`,
        ok: false,
        durationMs: Date.now() - startedAt,
        detail: {error: isFetch ? 'FETCH' : isValidation ? 'VALIDATION' : 'ERROR'},
    });
    return isFetch
        ? NextResponse.json({error: 'Unable to fetch search index'}, {status: 502})
        : NextResponse.json({error: 'Internal server error'}, {status: 500});
}

export async function GET(request: Request) {
    const {searchParams} = new URL(request.url);
    const query = searchParams.get('q');
    const startedAt = Date.now();

    const ip = getClientIp(request);
    const rl = searchLimiter.check(`search:${ip}`);
    if (!rl.ok) return tooManyRequestsResponse(rl.retryAfterSeconds);

    if (!query) {
        try {
            const content = await loadSearchIndex();
            const augmented = augmentIndexWithStaticPages(content);
            const publicRecords = stripRecordContent(augmented.records);
            const publicIndex = {...augmented, records: publicRecords};
            const expiresDate = new Date(Date.now() + 60000).toUTCString();
            const durationMs = Date.now() - startedAt;
            if (durationMs >= 500) {
                recordDiagnosticEvent({
                    kind: 'route',
                    name: 'api.search-index.full',
                    ok: true,
                    durationMs,
                    detail: {total: augmented.total},
                });
            }
            return NextResponse.json(publicIndex, {
                headers: {
                    'Cache-Control': 'public, max-age=60',
                    'Expires': expiresDate,
                },
            });
        } catch (error) {
            return searchIndexErrorResponse(error, startedAt, 'full');
        }
    }

    try {
        const trimmedQuery = query.trim();
        if (trimmedQuery.length === 0) {
            return NextResponse.json({results: [], total: 0});
        }
        if (trimmedQuery.length < 2) {
            return NextResponse.json({results: [], total: 0, query: trimmedQuery});
        }
        if (trimmedQuery.length > 200) {
            return NextResponse.json({error: 'Query too long'}, {status: 400});
        }

        const index = await loadSearchIndex();
        const augmented = augmentIndexWithStaticPages(index);
        // Static page records are code-defined, so a deploy can change the body
        // without moving the Strapi index version. Include them in the validator.
        const staticRecordsHash = sha256Hex(JSON.stringify(getStaticPageRecords()));
        const etagSeed = `${trimmedQuery}:${augmented.version}:${augmented.generatedAt}:${staticRecordsHash}`;
        const etag = `"${sha256Hex(etagSeed)}"`;

        const ifNoneMatch = request.headers.get('if-none-match');
        if (ifNoneMatch === etag) {
            return new NextResponse(null, {
                status: 304,
                headers: {
                    'Cache-Control': 'private, max-age=0, must-revalidate',
                    'ETag': etag,
                },
            });
        }

        const fuse = getCachedFuse(augmented);
        const results = fuse.search(trimmedQuery, {limit: 20}).map((match) => ({
            // Strip the full plain-text content: the modal never renders it,
            // and shipping whole article bodies on every keystroke is a real
            // payload cost on mobile connections.
            ...stripRecordContent([match.item])[0],
            score: match.score ?? null,
        }));

        const durationMs = Date.now() - startedAt;
        if (durationMs >= 250) {
            recordDiagnosticEvent({
                kind: 'route',
                name: 'api.search-index.query',
                ok: true,
                durationMs,
                detail: {
                    qLen: trimmedQuery.length,
                    results: results.length,
                },
            });
        }

        return NextResponse.json(
            {
                results,
                total: results.length,
                query: trimmedQuery,
            },
            {
                headers: {
                    'Cache-Control': 'private, max-age=0, must-revalidate',
                    'ETag': etag,
                },
            },
        );
    } catch (error) {
        return searchIndexErrorResponse(error, startedAt, 'query');
    }
}
