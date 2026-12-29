import {describe, expect, test, vi} from 'vitest';

vi.mock('next/navigation', () => ({
    notFound: vi.fn(() => {
        throw new Error('NEXT_NOT_FOUND');
    }),
}));
vi.mock('next/headers', () => ({headers: vi.fn()}));

import {handlePreviewFetchError, isValidPreviewToken, previewToken} from './page';

describe('handlePreviewFetchError', () => {
    test('returns null only for a genuine 404', () => {
        const notFoundError = Object.assign(new Error('not found'), {status: 404});
        expect(handlePreviewFetchError(notFoundError, 'slug', 'article')).toBeNull();
    });

    test('rethrows a transient 5xx instead of rendering a 404', () => {
        const failure = Object.assign(new Error('Strapi 500'), {status: 500});
        expect(() => handlePreviewFetchError(failure, 'slug', 'article')).toThrow('Strapi 500');
    });

    test('rethrows a missing-token configuration error', () => {
        const failure = new Error('STRAPI_API_TOKEN is required for privileged Strapi reads');
        expect(() => handlePreviewFetchError(failure, 'slug', 'article')).toThrow(
            /STRAPI_API_TOKEN/,
        );
    });
});

describe('previewToken', () => {
    test('binds the HMAC to the status and matches the admin handler format', async () => {
        const {createHmac} = await import('node:crypto');

        const draft = previewToken('secret', 'api::article.article', 'slug', 'draft');
        const published = previewToken('secret', 'api::article.article', 'slug', 'published');

        expect(draft).toBe(
            createHmac('sha256', 'secret').update('api::article.article:slug:draft').digest('hex'),
        );
        expect(draft).not.toBe(published);
    });
});

describe('isValidPreviewToken', () => {
    const uid = 'api::article.article';

    test('accepts the status-bound token', () => {
        expect(isValidPreviewToken('secret', uid, 'slug', 'draft', previewToken('secret', uid, 'slug', 'draft'))).toBe(true);
    });

    test('does not accept a token issued for the other status', () => {
        expect(
            isValidPreviewToken('secret', uid, 'slug', 'published', previewToken('secret', uid, 'slug', 'draft')),
        ).toBe(false);
    });

    test('rejects the legacy status-less token of a stale backend', async () => {
        const {createHmac} = await import('node:crypto');
        const token = createHmac('sha256', 'secret').update(`${uid}:slug`).digest('hex');

        expect(isValidPreviewToken('secret', uid, 'slug', 'draft', token)).toBe(false);
        expect(isValidPreviewToken('secret', uid, 'slug', 'published', token)).toBe(false);
    });

    test('rejects a missing or foreign token', () => {
        expect(isValidPreviewToken('secret', uid, 'slug', 'draft', null)).toBe(false);
        expect(isValidPreviewToken('secret', uid, 'slug', 'draft', 'f'.repeat(64))).toBe(false);
    });
});
