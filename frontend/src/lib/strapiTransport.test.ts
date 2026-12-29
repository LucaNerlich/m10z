import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {
    __resetStrapiTransport,
    __setStrapiTransport,
    createPrivilegedFeedReader,
    getStrapiApiBaseUrl,
    readStrapi,
    strapiFetch,
    type StrapiRequest,
} from './strapiTransport';

function okJson(body: unknown): Response {
    return {ok: true, status: 200, statusText: 'OK', json: async () => body} as unknown as Response;
}

function httpError(status: number, statusText = 'Boom'): Response {
    return {ok: false, status, statusText, json: async () => ({})} as unknown as Response;
}

function httpErrorWithCancel(status: number, statusText = 'Boom'): {response: Response; cancel: ReturnType<typeof vi.fn>} {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const response = {ok: false, status, statusText, body: {cancel}} as unknown as Response;
    return {response, cancel};
}

const REQUEST: StrapiRequest = {path: '/api/x', cache: {mode: 'tags', tags: []}};

function timeoutError(): DOMException {
    return new DOMException('timed out', 'TimeoutError');
}

function stubFetch(response: unknown = okJson({})) {
    const fetchMock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

beforeEach(() => {
    vi.stubEnv('STRAPI_URL', 'http://localhost:1337');
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    __resetStrapiTransport();
});

describe('getStrapiApiBaseUrl', () => {
    test('reads STRAPI_URL', () => {
        expect(getStrapiApiBaseUrl().toString()).toBe('http://localhost:1337/');
    });

    test('throws when no env var is set', () => {
        vi.stubEnv('STRAPI_URL', '');
        vi.stubEnv('NEXT_PUBLIC_STRAPI_URL', '');
        expect(() => getStrapiApiBaseUrl()).toThrow(/Missing STRAPI_URL/);
    });

    test.each([
        ['a scheme-only value that parses but is not a base URL', 'localhost:1337'],
        ['a non-http(s) scheme', 'ftp://cms.example'],
    ])('rejects %s', (_label, value) => {
        vi.stubEnv('STRAPI_URL', value);
        expect(() => getStrapiApiBaseUrl()).toThrow(/Invalid STRAPI_URL/);
    });

    test('falls back to NEXT_PUBLIC_STRAPI_URL when STRAPI_URL is empty', () => {
        vi.stubEnv('STRAPI_URL', '');
        vi.stubEnv('NEXT_PUBLIC_STRAPI_URL', 'https://cms.example');
        expect(getStrapiApiBaseUrl().toString()).toBe('https://cms.example/');
    });

});

describe('defaultStrapiTransport (via strapiFetch)', () => {
    test('resolves the path against the base URL and returns parsed JSON', async () => {
        const fetchMock = stubFetch(okJson({data: [1, 2]}));

        const body = await strapiFetch<{data: number[]}>({
            path: '/api/articles?x=1',
            cache: {mode: 'tags', tags: ['strapi:article']},
        });

        expect(body).toEqual({data: [1, 2]});
        expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:1337/api/articles?x=1');
    });

    test('attaches the env Bearer token only for auth \'privileged\'', async () => {
        const fetchMock = stubFetch();
        vi.stubEnv('STRAPI_API_TOKEN', 'env-token');
        const authHeader = (call: number) => ((fetchMock.mock.calls[call][1] as RequestInit).headers as Headers).get('Authorization');

        await strapiFetch({...REQUEST, auth: 'privileged'});
        expect(authHeader(0)).toBe('Bearer env-token');

        await strapiFetch(REQUEST);
        expect(authHeader(1)).toBeNull();

        await strapiFetch({...REQUEST, auth: 'public'});
        expect(authHeader(2)).toBeNull();
    });

    test('privileged without an env token fails instead of downgrading to an anonymous read', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        vi.stubEnv('STRAPI_API_TOKEN', '');

        await expect(
            strapiFetch({...REQUEST, auth: 'privileged'}),
        ).rejects.toThrow(/STRAPI_API_TOKEN/);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    test('maps the tags directive to Next cache options', async () => {
        const fetchMock = stubFetch();

        await strapiFetch({path: '/api/x', cache: {mode: 'tags', tags: ['a', 'b'], revalidate: 900}});
        const init = fetchMock.mock.calls[0][1] as {next?: {tags: string[]; revalidate?: number}; cache?: string};
        expect(init.next).toEqual({tags: ['a', 'b'], revalidate: 900});
        expect(init.cache).toBeUndefined();
    });

    test('maps no-store with tags, and bare no-store without', async () => {
        const fetchMock = stubFetch();

        await strapiFetch({path: '/api/x', cache: {mode: 'no-store', tags: ['feed:audio']}});
        const withTags = fetchMock.mock.calls[0][1] as {cache?: string; next?: {tags: string[]}};
        expect(withTags.cache).toBe('no-store');
        expect(withTags.next).toEqual({tags: ['feed:audio']});

        await strapiFetch({path: '/api/x', cache: {mode: 'no-store'}});
        const bare = fetchMock.mock.calls[1][1] as {cache?: string; next?: unknown};
        expect(bare.cache).toBe('no-store');
        expect(bare.next).toBeUndefined();
    });

    test.each([
        [404, 'Boom'],
        // An HTTP error whose statusText contains "Timeout" is still not transient.
        [504, 'Gateway Timeout'],
    ])('throws a %i with its status attached and does not retry', async (status, statusText) => {
        const fetchMock = stubFetch(httpError(status, statusText));

        const failure = strapiFetch(REQUEST);
        await expect(failure).rejects.toThrow(new RegExp(String(status)));
        await expect(failure).rejects.toMatchObject({status});
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    test('cancels the error body before throwing so the pooled socket is released', async () => {
        const {response, cancel} = httpErrorWithCancel(500, 'Internal Server Error');
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));

        await expect(strapiFetch(REQUEST)).rejects.toThrow(/500/);
        expect(cancel).toHaveBeenCalledTimes(1);
    });

    test('cancels every body across a burst of error responses', async () => {
        const cancels = Array.from({length: 5}, () => vi.fn().mockResolvedValue(undefined));
        const fetchMock = vi.fn();
        for (const cancel of cancels) {
            fetchMock.mockResolvedValueOnce({
                ok: false,
                status: 502,
                statusText: 'Bad Gateway',
                body: {cancel},
            } as unknown as Response);
        }
        vi.stubGlobal('fetch', fetchMock);

        await Promise.all(
            cancels.map(() =>
                strapiFetch(REQUEST).catch(() => undefined),
            ),
        );

        expect(fetchMock).toHaveBeenCalledTimes(5);
        expect(cancels.every((cancel) => cancel.mock.calls.length === 1)).toBe(true);
    });

    test('aborts a stalled body after the timeout and retries once', async () => {
        const realTimeout = AbortSignal.timeout.bind(AbortSignal);
        const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => realTimeout(10));
        const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
            const signal = init.signal as AbortSignal;
            const response = {
                ok: true,
                status: 200,
                statusText: 'OK',
                json: () =>
                    new Promise((_resolve, reject) => {
                        signal.addEventListener('abort', () => reject(signal.reason));
                    }),
            } as unknown as Response;
            return Promise.resolve(response);
        });
        vi.stubGlobal('fetch', fetchMock);

        await expect(strapiFetch(REQUEST)).rejects.toThrow(/timed out/);
        expect(timeoutSpy).toHaveBeenCalledWith(30_000);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    const wrappedTimeout = () =>
        Object.assign(new TypeError('fetch failed'), {
            cause: Object.assign(new Error('Connect Timeout Error'), {code: 'UND_ERR_CONNECT_TIMEOUT'}),
        });

    test.each([
        ['a timeout', timeoutError, /timed out/],
        ['an abort', () => Object.assign(new Error('aborted'), {name: 'AbortError'}), /timed out/],
        ['a wrapped undici connect timeout', wrappedTimeout, /Strapi connection error \(UND_ERR_CONNECT_TIMEOUT\)/],
    ])('retries once on %s, then succeeds or classifies the failure', async (_label, makeError, message) => {
        const fetchMock = vi
            .fn()
            .mockRejectedValueOnce(makeError())
            .mockResolvedValueOnce(okJson({data: 'ok'}));
        vi.stubGlobal('fetch', fetchMock);

        const body = await strapiFetch<{data: string}>(REQUEST);
        expect(body).toEqual({data: 'ok'});
        expect(fetchMock).toHaveBeenCalledTimes(2);

        fetchMock.mockReset().mockRejectedValue(makeError());
        await expect(strapiFetch(REQUEST)).rejects.toThrow(message);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});

describe('injectable transport port', () => {
    test('strapiFetch routes through a swapped-in adapter', async () => {
        const seen: StrapiRequest[] = [];
        __setStrapiTransport(async <T>(req: StrapiRequest): Promise<T> => {
            seen.push(req);
            return {data: 'in-memory'} as T;
        });

        const body = await strapiFetch<{data: string}>({path: '/api/x', cache: {mode: 'tags', tags: ['t']}});
        expect(body).toEqual({data: 'in-memory'});
        expect(seen).toHaveLength(1);
        expect(seen[0].path).toBe('/api/x');
    });

    test('reset restores the default transport', async () => {
        __setStrapiTransport(async <T>(): Promise<T> => ({data: 'fake'}) as T);
        __resetStrapiTransport();

        const fetchMock = stubFetch(okJson({data: 'real'}));
        const body = await strapiFetch<{data: string}>(REQUEST);
        expect(body).toEqual({data: 'real'});
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

describe('readStrapi', () => {
    function capture(): StrapiRequest[] {
        const seen: StrapiRequest[] = [];
        __setStrapiTransport(async <T>(req: StrapiRequest): Promise<T> => {
            seen.push(req);
            return {} as T;
        });
        return seen;
    }

    test('defaults to a public, tag-cached read with an empty tag list', async () => {
        const seen = capture();
        await readStrapi('/api/about', {});
        expect(seen[0]).toMatchObject({path: '/api/about', auth: 'public'});
        expect(seen[0].cache).toEqual({mode: 'tags', tags: [], revalidate: undefined});
    });

    test('passes full /api paths, tags and revalidate through', async () => {
        const seen = capture();
        await readStrapi('/api/authors?pagination[pageSize]=1', {tags: ['strapi:author'], revalidate: 60});
        expect(seen[0].path).toBe('/api/authors?pagination[pageSize]=1');
        expect(seen[0].cache).toEqual({mode: 'tags', tags: ['strapi:author'], revalidate: 60});
    });

    test.each([
        ['test', {mode: 'no-store', tags: ['feed:article']}],
        ['production', {mode: 'tags', tags: ['feed:article'], revalidate: 3600}],
    ])('createPrivilegedFeedReader uses privileged auth in %s', async (env, cache) => {
        vi.stubEnv('NODE_ENV', env);
        const seen = capture();
        await createPrivilegedFeedReader(['feed:article'])('/api/articles?page=1');
        expect(seen[0]).toMatchObject({path: '/api/articles?page=1', auth: 'privileged', diagnosticName: 'strapi.feed'});
        expect(seen[0].cache).toEqual(cache);
    });
});
