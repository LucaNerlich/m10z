import {describe, expect, test, vi} from 'vitest';

const mocks = vi.hoisted(() => ({
    fetchAuthorBySlug: vi.fn(),
}));

vi.mock('@/src/lib/strapiContent', () => ({
    fetchAuthorBySlug: mocks.fetchAuthorBySlug,
    fetchCategoryBySlug: vi.fn(),
}));

import {generateAuthorContentMetadata} from './AuthorContentPage';

async function metadataFor(page?: string) {
    mocks.fetchAuthorBySlug.mockResolvedValue({
        id: 1,
        slug: 'jane',
        title: 'Jane',
        description: null,
        avatar: null,
    });

    return generateAuthorContentMetadata({
        params: Promise.resolve({slug: 'jane'}),
        searchParams: Promise.resolve(page ? {page} : {}),
        sectionLabel: 'Artikel',
        sectionPath: 'artikel',
    });
}

describe('generateAuthorContentMetadata pagination', () => {
    test('canonicalizes page 2 with its query parameter', async () => {
        const metadata = await metadataFor('2');
        expect(metadata.alternates?.canonical).toContain('/team/jane/artikel?page=2');
        expect(metadata.openGraph?.url).toContain('/team/jane/artikel?page=2');
    });

    test('keeps the bare path for page 1', async () => {
        const metadata = await metadataFor(undefined);
        expect(metadata.alternates?.canonical).toContain('/team/jane/artikel');
        expect(metadata.alternates?.canonical).not.toContain('page=');
    });
});
