import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach, describe, expect, test, vi} from 'vitest';

const {buildContentFeed} = vi.hoisted(() => ({buildContentFeed: vi.fn()}));

vi.mock('@/src/lib/contentFeed', () => ({buildContentFeed}));
vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND');
    },
}));

// Render next/image's getImageProps as plain props so the test can inspect
// which image ends up in which slot.
vi.mock('next/image', () => ({
    getImageProps: ({
        src,
        alt,
        className,
        sizes,
        loading,
    }: {
        src: string;
        alt?: string;
        className?: string;
        sizes?: string;
        loading?: string;
    }) => ({props: {src, alt, className, sizes, loading, srcSet: src}}),
}));

import {HomePage} from './HomePage';

function feedItem(overrides: Record<string, unknown> = {}) {
    return {
        type: 'article',
        slug: 'a',
        title: 'Erster Artikel',
        description: 'Beschreibung',
        publishedAt: '2026-04-20T09:00:00.000Z',
        cover: {url: 'https://cdn.example.test/cover.jpg', width: 400, height: 400, blurhash: 'coverhash'},
        banner: {url: 'https://cdn.example.test/banner.jpg', width: 800, height: 450, blurhash: 'bannerhash'},
        wordCount: 100,
        href: '/artikel/a',
        ...overrides,
    };
}

function feedResponse(items: Array<Record<string, unknown>>) {
    return {
        items,
        pagination: {page: 1, pageSize: 10, pageCount: 1, total: items.length},
        hasNextPage: false,
    };
}

describe('HomePage', () => {
    afterEach(() => {
        buildContentFeed.mockReset();
    });

    test('renders exactly one <img> per card (no hidden cover/banner pair)', async () => {
        buildContentFeed.mockResolvedValue(
            feedResponse([feedItem(), feedItem({slug: 'b', href: '/artikel/b', title: 'Zweiter Artikel'})]),
        );

        const html = renderToStaticMarkup(await HomePage({page: 1}));

        expect(html.match(/<img /g)).toHaveLength(2);
    });

    test('returns notFound for a page past the end of the feed', async () => {
        buildContentFeed.mockResolvedValue({
            items: [],
            pagination: {page: 50, pageSize: 10, pageCount: 2, total: 12},
            hasNextPage: false,
        });

        await expect(HomePage({page: 50})).rejects.toThrow('NEXT_NOT_FOUND');
    });

    test('marks only the first card image as eager', async () => {
        buildContentFeed.mockResolvedValue(
            feedResponse([feedItem(), feedItem({slug: 'b', href: '/artikel/b', title: 'Zweiter Artikel'})]),
        );

        const html = renderToStaticMarkup(await HomePage({page: 1}));

        // One eager/preloaded LCP image instead of one per card.
        expect(html.match(/loading="eager"/g)).toHaveLength(1);
    });

    test('uses the banner for compact 1x1 cards and the cover for tall 1x2 cards', async () => {
        buildContentFeed.mockResolvedValue(
            feedResponse([
                feedItem({slug: 'a', description: 'kurz'}),
                feedItem({slug: 'b', href: '/artikel/b', description: 'x'.repeat(300)}),
            ]),
        );

        const html = renderToStaticMarkup(await HomePage({page: 1}));

        expect(html.match(/<img /g)).toHaveLength(2);
        expect(html).toContain('<img src="https://cdn.example.test/banner.jpg"');
        expect(html).toContain('<img src="https://cdn.example.test/cover.jpg"');
        expect(html).not.toContain('<picture>');
        expect(html).not.toContain('<source ');
    });

    test('uses the banner for the bento lead and art-directs the side and wide cards', async () => {
        buildContentFeed.mockResolvedValue(
            feedResponse(
                Array.from({length: 4}, (_, index) =>
                    feedItem({
                        slug: `item-${index}`,
                        href: `/artikel/item-${index}`,
                        title: `Beitrag ${index}`,
                    }),
                ),
            ),
        );

        const html = renderToStaticMarkup(await HomePage({page: 1}));

        expect(html.match(/<img /g)).toHaveLength(4);
        expect(html.match(/<picture>/g)).toHaveLength(3);
        expect(html.match(/media="\(max-width: 1199px\)"/g)).toHaveLength(2);
        expect(html.match(/media="\(max-width: 1023px\)"/g)).toHaveLength(1);
        expect(html.match(/src="https:\/\/cdn\.example\.test\/banner\.jpg"/g)).toHaveLength(1);
        expect(html.match(/src="https:\/\/cdn\.example\.test\/cover\.jpg"/g)).toHaveLength(3);
    });

    test('art-directs wide 2x1 cards: banner on mobile, cover on desktop', async () => {
        buildContentFeed.mockResolvedValue(
            feedResponse([
                feedItem({slug: 'a', description: 'kurz'}),
                feedItem({slug: 'b', href: '/artikel/b', description: 'x'.repeat(100)}),
                feedItem({slug: 'c', href: '/artikel/c', description: 'x'.repeat(300)}),
            ]),
        );

        const html = renderToStaticMarkup(await HomePage({page: 1}));

        expect(html.match(/<picture>/g)).toHaveLength(1);
        expect(html.match(/<source /g)).toHaveLength(1);
        expect(html).toContain('<source media="(max-width: 767px)" srcSet="https://cdn.example.test/banner.jpg"');
        expect(html).toContain('<img src="https://cdn.example.test/cover.jpg"');
    });

    test('falls back to the remaining image when one media type is missing', async () => {
        buildContentFeed.mockResolvedValue(
            feedResponse([
                feedItem({slug: 'a', description: 'kurz'}),
                feedItem({slug: 'b', href: '/artikel/b', description: 'x'.repeat(100), cover: {}}),
                feedItem({slug: 'c', href: '/artikel/c', description: 'x'.repeat(300), banner: {}}),
            ]),
        );

        const html = renderToStaticMarkup(await HomePage({page: 1}));

        expect(html.match(/<img /g)).toHaveLength(3);
        expect(html).not.toContain('<picture>');
        expect(html).not.toContain('<source ');
        // The fallback 2x1 card uses its banner, and the tall card uses its cover.
        expect(html.match(/src="https:\/\/cdn\.example\.test\/banner\.jpg"/g)).toHaveLength(2);
        expect(html.match(/src="https:\/\/cdn\.example\.test\/cover\.jpg"/g)).toHaveLength(1);
    });

    test('renders a mixed masonry layout with all four card sizes for a full page', async () => {
        buildContentFeed.mockResolvedValue(
            feedResponse(
                Array.from({length: 10}, (_, index) =>
                    feedItem({
                        slug: `item-${index}`,
                        href: `/artikel/item-${index}`,
                        description: 'x'.repeat((index + 1) * 10),
                    }),
                ),
            ),
        );

        const html = renderToStaticMarkup(await HomePage({page: 1}));

        expect(html).toMatch(/size1x1/);
        expect(html).toMatch(/size2x1/);
        expect(html).toMatch(/size1x2/);
        expect(html).toMatch(/size2x2/);
    });

    test('puts the newest four items in the bento grid and the rest in the masonry', async () => {
        buildContentFeed.mockResolvedValue(
            feedResponse(
                Array.from({length: 10}, (_, index) =>
                    feedItem({
                        slug: `item-${index}`,
                        href: `/artikel/item-${index}`,
                        title: `Beitrag ${index}`,
                        description: 'x'.repeat((index + 1) * 10),
                    }),
                ),
            ),
        );

        const html = renderToStaticMarkup(await HomePage({page: 1}));

        expect(html.match(/class="[^"]*bentoCard/g)).toHaveLength(4);
        expect(html).toMatch(/bentoLead/);
        expect(html).toMatch(/bentoWide/);
        // The remaining six cards are the masonry, which mixes the variants.
        const masonryCards = html.match(/class="[^"]*(?:size1x1|size2x1|size1x2|size2x2)/g) ?? [];
        expect(masonryCards).toHaveLength(6);
        expect(html).toMatch(/size1x1/);
        expect(html).toMatch(/size2x1/);
        expect(html).toMatch(/size1x2/);
        expect(html).toMatch(/size2x2/);
    });
});
