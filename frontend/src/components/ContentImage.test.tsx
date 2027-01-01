// @vitest-environment jsdom
import {describe, expect, test, vi} from 'vitest';

vi.mock('next/image', () => ({
    // Surface the placeholder props so the test can assert the fallback logic.
    default: ({
        alt,
        placeholder,
        blurDataURL,
        sizes,
    }: {
        alt?: string;
        placeholder?: string;
        blurDataURL?: string;
        sizes?: string;
    }) => <img alt={alt} data-placeholder={placeholder ?? ''} data-blur={blurDataURL ?? ''} data-sizes={sizes ?? ''} />,
}));

import {container, render, setupRender} from '@/src/test/render';
import {ContentImage} from './ContentImage';

const BLURHASH = 'data:image/png;base64,AAAA';

setupRender();

function renderedImage(): HTMLImageElement {
    const img = container.querySelector('img');
    expect(img, 'expected ContentImage to render an <img>').not.toBeNull();
    return img as HTMLImageElement;
}

describe('ContentImage placeholder', () => {
    test("degrades placeholder='blur' to 'empty' when there is no blurhash", async () => {
        await render(<ContentImage src='https://m10z.de/a.jpg' alt='cover' width={400} height={225} placeholder='blur' />);

        expect(renderedImage().dataset.placeholder).toBe('empty');
        expect(renderedImage().dataset.blur).toBe('');
    });

    test("keeps placeholder='blur' with the blurDataURL when a blurhash exists", async () => {
        await render(
            <ContentImage src='https://m10z.de/a.jpg' alt='cover' width={400} height={225} placeholder='blur' blurhash={BLURHASH} />,
        );

        expect(renderedImage().dataset.placeholder).toBe('blur');
        expect(renderedImage().dataset.blur).toBe(BLURHASH);
    });

    test("keeps placeholder='blur' for a static import that carries blurDataURL", async () => {
        await render(
            <ContentImage
                src={{
                    src: '/_next/static/media/m10z.0123.jpg',
                    width: 400,
                    height: 225,
                    blurDataURL: 'data:image/jpeg;base64,BBBB',
                }}
                alt='cover'
                width={400}
                height={225}
                placeholder='blur'
            />,
        );

        expect(renderedImage().dataset.placeholder).toBe('blur');
    });

    test("defaults to 'empty' when no placeholder is requested", async () => {
        await render(<ContentImage src='https://m10z.de/a.jpg' alt='cover' width={400} height={225} />);

        expect(renderedImage().dataset.placeholder).toBe('empty');
    });

    test('forwards sizes to next/image so cards pick a rendered-size candidate', async () => {
        await render(
            <ContentImage src='https://m10z.de/a.jpg' alt='cover' width={400} height={225} sizes='33vw' />,
        );

        expect(renderedImage().dataset.sizes).toBe('33vw');
    });

    test('marks the container as full bleed when requested', async () => {
        await render(
            <ContentImage src='https://m10z.de/a.jpg' alt='cover' width={400} height={225} fullBleed />,
        );

        expect(container.querySelector('div')?.className).toContain('fullBleed');
    });
});
