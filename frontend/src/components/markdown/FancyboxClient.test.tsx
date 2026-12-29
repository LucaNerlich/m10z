// @vitest-environment jsdom
import {act} from 'react';
import {describe, expect, test, vi} from 'vitest';

const bind = vi.hoisted(() => vi.fn());

vi.mock('@fancyapps/ui', () => ({
    Fancybox: {bind, destroy: vi.fn()},
}));

import {container, render, setupRender} from '@/src/test/render';
import {FancyboxClient} from './FancyboxClient';

setupRender({before: () => bind.mockClear()});

async function renderAndGetOptions() {
    await render(
        <FancyboxClient>
            <div />
        </FancyboxClient>,
    );
    // The effect dynamically imports the module; flush the microtask queue.
    await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
    });
    expect(bind).toHaveBeenCalledTimes(1);
    return bind.mock.calls[0][1].Carousel as {
        formatCaption: (carousel: unknown, slide: {caption?: unknown}) => unknown;
    };
}

describe('FancyboxClient captions', () => {
    test('renders an HTML caption as text, not markup', async () => {
        const carousel = await renderAndGetOptions();
        const payload = '<img src=x onerror=alert(1)>';

        const caption = carousel.formatCaption({}, {caption: payload}) as HTMLElement;

        expect(caption).toBeInstanceOf(HTMLElement);
        expect(caption.textContent).toBe(payload);
        expect(caption.innerHTML).not.toContain('<img');
    });

    test('returns no element for an empty caption', async () => {
        const carousel = await renderAndGetOptions();
        expect(carousel.formatCaption({}, {caption: ''})).toBe('');
        expect(carousel.formatCaption({}, {})).toBe('');
    });
});
