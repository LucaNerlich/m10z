import {describe, expect, test} from 'vitest';

import {assignHomeCardSizes, type HomeCardSize} from './homeCardSizes';

function countSizes(sizes: HomeCardSize[]): Record<HomeCardSize, number> {
    return sizes.reduce(
        (counts, size) => ({...counts, [size]: counts[size] + 1}),
        {'1x1': 0, '2x1': 0, '1x2': 0},
    );
}

describe('assignHomeCardSizes', () => {
    test('returns no sizes for an empty page', () => {
        expect(assignHomeCardSizes([])).toEqual([]);
    });

    test('keeps a single item compact', () => {
        expect(assignHomeCardSizes([{description: 'x'.repeat(500)}])).toEqual(['1x1']);
    });

    test('gives two items two different sizes', () => {
        const sizes = assignHomeCardSizes([{description: 'kurz'}, {description: 'x'.repeat(300)}]);

        expect(sizes).toEqual(['1x1', '1x2']);
        expect(new Set(sizes).size).toBe(2);
    });

    test('gives the longest descriptions the tall and wide cards on a full page', () => {
        const items = Array.from({length: 10}, (_, index) => ({
            description: 'x'.repeat((index + 1) * 10),
        }));

        const sizes = assignHomeCardSizes(items);

        expect(countSizes(sizes)).toEqual({'1x1': 5, '2x1': 3, '1x2': 2});
        // Longest two descriptions (indices 9 and 8) get 1x2.
        expect(sizes.slice(8)).toEqual(['1x2', '1x2']);
        // Next three longest (indices 7, 6 and 5) get 2x1.
        expect(sizes.slice(5, 8)).toEqual(['2x1', '2x1', '2x1']);
        expect(sizes.slice(0, 5)).toEqual(['1x1', '1x1', '1x1', '1x1', '1x1']);
    });

    test('still produces a mixed layout when descriptions are identical or missing', () => {
        const identical = assignHomeCardSizes(
            Array.from({length: 10}, () => ({description: 'gleich lang'})),
        );
        const missing = assignHomeCardSizes(
            Array.from({length: 10}, () => ({description: null})),
        );

        expect(new Set(identical)).toEqual(new Set<HomeCardSize>(['1x1', '2x1', '1x2']));
        expect(missing).toEqual(identical);
        expect(countSizes(identical)).toEqual({'1x1': 5, '2x1': 3, '1x2': 2});
    });

    test('swaps near-equal descriptions to fill the desktop masonry grid', () => {
        // The ideal ranking leaves holes at the end; swapping two medium
        // descriptions (length 79 and 72) closes the grid without changing
        // which length group gets wide or square cards.
        const items = [
            {description: 'x'.repeat(50)},
            {description: 'x'.repeat(120)},
            {description: 'x'.repeat(280)},
            {description: 'x'.repeat(20)},
            {description: 'x'.repeat(72)},
            {description: 'x'.repeat(281)},
            {description: 'x'.repeat(5)},
            {description: 'x'.repeat(79)},
            {description: 'x'.repeat(170)},
            {description: 'x'.repeat(22)},
        ];

        const sizes = assignHomeCardSizes(items);

        expect(countSizes(sizes)).toEqual({'1x1': 5, '2x1': 3, '1x2': 2});
        expect(sizes[4]).toBe('2x1');
        expect(sizes[7]).toBe('1x1');
        expect(sizes[0]).toBe('1x1');
        expect(sizes[2]).toBe('1x2');
        expect(sizes[5]).toBe('1x2');
    });

    test('produces all three sizes for an exactly three-item page', () => {
        const sizes = assignHomeCardSizes([
            {description: 'lang'.repeat(50)},
            {description: 'mittel'.repeat(10)},
            {description: 'kurz'},
        ]);

        expect(countSizes(sizes)).toEqual({'1x1': 1, '2x1': 1, '1x2': 1});
    });

    test('ignores surrounding whitespace when ranking and keeps input order', () => {
        const items = [
            {description: `   ${'lang'.repeat(20)}   `},
            {description: 'kurz'},
        ];
        const snapshot = JSON.stringify(items);

        expect(assignHomeCardSizes(items)).toEqual(['1x2', '1x1']);
        expect(JSON.stringify(items)).toBe(snapshot);
    });
});
