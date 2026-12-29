// @vitest-environment jsdom
import {act} from 'react';
import {SWRConfig} from 'swr';
import {describe, expect, test, vi} from 'vitest';

import {deriveSearchStatus} from '@/src/lib/search/searchStatus';
import {type SearchResult} from '@/src/lib/search/types';
import {render as renderNode, setupRender} from '@/src/test/render';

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

let latest: ReturnType<typeof useSearchQuery> | null;

function Probe({query}: {query: string}) {
    latest = useSearchQuery(query);
    return null;
}

function render(query: string) {
    return renderNode(
        <SWRConfig value={{provider: () => new Map(), dedupingInterval: 0}}>
            <Probe query={query} />
        </SWRConfig>,
    );
}

setupRender({before: () => {
    latest = null;
}});

describe('deriveSearchStatus', () => {
    const base = {
        query: '',
        effectiveQuery: '',
        isLoading: false,
        error: undefined,
        resultCount: 0,
    };

    const settled = {query: 'ab', effectiveQuery: 'ab'};

    test.each<[string, Partial<Parameters<typeof deriveSearchStatus>[0]>, string]>([
        ['empty input is idle', {}, 'idle'],
        ['one character is too short to fetch', {query: 'a'}, 'too-short'],
        ['the debounce window is pending, not empty', {query: 'ab'}, 'pending'],
        [
            'a stale error from the previous query does not win during debounce',
            {query: 'ab', error: new Error('old request failed')},
            'pending',
        ],
        ['an in-flight request is pending', {...settled, isLoading: true}, 'pending'],
        ['a settled fetch with an error is error', {...settled, error: new Error('request failed')}, 'error'],
        ['a settled fetch with no matches is empty', settled, 'empty'],
        ['a settled fetch with matches is ready', {...settled, resultCount: 2}, 'ready'],
        [
            'the capped query matches the effective query',
            {query: 'a'.repeat(250), effectiveQuery: 'a'.repeat(200), resultCount: 1},
            'ready',
        ],
    ])('%s', (_, input, expected) => {
        expect(deriveSearchStatus({...base, ...input})).toBe(expected);
    });
});

describe('useSearchQuery query changes', () => {
    test.each([
        ['clears the previous results while the new query is debouncing', 'cd', {effectiveQuery: 'ab'}],
        ['a shortened below-minimum query drops the previous results immediately', 'a', {isLoading: false}],
    ])('%s', async (_, next, expected) => {
        vi.useFakeTimers();
        try {
            await render('ab');
            await act(async () => {
                vi.advanceTimersByTime(200);
            });
            await act(async () => {
                await Promise.resolve();
            });
            expect(latest?.results).toHaveLength(1);

            await render(next);

            expect(latest?.results).toEqual([]);
            expect(latest).toMatchObject(expected);
        } finally {
            vi.useRealTimers();
        }
    });
});
