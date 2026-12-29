// @vitest-environment jsdom
import {describe, expect, test, vi} from 'vitest';

vi.mock('next/image', () => ({
    // Surface the placeholder props the card hands to next/image.
    default: ({alt, placeholder, blurDataURL}: {alt?: string; placeholder?: string; blurDataURL?: string}) => (
        <img alt={alt} data-placeholder={placeholder ?? ''} data-blur={blurDataURL ?? ''} />
    ),
}));

import {container, render as renderNode, setupRender} from '@/src/test/render';
import {type StrapiCategoryRef} from '@/src/lib/strapi/media';

import {CategoryCard} from './CategoryCard';

setupRender();

function media(host: string, blurhash: string) {
    return {
        url: `https://cms.m10z.de/uploads/${host}.jpg`,
        width: 1200,
        height: 675,
        blurhash,
        alternativeText: null,
        caption: null,
    };
}

async function render(category: StrapiCategoryRef): Promise<void> {
    await renderNode(<CategoryCard category={category} />);
}

function renderedImage(): HTMLImageElement {
    const img = container.querySelector('img');
    expect(img, 'expected the card to render an <img>').not.toBeNull();
    return img as HTMLImageElement;
}

describe('CategoryCard blurhash source', () => {
    const banner = media('banner', 'banner-hash');
    const cover = media('cover', 'cover-hash');

    test.each([
        ['takes the blur placeholder from the banner when a banner is shown', {banner, cover}, 'banner-hash'],
        ['uses the banner blurhash for a banner-only category', {banner}, 'banner-hash'],
        ['still uses the cover blurhash for a cover-only category', {cover}, 'cover-hash'],
    ])('%s', async (_, images, expected) => {
        await render({slug: 'gaming', title: 'Gaming', ...images});

        expect(renderedImage().dataset.placeholder).toBe('blur');
        expect(renderedImage().dataset.blur).toBe(expected);
    });
});
