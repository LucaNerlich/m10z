import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {postInvalidationEvent} from './invalidateNextCache';

const logger = {info: vi.fn(), warn: vi.fn()};
const event = {type: 'article', action: 'publish', slug: 'my-article'} as const;

beforeEach(() => {
    // CI/Docker builds run `vitest run` with NODE_ENV=production. Pin the test
    // context so ambient env vars cannot change URL resolution; individual tests
    // stub NODE_ENV when they exercise production behavior.
    vi.stubEnv('NODE_ENV', 'test');
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function stubConfiguredEnv() {
    vi.stubEnv('FRONTEND_URL', 'https://m10z.de');
    vi.stubEnv('STRAPI_INVALIDATION_SECRET', 'secret-token');
}

describe('postInvalidationEvent', () => {
    test('drops the event and skips the request when no secret is configured', async () => {
        vi.stubEnv('STRAPI_INVALIDATION_SECRET', undefined);
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        const result = await postInvalidationEvent(event, logger);

        expect(result).toBe('drop');
        expect(fetchMock).not.toHaveBeenCalled();
    });

    test('POSTs the event body to /api/invalidate with the secret header on success', async () => {
        stubConfiguredEnv();
        const fetchMock = vi.fn().mockResolvedValue(new Response(null, {status: 200}));
        vi.stubGlobal('fetch', fetchMock);

        const result = await postInvalidationEvent(event, logger);

        expect(result).toBe('delivered');
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://m10z.de/api/invalidate');
        expect(init.method).toBe('POST');
        expect(init.headers['x-m10z-invalidation-secret']).toBe('secret-token');
        expect(init.redirect).toBe('error');
        expect(JSON.parse(init.body)).toEqual(event);
    });

    test('cancels the response body on success and on every retryable error', async () => {
        stubConfiguredEnv();
        const successCancel = vi.fn().mockResolvedValue(undefined);
        const fetchMock = vi.fn().mockResolvedValue({ok: true, status: 200, statusText: 'OK', body: {cancel: successCancel}});
        vi.stubGlobal('fetch', fetchMock);

        expect(await postInvalidationEvent(event, logger)).toBe('delivered');
        expect(successCancel).toHaveBeenCalledTimes(1);

        vi.useFakeTimers();
        try {
            const errorCancel = vi.fn().mockResolvedValue(undefined);
            const errorFetch = vi
                .fn()
                .mockResolvedValue({ok: false, status: 503, statusText: 'Unavailable', body: {cancel: errorCancel}});
            vi.stubGlobal('fetch', errorFetch);

            const promise = postInvalidationEvent(event, logger, 3);
            await vi.advanceTimersByTimeAsync(5000);
            expect(await promise).toBe('retry');
            expect(errorCancel).toHaveBeenCalledTimes(3);
        } finally {
            vi.useRealTimers();
        }
    });

    test('does not retry on a 4xx client error', async () => {
        stubConfiguredEnv();
        const fetchMock = vi.fn().mockResolvedValue(new Response(null, {status: 404, statusText: 'Not Found'}));
        vi.stubGlobal('fetch', fetchMock);

        const result = await postInvalidationEvent(event, logger, 3);

        expect(result).toBe('drop');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    test('retries on 5xx errors up to maxRetries, then gives up', async () => {
        vi.useFakeTimers();
        try {
            stubConfiguredEnv();
            const fetchMock = vi.fn().mockResolvedValue(new Response(null, {status: 503, statusText: 'Unavailable'}));
            vi.stubGlobal('fetch', fetchMock);

            const promise = postInvalidationEvent(event, logger, 3);
            await vi.advanceTimersByTimeAsync(5000);
            const result = await promise;

            expect(result).toBe('retry');
            expect(fetchMock).toHaveBeenCalledTimes(3);
        } finally {
            vi.useRealTimers();
        }
    });

    test('retries on network errors and resolves retry after exhausting attempts', async () => {
        vi.useFakeTimers();
        try {
            stubConfiguredEnv();
            const fetchMock = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
            vi.stubGlobal('fetch', fetchMock);

            const promise = postInvalidationEvent(event, logger, 2);
            await vi.advanceTimersByTimeAsync(5000);
            const result = await promise;

            expect(result).toBe('retry');
            expect(fetchMock).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });

    test('falls back to the localhost default when FRONTEND_URL is unset outside production', async () => {
        vi.stubEnv('FRONTEND_URL', undefined);
        vi.stubEnv('STRAPI_INVALIDATION_SECRET', 'secret-token');
        const fetchMock = vi.fn().mockResolvedValue(new Response(null, {status: 200}));
        vi.stubGlobal('fetch', fetchMock);

        const result = await postInvalidationEvent(event, logger);

        expect(result).toBe('delivered');
        expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/invalidate');
    });

    test('refuses to POST in production when FRONTEND_URL is unset', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('FRONTEND_URL', undefined);
        vi.stubEnv('STRAPI_INVALIDATION_SECRET', 'secret-token');
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        await expect(postInvalidationEvent(event, logger)).rejects.toThrow(/FRONTEND_URL is required in production/);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    test('refuses to POST a plaintext FRONTEND_URL in production', async () => {
        // The header carries the invalidation secret; an http target would expose it.
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('FRONTEND_URL', 'http://m10z.de');
        vi.stubEnv('STRAPI_INVALIDATION_SECRET', 'secret-token');
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        await expect(postInvalidationEvent(event, logger)).rejects.toThrow(/must use https in production/);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    test('refuses a FRONTEND_URL with a path or query', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('STRAPI_INVALIDATION_SECRET', 'secret');
        vi.stubEnv('FRONTEND_URL', 'https://m10z.de/de');

        await expect(postInvalidationEvent(event, logger)).rejects.toThrow(/without a path or query/);
    });

    test('canonicalizes an origin alias instead of building a double-slash path', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('STRAPI_INVALIDATION_SECRET', 'secret');
        vi.stubEnv('FRONTEND_URL', 'https://m10z.de//.');
        const fetchMock = vi.fn().mockResolvedValue(new Response(null, {status: 200}));
        vi.stubGlobal('fetch', fetchMock);

        await postInvalidationEvent(event, logger);

        expect(fetchMock.mock.calls[0][0]).toBe('https://m10z.de/api/invalidate');
    });

    test('accepts an https FRONTEND_URL in production', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        stubConfiguredEnv();
        const fetchMock = vi.fn().mockResolvedValue(new Response(null, {status: 200}));
        vi.stubGlobal('fetch', fetchMock);

        const result = await postInvalidationEvent(event, logger);

        expect(result).toBe('delivered');
        expect(fetchMock.mock.calls[0][0]).toBe('https://m10z.de/api/invalidate');
    });

    test('keeps accepting http outside production', async () => {
        vi.stubEnv('FRONTEND_URL', 'http://localhost:3000');
        vi.stubEnv('STRAPI_INVALIDATION_SECRET', 'secret-token');
        const fetchMock = vi.fn().mockResolvedValue(new Response(null, {status: 200}));
        vi.stubGlobal('fetch', fetchMock);

        await expect(postInvalidationEvent(event, logger)).resolves.toBe('delivered');
    });
});
