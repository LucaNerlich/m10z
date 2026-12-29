// @vitest-environment jsdom
import {act} from 'react';
import {describe, expect, test, vi} from 'vitest';

const {useSWR} = vi.hoisted(() => ({
    // Typed with parameters so `mock.calls` carries the key tuple.
    useSWR: vi.fn((_key?: unknown, _fetcher?: unknown, _options?: unknown) => ({
        data: undefined as unknown,
        error: undefined as unknown,
        isLoading: false,
        isValidating: false,
    })),
}));

vi.mock('swr', () => ({default: useSWR}));
vi.mock('@/src/lib/swr/config', () => ({fetcher: vi.fn()}));

import {container, render, setupRender} from '@/src/test/render';
import {useSearchQuery} from './useSearchQuery';

const DEBOUNCE_MS = 150;

function Consumer({query}: {query: string}) {
    const {results, total} = useSearchQuery(query, DEBOUNCE_MS);
    return <output data-total={total}>{results.length}</output>;
}

/** The SWR key from the most recent render — `null` means "do not fetch". */
function lastKey(): unknown {
    return useSWR.mock.calls.at(-1)?.[0];
}

setupRender({
    before: () => {
        vi.useFakeTimers();
        useSWR.mockClear();
    },
    after: () => vi.useRealTimers(),
});

async function renderQuery(query: string): Promise<void> {
    await render(<Consumer query={query} />);
}

async function settleDebounce(ms = DEBOUNCE_MS): Promise<void> {
    await act(async () => {
        vi.advanceTimersByTime(ms);
    });
}

describe('useSearchQuery SWR key', () => {
    test.each([
        ['does not fetch below the two-character minimum', 'a', null],
        ['fetches the encoded query once the debounced value reaches the minimum', 'mI x', '/api/search-index?q=mI%20x'],
        ['caps the key at the server query limit', 'a'.repeat(250), `/api/search-index?q=${'a'.repeat(200)}`],
        ['trims the query before using it as the key', '  hallo  ', '/api/search-index?q=hallo'],
    ])('%s', async (_, query, key) => {
        await renderQuery(query);
        await settleDebounce();

        expect(lastKey()).toBe(key);
    });

    test('debounces: only the final query of a burst is fetched', async () => {
        await renderQuery('m');
        await act(async () => {
            vi.advanceTimersByTime(100);
        });

        // Second keystroke before the first debounce elapses.
        await renderQuery('mi');
        await settleDebounce();

        const keys = useSWR.mock.calls.map((call) => call[0]);
        expect(keys).toContain('/api/search-index?q=mi');
        expect(keys).not.toContain('/api/search-index?q=m');
        expect(lastKey()).toBe('/api/search-index?q=mi');
    });

    test('returns empty results without fetching for an empty query', async () => {
        await renderQuery('');
        await settleDebounce();

        expect(lastKey()).toBeNull();
        expect(container.textContent).toBe('0');
        expect(container.querySelector('output')?.dataset.total).toBe('0');
    });
});
