// @vitest-environment jsdom
import {act} from 'react';
import {describe, expect, test, vi} from 'vitest';

vi.mock('next/image', () => ({
    // Surface the placeholder props so the test can assert the blur wiring.
    default: ({
        alt,
        placeholder,
        blurDataURL,
        onError,
    }: {
        alt?: string;
        placeholder?: string;
        blurDataURL?: string;
        onError?: () => void;
    }) => (
        <img
            alt={alt}
            data-placeholder={placeholder ?? ''}
            data-blur={blurDataURL ?? ''}
            onError={onError}
        />
    ),
}));

import {container, render, setupRender} from '@/src/test/render';
import {GalleryImage} from './GalleryImage';
import {Image} from './Image';

const BLURHASH = 'data:image/png;base64,AAAA';
const SRC = 'https://cms.m10z.de/uploads/a.jpg';

setupRender();

function renderedImage(): HTMLImageElement {
    const img = container.querySelector('img');
    expect(img, 'expected GalleryImage to render an <img>').not.toBeNull();
    return img as HTMLImageElement;
}

describe('GalleryImage blur placeholder', () => {
    test("uses placeholder='blur' with the media-index blurhash", async () => {
        await render(
            <GalleryImage src={SRC} alt='cover' blurhash={BLURHASH} />
        );

        expect(renderedImage().dataset.placeholder).toBe('blur');
        expect(renderedImage().dataset.blur).toBe(BLURHASH);
    });

    test("falls back to placeholder='empty' without a blurhash", async () => {
        await render(<GalleryImage src={SRC} alt='cover' />);

        expect(renderedImage().dataset.placeholder).toBe('empty');
        expect(renderedImage().dataset.blur).toBe('');
    });
});

describe('GalleryImage load errors', () => {
    test('shows the load-error warning when the image fails', async () => {
        await render(<GalleryImage src={SRC} alt='cover' />);

        const img = renderedImage();
        await act(async () => {
            img.dispatchEvent(new Event('error'));
        });

        expect(container.textContent).toContain('Bild konnte nicht geladen werden');
        expect(container.textContent).toContain('Datei ist möglicherweise nicht mehr verfügbar');
        expect(container.querySelector('img')).toBeNull();
    });
});

describe('GalleryImage failure handling', () => {
    test('shows the unauthorized warning for a blocked host', async () => {
        await render(<Image src='https://evil.example/x.jpg' alt='x' />);

        expect(container.textContent).toContain('Die Domain ist nicht autorisiert');
    });

    test('retries when the src changes after a failure', async () => {
        await render(<GalleryImage src={SRC} alt='cover' />);
        const img = renderedImage();
        await act(async () => {
            img.dispatchEvent(new Event('error'));
        });
        expect(container.textContent).toContain('Datei ist möglicherweise nicht mehr verfügbar');

        await render(<GalleryImage src='https://cms.m10z.de/uploads/b.jpg' alt='cover' />);

        expect(container.querySelector('img')).not.toBeNull();
    });
});
