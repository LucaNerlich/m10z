import {setTimeout as delay} from 'node:timers/promises';

import {CACHE_REVALIDATE_DEFAULT} from '@/src/lib/cache/constants';
import {recordDiagnosticEvent} from '@/src/lib/diagnostics/runtimeDiagnostics';
import {isTimeoutOrSocketError} from '@/src/lib/errors';
import {type StrapiPopulate} from '@/src/lib/strapi-queries/populate';

// The one seam every Strapi request crosses. Owns base-URL resolution, optional
// Bearer auth, Next cache directives, timeout, a single transient-failure retry,
// and diagnostics. Tests swap the transport for an in-memory adapter; everything
// else uses `defaultStrapiTransport`.

export function getStrapiApiBaseUrl(): URL {
    // Prefer server-only env var (not bundled into client JS); fall back to NEXT_PUBLIC_* for
    // backward compatibility and for client components that need the URL for image resolution.
    // An empty value means unset, so it must not shadow the public fallback.
    const raw = process.env.STRAPI_URL?.trim() || process.env.NEXT_PUBLIC_STRAPI_URL;
    if (!raw) {
        throw new Error(
            'Missing STRAPI_URL (or NEXT_PUBLIC_STRAPI_URL). Set it (e.g. STRAPI_URL=http://localhost:1337).',
        );
    }

    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        throw new Error(
            `Invalid STRAPI_URL: "${raw}". Expected a valid absolute URL like "http://localhost:1337".`,
        );
    }

    // `localhost:1337` parses as a URL with protocol `localhost:`, and any other
    // scheme parses too; the transport needs http(s) or the request fails later
    // with an opaque Invalid URL outside the retry/diagnostic path.
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error(
            `Invalid STRAPI_URL: "${raw}". Expected an http(s) origin like "http://localhost:1337".`,
        );
    }

    return url;
}

// Cache directives are part of the interface, not hidden inside callers.
// `no-store` fully bypasses the fetch cache (Next treats `revalidate: 0` as
// "revalidate immediately", not "don't cache") and may still carry tags.
type StrapiCacheDirective =
    | {mode: 'tags'; tags: string[]; revalidate?: number}
    | {mode: 'no-store'; tags?: string[]};

// Read mode is part of the interface, not a per-caller env lookup. `public` (the
// default) reads the CMS unauthenticated; `privileged` attaches the server-only
// STRAPI_API_TOKEN. Callers express intent; the transport owns the secret.
type StrapiAuthMode = 'public' | 'privileged';

export type StrapiRequest = {
    // Path relative to the Strapi base URL, query string included, e.g. "/api/articles?…".
    path: string;
    cache: StrapiCacheDirective;
    // Read mode. Omit (or 'public') for content reads; 'privileged' for feeds/search.
    auth?: StrapiAuthMode;
    diagnosticName?: string;
    context?: {slug?: string; contentType?: string; populateOptions?: StrapiPopulate};
};

export type StrapiTransport = <T>(req: StrapiRequest) => Promise<T>;

// The single place the privileged token is read from the environment.
function resolveToken(req: StrapiRequest): string | undefined {
    if (req.auth !== 'privileged') return undefined;

    const token = process.env.STRAPI_API_TOKEN?.trim();
    if (!token) {
        // A privileged read without its token would silently become anonymous
        // and surface as "not found" / an empty feed. Fail as a configuration
        // error instead. Never log the token itself.
        throw new Error(
            'STRAPI_API_TOKEN is required for privileged Strapi reads (preview, feeds, search index).',
        );
    }
    return token;
}

const TIMEOUT_MS = 30_000;
const MAX_RETRIES = 1;
const RETRY_DELAY_MS = 500;

function buildRequestInit(req: StrapiRequest): RequestInit {
    const headers = new Headers();
    const token = resolveToken(req);
    if (token) headers.set('Authorization', `Bearer ${token}`);

    if (req.cache.mode === 'no-store') {
        return req.cache.tags
            ? {headers, cache: 'no-store', next: {tags: req.cache.tags}}
            : {headers, cache: 'no-store'};
    }
    return {headers, next: {tags: req.cache.tags, revalidate: req.cache.revalidate}};
}

async function fetchOnce<T>(req: StrapiRequest, url: URL): Promise<T> {
    const diagnosticName = req.diagnosticName ?? 'strapi.fetch';
    const startedAt = Date.now();
    const record = (ok: boolean, detail: Record<string, string | number> = {}) =>
        recordDiagnosticEvent({
            kind: 'fetch',
            name: diagnosticName,
            ok,
            durationMs: Date.now() - startedAt,
            detail: {path: url.pathname, ...detail, tagCount: req.cache.tags?.length ?? 0},
        });

    try {
        // The timeout covers the body read too: only consuming the response
        // completes the request, not merely receiving its headers.
        const res = await fetch(url.toString(), {signal: AbortSignal.timeout(TIMEOUT_MS), ...buildRequestInit(req)});

        if (!res.ok) {
            // Release the pooled socket immediately. Next only buffers/consumes
            // the body for cacheable 200s, so a discarded non-OK stream would
            // otherwise pin a pooled undici connection until GC or the body
            // timeout, stalling every other Strapi read during an error burst.
            await res.body?.cancel().catch(() => {});
            const httpError = Object.assign(new Error(`Strapi request failed: ${res.status} ${res.statusText}`), {
                status: res.status,
            });
            throw httpError;
        }

        const body = (await res.json()) as T;

        if (Date.now() - startedAt >= 800) record(true);

        return body;
    } catch (error: unknown) {
        if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
            const timeoutError = new Error(`Strapi request timed out after ${TIMEOUT_MS}ms: ${url.toString()}`);
            console.error(
                JSON.stringify({
                    error: 'Request timeout',
                    errorCode: 'TIMEOUT',
                    timeout: true,
                    timeoutMs: TIMEOUT_MS,
                    url: url.toString(),
                    context: req.context,
                }),
            );
            record(false, {error: 'TIMEOUT', timeoutMs: TIMEOUT_MS});
            throw timeoutError;
        }

        const err = error as Error & {
            code?: string;
            cause?: Error & {
                code?: string;
                name?: string;
                bytesRead?: number;
                bytesWritten?: number;
                localAddress?: string;
                remoteAddress?: string;
            };
        };

        const TRANSIENT_CODES = new Set([
            'UND_ERR_SOCKET',
            'ECONNRESET',
            'ECONNREFUSED',
            'UND_ERR_CONNECT_TIMEOUT',
            'UND_ERR_HEADERS_TIMEOUT',
            'UND_ERR_BODY_TIMEOUT',
            'ETIMEDOUT',
            'EAI_AGAIN',
        ]);
        const errorCode = err.code || err.cause?.code;
        const causeText = [err.cause?.name, err.cause?.message].filter(Boolean).join(' ');
        const isSocketError =
            (errorCode !== undefined && TRANSIENT_CODES.has(errorCode)) ||
            /und_err_(?:connect|headers|body)_timeout|etimedout|eai_again|connect timeout/i.test(causeText);

        const reportedCode = errorCode ?? 'TRANSIENT_CONNECTION';

        if (isSocketError) {
            console.error(
                JSON.stringify({
                    error: err.message,
                    errorCode: reportedCode,
                    bytesRead: err.cause?.bytesRead,
                    bytesWritten: err.cause?.bytesWritten,
                    localAddress: err.cause?.localAddress,
                    remoteAddress: err.cause?.remoteAddress,
                    timeout: false,
                    url: url.toString(),
                    context: req.context,
                }),
            );
            record(false, {error: reportedCode});
            throw new Error(`Strapi connection error (${reportedCode}): ${err.message}`);
        }

        if (error instanceof Error) {
            record(false, {error: 'ERROR', message: error.message});
        }

        throw error;
    }
}

// The production adapter: real `fetch`, base-URL resolution, timeout, one retry on
// transient failures, and diagnostics. The deep implementation behind the seam.
const defaultStrapiTransport: StrapiTransport = async <T>(req: StrapiRequest): Promise<T> => {
    const url = new URL(req.path, getStrapiApiBaseUrl());

    let lastError: unknown;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
            return await fetchOnce<T>(req, url);
        } catch (error) {
            lastError = error;
            // Only retry on transient network/timeout failures — not on 4xx/5xx HTTP
            // responses (the transport's own HTTP errors carry a numeric `status`;
            // their statusText can still contain "Timeout"), which indicate
            // server-side issues that won't resolve by retrying.
            const hasHttpStatus = typeof (error as {status?: unknown})?.status === 'number';
            if (attempt < MAX_RETRIES && !hasHttpStatus && isTimeoutOrSocketError(error)) {
                await delay(RETRY_DELAY_MS * (attempt + 1));
                continue;
            }
            throw error;
        }
    }
    throw lastError;
};

let activeTransport: StrapiTransport = defaultStrapiTransport;

// The single entry point callers use. Delegates to whichever transport is active.
export function strapiFetch<T>(req: StrapiRequest): Promise<T> {
    return activeTransport<T>(req);
}

export type StrapiReadOptions = Omit<StrapiRequest, 'path' | 'cache'> & {
    tags?: string[];
    revalidate?: number;
    cache?: 'tags' | 'no-store';
};

/** Read a Strapi `/api/...` path with tag-based caching, or uncached with `cache: 'no-store'`. */
export function readStrapi<T>(path: string, {tags = [], revalidate, cache, ...rest}: StrapiReadOptions): Promise<T> {
    return strapiFetch<T>({
        ...rest,
        path,
        auth: rest.auth ?? 'public',
        cache: cache === 'no-store' ? {mode: 'no-store', tags} : {mode: 'tags', tags, revalidate},
    });
}

/** Privileged feed read with production revalidate defaults. */
export function createPrivilegedFeedReader(tags: string[]): <T>(pathWithQuery: string) => Promise<T> {
    return <T>(pathWithQuery: string) =>
        readStrapi<T>(pathWithQuery, {
            tags,
            auth: 'privileged',
            cache: process.env.NODE_ENV === 'production' ? 'tags' : 'no-store',
            revalidate: CACHE_REVALIDATE_DEFAULT,
            diagnosticName: 'strapi.feed',
        });
}

// Test seam: swap in an in-memory adapter. Not for production use.
export function __setStrapiTransport(transport: StrapiTransport): void {
    activeTransport = transport;
}

export function __resetStrapiTransport(): void {
    activeTransport = defaultStrapiTransport;
}
