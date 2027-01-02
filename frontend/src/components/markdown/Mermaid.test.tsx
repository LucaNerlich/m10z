// @vitest-environment jsdom
import {describe, expect, test, vi} from 'vitest';

const {renderMock} = vi.hoisted(() => ({
    renderMock: vi.fn(),
}));

vi.mock('pele', () => ({render: renderMock}));
vi.mock('@/src/lib/analytics/umami', () => ({umamiEventId: (parts: string[]) => parts.join(':')}));

import {container, render, setupRender} from '@/src/test/render';
import {Mermaid} from './Mermaid';

// React 19 warns unless it knows the test environment drives `act`.
setupRender({
    before: () => {
        renderMock.mockReset();
        vi.spyOn(console, 'error').mockImplementation(() => {});
    },
    after: () => {
        vi.restoreAllMocks();
    },
});

describe('Mermaid', () => {
    test('renders the SVG and uses it for the lightbox image', async () => {
        renderMock.mockReturnValue({svg: '<svg id="diagram" width="200" height="100"></svg>'});

        await render(<Mermaid chart='  graph A  ' />);

        expect(renderMock).toHaveBeenCalledWith(
            'graph A',
            expect.objectContaining({idPrefix: expect.any(String), links: false}),
        );
        expect(container.innerHTML).toContain('id="diagram"');

        const link = container.querySelector('a');
        expect(link?.getAttribute('data-fancybox')).toBe('article-gallery');
        expect(decodeURIComponent(link?.getAttribute('href') ?? '')).toContain('<svg id="diagram"');
    });

    test('gives each diagram a unique, SVG-safe id prefix', async () => {
        renderMock.mockReturnValue({svg: '<svg></svg>'});

        await render(
            <>
                <Mermaid chart='graph A' />
                <Mermaid chart='graph A' />
            </>,
        );

        const prefixes = renderMock.mock.calls.map(([, options]) => options.idPrefix);
        expect(new Set(prefixes).size).toBe(2);
        for (const prefix of prefixes) {
            expect(prefix).toMatch(/^[a-zA-Z0-9_-]+$/);
        }
    });

    test('reports an empty diagram without calling the renderer', async () => {
        await render(<Mermaid chart='   ' />);

        expect(renderMock).not.toHaveBeenCalled();
        expect(container.textContent).toContain('Empty Mermaid diagram');
    });

    test('shows an error with the source and no Fancybox slide when rendering fails', async () => {
        renderMock.mockImplementation(() => {
            throw new Error('bad chart');
        });

        await render(<Mermaid chart='graph bad' />);

        expect(container.textContent).toContain('Failed to render Mermaid diagram: bad chart');
        expect(container.textContent).toContain('graph bad');
        expect(container.querySelector('[data-fancybox]')).toBeNull();
    });

    test('recovers when a failing chart is replaced by a valid one', async () => {
        renderMock.mockImplementationOnce(() => {
            throw new Error('bad chart');
        });
        renderMock.mockReturnValueOnce({svg: '<svg id="good"></svg>'});

        await render(<Mermaid chart='graph bad' />);
        expect(container.textContent).toContain('Failed to render');

        await render(<Mermaid chart='graph good' />);

        expect(renderMock).toHaveBeenCalledTimes(2);
        expect(container.innerHTML).toContain('id="good"');
        expect(container.textContent).not.toContain('Failed to render');
    });
});
