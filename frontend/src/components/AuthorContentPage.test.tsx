import {describe, expect, test, vi} from 'vitest';

const mocks = vi.hoisted(() => ({
    fetchAuthorBySlug: vi.fn(),
    fetchCategoryBySlug: vi.fn(),
}));

vi.mock('@/src/lib/strapiContent', () => ({
    fetchAuthorBySlug: mocks.fetchAuthorBySlug,
    fetchCategoryBySlug: mocks.fetchCategoryBySlug,
}));
vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND');
    },
}));

import {AuthorContentPage} from './AuthorContentPage';

describe('AuthorContentPage out-of-range pages', () => {
    test('calls notFound for a page past the end of the list', async () => {
        mocks.fetchCategoryBySlug.mockResolvedValue(null);
        mocks.fetchAuthorBySlug.mockResolvedValue({
            id: 1,
            slug: 'jane',
            title: 'Jane',
            description: null,
            avatar: null,
        });
        const fetchPage = vi.fn().mockResolvedValue({
            items: [],
            pagination: {page: 2, pageSize: 12, pageCount: 1, total: 1},
            hasNextPage: false,
        });

        await expect(
            AuthorContentPage({
                params: Promise.resolve({slug: 'jane'}),
                searchParams: Promise.resolve({page: '2'}),
                sectionLabel: 'Artikel',
                sectionPath: 'artikel',
                activeSection: 'artikel',
                fetchPage,
                renderCard: () => null,
                emptyMessageNoFilter: 'Keine Artikel',
                emptyMessageCategoryFilter: 'Keine Artikel in dieser Kategorie',
            }),
        ).rejects.toThrow('NEXT_NOT_FOUND');
    });
});
