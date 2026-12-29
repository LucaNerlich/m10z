// @vitest-environment jsdom
import {beforeEach, describe, expect, test, vi} from 'vitest';

import {container, render, setupRender} from '@/src/test/render';

const mocks = vi.hoisted(() => ({trackClientError: vi.fn(), reloadForStaleChunk: vi.fn()}));
vi.mock('@/src/lib/analytics/clientErrorTracking', () => ({trackClientError: mocks.trackClientError}));
vi.mock('@/src/lib/staleChunkReload', () => ({reloadForStaleChunk: mocks.reloadForStaleChunk}));

import {useStaleChunkRecovery} from './useStaleChunkRecovery';

setupRender();
beforeEach(() => vi.clearAllMocks());

function Probe({error}: {error: Error}) {
    return <output>{useStaleChunkRecovery(error, 'test-boundary') ? 'recovering' : 'error'}</output>;
}

describe('useStaleChunkRecovery', () => {
    test.each([
        ['a regular error', 'boom', false, false, 'error'],
        ['a stale chunk that reloads', 'Loading chunk 1 failed', true, true, 'recovering'],
        ['a stale chunk whose reload is blocked', 'Loading chunk 1 failed', true, false, 'error'],
    ])('handles %s', async (_, message, staleChunk, reloaded, expected) => {
        mocks.reloadForStaleChunk.mockReturnValue(reloaded);
        const error = new Error(message);
        await render(<Probe error={error} />);

        expect(container.textContent).toBe(expected);
        expect(mocks.trackClientError).toHaveBeenCalledWith(error, {source: 'test-boundary', reloaded, staleChunk});
    });
});
