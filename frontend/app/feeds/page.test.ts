import {describe, expect, test, vi} from 'vitest';

const mocks = vi.hoisted(() => ({
    getFeedsInfo: vi.fn(),
}));

vi.mock('@/src/lib/strapi/singleTypes', () => ({
    getFeedsInfo: mocks.getFeedsInfo,
}));

vi.mock('@/src/lib/markdown/Markdown', () => ({
    Markdown: () => null,
}));

import FeedsPage from './page';

describe('FeedsPage cache tags', () => {
    test('does not override the default about-feed tag', async () => {
        mocks.getFeedsInfo.mockResolvedValue({title: 'RSS-Feeds', content: 'Feeds'});

        await FeedsPage();

        expect(mocks.getFeedsInfo).toHaveBeenCalledWith();
    });
});
