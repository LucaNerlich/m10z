import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {resetDownloadDedupForTests} from '@/src/lib/analytics/podcastDownload';
import {type StrapiPodcast} from '@/src/lib/strapi/contentTypes';

import {GET} from './route';

const mocks = vi.hoisted(() => ({
    afterCallbacks: [] as Array<() => void | Promise<void>>,
    fetchPodcastBySlug: vi.fn(),
    sendPodcastDownloadEvent: vi.fn(),
}));

vi.mock('next/server', async (importOriginal) => {
    const actual = await importOriginal<typeof import('next/server')>();
    return {
        ...actual,
        after: vi.fn((callback: () => void | Promise<void>) => {
            mocks.afterCallbacks.push(callback);
        }),
    };
});

vi.mock('@/src/lib/strapiContent', () => ({fetchPodcastBySlug: mocks.fetchPodcastBySlug}));
vi.mock('@/src/lib/analytics/umamiServer', () => ({sendPodcastDownloadEvent: mocks.sendPodcastDownloadEvent}));

const FILE_URL = 'https://cms.m10z.de/uploads/ep-1.mp3';

function makePodcast(overrides: Partial<StrapiPodcast> = {}): StrapiPodcast {
    return {
        id: 1,
        slug: 'ep-1',
        title: 'Episode 1',
        description: 'Episode description',
        publishedAt: '2026-06-01T10:00:00.000Z',
        date: null,
        duration: 123,
        shownotes: 'Shownotes',
        file: {url: FILE_URL, mime: 'audio/mpeg'},
        cover: null,
        banner: null,
        categories: [],
        authors: [],
        ...overrides,
    };
}

function makeRequest(slug: string, init?: RequestInit): Request {
    return new Request(`https://m10z.de/api/podcast-download/${slug}`, init);
}

function download(slug = 'ep-1.mp3', init?: RequestInit) {
    return GET(makeRequest(slug, init), {params: Promise.resolve({slug})});
}

const fromIp = (ip: string, method = 'GET'): RequestInit => ({method, headers: {'x-forwarded-for': ip}});

beforeEach(() => {
    vi.stubEnv('STRAPI_URL', 'https://cms.m10z.de');
    vi.stubEnv('NEXT_PUBLIC_STRAPI_URL', 'https://cms.m10z.de');
    vi.stubEnv('PODCAST_DOWNLOAD_ALLOWED_HOSTS', '');
    // Tracking is gated in the route behind this flag; enable it for the tracking-scheduling tests.
    vi.stubEnv('FEED_AUDIO_TRACKING_ENABLED', 'true');
    mocks.afterCallbacks = [];
    mocks.fetchPodcastBySlug.mockReset().mockResolvedValue(makePodcast());
    mocks.sendPodcastDownloadEvent.mockReset();
    resetDownloadDedupForTests();
});

afterEach(() => {
    vi.unstubAllEnvs();
});

describe('GET /api/podcast-download/[slug]', () => {
    test.each([
        ['an invalid slug pattern', '../etc'],
        ['another invalid slug pattern', '../secret'],
        // validateSlug disallows dots, so an embedded dot must still be rejected even though the
        // trailing ".mp3" is stripped first.
        ['a slug that still contains dots after stripping .mp3', 'valid.slug.mp3'],
        ['another dotted slug', 'ep.1.mp3'],
        ['a slug that is only the .mp3 suffix', '.mp3'],
        // Only one trailing .mp3 is stripped, so "slug.mp3.mp3" strips to "slug.mp3".
        ['a doubled .mp3 suffix', 'valid-slug.mp3.mp3'],
    ])('returns 404 without lookup for %s', async (_label, slug) => {
        const res = await download(slug);
        expect(res.status).toBe(404);
        expect(mocks.fetchPodcastBySlug).not.toHaveBeenCalled();
        expect(mocks.afterCallbacks).toHaveLength(0);
    });

    test.each(['valid-slug', 'missing-episode'])('returns 404 when Strapi returns null for %s', async (slug) => {
        mocks.fetchPodcastBySlug.mockResolvedValue(null);
        const res = await download(`${slug}.mp3`);
        expect(res.status).toBe(404);
        expect(mocks.fetchPodcastBySlug).toHaveBeenCalledWith(slug);
        expect(mocks.afterCallbacks).toHaveLength(0);
    });

    test('returns 404 when the resolved file URL is not on the allowlist', async () => {
        mocks.fetchPodcastBySlug.mockResolvedValue(makePodcast({file: {url: 'https://cdn.example.com/ep.mp3'}}));
        const res = await download('valid-slug.mp3');
        expect(res.status).toBe(404);
    });

    test('returns 503 when the CMS lookup fails', async () => {
        mocks.fetchPodcastBySlug.mockRejectedValue(new Error('Strapi down'));
        const res = await download();
        expect(res.status).toBe(503);
        expect(res.headers.get('retry-after')).toBe('30');
        expect(res.headers.get('cache-control')).toBe('no-store');
    });

    test.each([
        ['valid-slug.mp3', 'valid-slug'],
        ['valid-slug.MP3', 'valid-slug'],
        ['ep-1.MP3', 'ep-1'],
        // Requests that predate the fake-suffix change must still resolve normally.
        ['valid-slug', 'valid-slug'],
        ['ep-1', 'ep-1'],
        // validateSlug trims; the route must query the trimmed value.
        [' valid-slug.mp3 ', 'valid-slug'],
        // Two published episodes have an underscore in their slug.
        ['thaumaturge_songsofconquest.mp3', 'thaumaturge_songsofconquest'],
    ])('redirects %j and looks up %s', async (inbound, slug) => {
        const res = await download(inbound);
        expect(res.status).toBe(302);
        expect(res.headers.get('Location')).toBe(FILE_URL);
        expect(res.headers.get('Cache-Control')).toBe('no-store');
        expect(mocks.fetchPodcastBySlug).toHaveBeenCalledWith(slug);
    });

    test('redirects to the podcast file and schedules tracking for a .mp3-suffixed inbound slug', async () => {
        const request = makeRequest('ep-1.mp3', {headers: {'user-agent': 'PodcatcherApp/1.0'}});
        const response = await GET(request, {params: Promise.resolve({slug: 'ep-1.mp3'})});

        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe(FILE_URL);
        expect(response.headers.get('cache-control')).toBe('no-store');
        // The trailing .mp3 must be stripped before the Strapi lookup.
        expect(mocks.fetchPodcastBySlug).toHaveBeenCalledWith('ep-1');
        expect(mocks.afterCallbacks).toHaveLength(1);

        await mocks.afterCallbacks[0]();

        expect(mocks.sendPodcastDownloadEvent).toHaveBeenCalledWith({slug: 'ep-1', title: 'Episode 1', request});
    });

    test('does not track HEAD and still records the following GET', async () => {
        expect((await download('ep-1.mp3', {method: 'HEAD'})).status).toBe(302);
        expect(mocks.afterCallbacks).toHaveLength(0);

        expect((await download()).status).toBe(302);
        expect(mocks.afterCallbacks).toHaveLength(1);
    });

    test.each([
        ['bytes=0-1023', 1],
        ['bytes=1-', 0],
    ])('schedules tracking for range %s only when it starts at byte 0', async (range, scheduled) => {
        expect((await download('ep-1.mp3', {headers: {range}})).status).toBe(302);
        expect(mocks.afterCallbacks).toHaveLength(scheduled);
    });

    test('still redirects but does not track when FEED_AUDIO_TRACKING_ENABLED is off', async () => {
        vi.stubEnv('FEED_AUDIO_TRACKING_ENABLED', 'false');
        const response = await download('ep-1.mp3', {headers: {'user-agent': 'PodcatcherApp/1.0'}});

        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe(FILE_URL);
        expect(mocks.afterCallbacks).toHaveLength(0);
        expect(mocks.sendPodcastDownloadEvent).not.toHaveBeenCalled();
    });

    test('deduplicates repeated countable requests for the same slug and client IP', async () => {
        for (let i = 0; i < 3; i++) {
            expect((await download('ep-1.mp3', fromIp('198.51.100.9'))).status).toBe(302);
        }
        // Only the first request within the dedup window schedules tracking.
        expect(mocks.afterCallbacks).toHaveLength(1);
    });

    test('different client IPs are counted separately', async () => {
        expect((await download('ep-1.mp3', fromIp('198.51.100.10'))).status).toBe(302);
        expect((await download('ep-1.mp3', fromIp('198.51.100.11'))).status).toBe(302);
        expect(mocks.afterCallbacks).toHaveLength(2);
    });

    test('returns 429 after the per-client event cap, across slugs', async () => {
        // Different slugs each time: the old per-slug dedupe key would let this pass.
        for (let i = 0; i < 20; i++) {
            expect((await download(`episode-${i}`, fromIp('203.0.113.77'))).status).toBe(302);
        }

        const capped = await download('episode-final', fromIp('203.0.113.77'));
        expect(capped.status).toBe(429);
        expect(capped.headers.get('Retry-After')).toBeTruthy();
        expect(capped.headers.get('Cache-Control')).toBe('no-store');

        // A different client is unaffected.
        expect((await download('episode-final', fromIp('203.0.113.78'))).status).toBe(302);
    });

    test('does not spend the event budget on HEAD probes', async () => {
        for (let i = 0; i < 25; i++) {
            expect((await download('valid-slug', fromIp('203.0.113.99', 'HEAD'))).status).toBe(302);
        }
        expect((await download('valid-slug', fromIp('203.0.113.99'))).status).toBe(302);
    });
});
