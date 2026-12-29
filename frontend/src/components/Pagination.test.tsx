// @vitest-environment jsdom
import {type ReactNode} from 'react';
import {describe, expect, test, vi} from 'vitest';

vi.mock('next/link', () => ({
    default: ({href, className, children}: {href: string; className?: string; children: ReactNode}) => (
        <a href={href} className={className}>
            {children}
        </a>
    ),
}));

import {container, render, setupRender} from '@/src/test/render';
import {Pagination} from './Pagination';

setupRender();

async function renderPagination(props: {
    currentPage: number;
    totalPages: number;
    previousHref?: string;
    nextHref?: string;
}): Promise<void> {
    await render(<Pagination {...props} />);
}

describe('Pagination', () => {
    // Reachable on the home feed: `totalPages` uses raw totals while
    // `hasNextPage` is capped by the fetchable window, so the next page can
    // exist without an href.
    test.each([
        ['non-last-page', {previousHref: '/?page=1'}, 'Weiter', '/?page=3', '/?page=1', 'Zurück'],
        ['non-first-page', {nextHref: '/?page=3'}, 'Zurück', '/?page=1', '/?page=3', 'Weiter'],
    ])('renders a disabled button for the href-less %s state', async (_, hrefs, disabled, missing, href, label) => {
        await renderPagination({currentPage: 2, totalPages: 5, ...hrefs});

        const buttons = container.querySelectorAll('button');
        expect(buttons).toHaveLength(1);
        expect(buttons[0].textContent).toBe(disabled);
        expect(buttons[0].disabled).toBe(true);
        expect(container.querySelector(`a[href="${missing}"]`)).toBeNull();
        expect(container.querySelector(`a[href="${href}"]`)?.textContent).toBe(label);
    });
});
