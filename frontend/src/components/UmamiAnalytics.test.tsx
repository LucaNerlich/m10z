// @vitest-environment jsdom
import React from 'react';
import {describe, expect, test, vi} from 'vitest';

const pathname = vi.hoisted(() => ({current: '/'}));

vi.mock('next/navigation', () => ({usePathname: () => pathname.current}));
vi.mock('next/script', () => ({
    default: ({src, ...rest}: {src: string; [key: string]: unknown}) => (
        <span data-script-src={src} {...rest} />
    ),
}));

import {container, render, setupRender} from '@/src/test/render';
import UmamiAnalytics, {umamiBeforeSend} from './UmamiAnalytics';

setupRender({
    before: () => vi.stubEnv('NEXT_PUBLIC_UMAMI_WEBSITE_ID', 'test-website'),
    after: () => vi.unstubAllEnvs(),
});

async function renderAt(path: string): Promise<HTMLElement[]> {
    pathname.current = path;
    await render(<UmamiAnalytics />);
    return Array.from(container.querySelectorAll('[data-script-src]')) as HTMLElement[];
}

describe('UmamiAnalytics', () => {
    test('loads the tracker and the recorder on a normal page without the query string', async () => {
        const scripts = await renderAt('/artikel/erstes-spiel-test');
        expect(scripts.some((el) => el.getAttribute('data-script-src')?.endsWith('/script.js'))).toBe(true);
        expect(scripts.some((el) => el.getAttribute('data-script-src')?.endsWith('/recorder.js'))).toBe(true);
        for (const el of scripts) {
            expect(el.getAttribute('data-exclude-search')).toBe('true');
        }
    });

    test('renders nothing on a preview route', async () => {
        expect(await renderAt('/preview/artikel/erstes-spiel-test')).toEqual([]);
    });

    test('reloads into a preview route when a tracker is already loaded', async () => {
        const reload = vi.fn();
        const originalLocation = window.location;
        Object.defineProperty(window, 'location', {
            configurable: true,
            value: {...originalLocation, reload},
        });
        (window as unknown as {umami?: unknown}).umami = () => undefined;

        try {
            await renderAt('/preview/artikel/erstes-spiel-test');
            expect(reload).toHaveBeenCalledTimes(1);
        } finally {
            delete (window as unknown as {umami?: unknown}).umami;
            Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});
        }
    });
});

describe('umamiBeforeSend', () => {
    test('drops preview pageviews and passes everything else through', () => {
        const normal = {url: '/artikel/erstes-spiel'};
        expect(umamiBeforeSend('pageview', normal)).toBe(normal);
        expect(umamiBeforeSend('pageview', {url: '/preview/artikel/erstes-spiel'})).toBe(false);
        expect(umamiBeforeSend('pageview', {url: 'https://m10z.de/preview'})).toBe(false);
    });

    test('is assigned on a preview-first document', async () => {
        await renderAt('/preview/artikel/erstes-spiel');
        expect(
            typeof (window as unknown as {__m10zBeforeSend?: unknown}).__m10zBeforeSend,
        ).toBe('function');
    });
});
