// @vitest-environment jsdom
import {describe, expect, test, vi} from 'vitest';

import {container, render as renderNode, setupRender} from '@/src/test/render';
import {useIsMac} from './useIsMac';

function setPlatform(platform: string): void {
    Object.defineProperty(window.navigator, 'platform', {value: platform, configurable: true});
}

function Consumer() {
    return <output>{useIsMac() ? 'mac' : 'other'}</output>;
}

setupRender({after: () => vi.restoreAllMocks()});

async function render(): Promise<string> {
    await renderNode(<Consumer />);
    return container.textContent ?? '';
}

describe('useIsMac', () => {
    test.each(['MacIntel', 'Macintosh', 'iPhone', 'iPad', 'iPod'])('true for %s', async (platform) => {
        setPlatform(platform);
        expect(await render()).toBe('mac');
    });

    test.each(['Win32', 'Linux x86_64', ''])('false for %s', async (platform) => {
        setPlatform(platform);
        expect(await render()).toBe('other');
    });
});
