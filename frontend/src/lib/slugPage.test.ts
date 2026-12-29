import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

const mocks = vi.hoisted(() => ({fetchRelatedArticles: vi.fn(), fetchRelatedPodcasts: vi.fn()}));

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NOT_FOUND');
    },
}));
vi.mock('@/src/lib/strapiContent', () => mocks);

import {loadRelatedContent, loadSlugPage} from './slugPage';

const params = (slug: string) => Promise.resolve({slug});

describe('loadSlugPage', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.stubEnv('NEXT_PHASE', 'phase-production-server');
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
    });

    test('returns the validated slug and entity', async () => {
        await expect(loadSlugPage(params('gaming'), 'article', async () => ({id: 1}))).resolves.toEqual({
            slug: 'gaming',
            data: {id: 1},
        });
    });

    test('rejects an invalid slug before fetching', async () => {
        const fetchBySlug = vi.fn();
        await expect(loadSlugPage(params('../etc/passwd'), 'article', fetchBySlug)).rejects.toThrow('NOT_FOUND');
        expect(fetchBySlug).not.toHaveBeenCalled();
    });

    test('rethrows transient failures at runtime and 404s during the build', async () => {
        const failure = new Error('boom');
        const fetchBySlug = () => Promise.reject(failure);
        await expect(loadSlugPage(params('gaming'), 'article', fetchBySlug, true)).rejects.toBe(failure);
        expect(console.error).toHaveBeenCalledWith('Error fetching article for slug "gaming":', 'boom');

        vi.stubEnv('NEXT_PHASE', 'phase-production-build');
        await expect(loadSlugPage(params('gaming'), 'article', fetchBySlug, true)).rejects.toThrow('NOT_FOUND');
    });

    test('treats thrown 404s as absence only when asked', async () => {
        const missing = Object.assign(new Error('missing'), {status: 404});
        const fetchBySlug = () => Promise.reject(missing);
        await expect(loadSlugPage(params('gaming'), 'article', fetchBySlug, true)).rejects.toThrow('NOT_FOUND');
        await expect(loadSlugPage(params('gaming'), 'category', fetchBySlug)).rejects.toBe(missing);
    });
});

describe('loadRelatedContent', () => {
    test('degrades a failed lookup to an empty list', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mocks.fetchRelatedArticles.mockRejectedValue(new Error('boom'));
        mocks.fetchRelatedPodcasts.mockResolvedValue([{id: 2}]);

        await expect(loadRelatedContent('post', [{slug: 'gaming'}])).resolves.toEqual({
            articles: [],
            podcasts: [{id: 2}],
        });
        expect(mocks.fetchRelatedPodcasts).toHaveBeenCalledWith(['gaming'], 'post');
        expect(errorSpy).toHaveBeenCalledWith('Failed to fetch related articles for slug "post":', 'boom');
        errorSpy.mockRestore();
    });
});
