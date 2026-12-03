// @vitest-environment jsdom
import {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {SWRConfig} from 'swr';
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {deriveSearchStatus} from '@/src/lib/search/searchStatus';
import {type SearchResult} from '@/src/lib/search/types';

const SEARCH_RESULT: SearchResult = {
    id: 'article:ab-artikel',
    slug: 'ab-artikel',
    title: 'AB',
    type: 'article',
    href: '/artikel/ab-artikel',
    tags: [],
};

vi.mock('@/src/lib/swr/config', () => ({
    fetcher: vi.fn(async () => ({results: [SEARCH_RESULT], total: 1, query: 'ab'})),
}));

import {useSearchQuery} from './useSearchQuery';

(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT: boolean}).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let latest: ReturnType<typeof useSearchQuery> | null;

function Probe({query}: {query: string}) {
    latest = useSearchQuery(query);
    return null;
}

function render(query: string) {
    root.render(
        <SWRConfig value={{provider: () => new Map(), dedupingInterval: 0}}>
            <Probe query={query} />
        </SWRConfig>,
    );
}

beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    latest = null;
});

afterEach(async () => {
    await act(async () => {
        root.unmount();
    });
    container.remove();
});

describe('deriveSearchStatus', () => {
    const base = {
        query: '',
        effectiveQuery: '',
        isLoading: false,
        error: undefined,
        resultCount: 0,
    };

    test('empty input is idle', () => {
        expect(deriveSearchStatus(base)).toBe('idle');
    });

    test('one character is too short to fetch', () => {
        expect(deriveSearchStatus({...base, query: 'a'})).toBe('too-short');
    });

    test('the debounce window is pending, not empty', () => {
        expect(deriveSearchStatus({...base, query: 'ab'})).toBe('pending');
    });

    test('a stale error from the previous query does not win during debounce', () => {
        expect(
            deriveSearchStatus({...base, query: 'ab', error: new Error('old request failed')}),
        ).toBe('pending');
    });

    test('an in-flight request is pending', () => {
        expect(
            deriveSearchStatus({...base, query: 'ab', effectiveQuery: 'ab', isLoading: true}),
        ).toBe('pending');
    });

    test('a settled fetch with an error is error', () => {
        expect(
            deriveSearchStatus({
                ...base,
                query: 'ab',
                effectiveQuery: 'ab',
                error: new Error('request failed'),
            }),
        ).toBe('error');
    });

    test('a settled fetch with no matches is empty', () => {
        expect(deriveSearchStatus({...base, query: 'ab', effectiveQuery: 'ab'})).toBe('empty');
    });

    test('a settled fetch with matches is ready', () => {
        expect(
            deriveSearchStatus({...base, query: 'ab', effectiveQuery: 'ab', resultCount: 2}),
        ).toBe('ready');
    });

    test('the capped query matches the effective query', () => {
        const query = 'a'.repeat(250);
        expect(
            deriveSearchStatus({
                ...base,
                query,
                effectiveQuery: 'a'.repeat(200),
                resultCount: 1,
            }),
        ).toBe('ready');
    });
});

describe('useSearchQuery pending debounce', () => {
    test('clears the previous results while the new query is debouncing', async () => {
        vi.useFakeTimers();
        try {
            await act(async () => {
                render('ab');
            });
            await act(async () => {
                vi.advanceTimersByTime(200);
            });
            await act(async () => {
                await Promise.resolve();
            });
            expect(latest?.results).toHaveLength(1);

            await act(async () => {
                render('cd');
            });

            expect(latest?.results).toEqual([]);
            expect(latest?.effectiveQuery).toBe('ab');
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('useSearchQuery minimum length', () => {
    test('a shortened below-minimum query drops the previous results immediately', async () => {
        vi.useFakeTimers();
        try {
            await act(async () => {
                render('ab');
            });
            await act(async () => {
                vi.advanceTimersByTime(200);
            });
            await act(async () => {
                await Promise.resolve();
            });
            expect(latest?.results).toHaveLength(1);

            await act(async () => {
                render('a');
            });

            expect(latest?.results).toEqual([]);
            expect(latest?.isLoading).toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });
});
