import {describe, expect, test} from 'vitest';

import {assignHomeCardSizes, type HomeCardSize} from './homeCardSizes';

function countSizes(sizes: HomeCardSize[]): Record<HomeCardSize, number> {
    return sizes.reduce(
        (counts, size) => ({...counts, [size]: counts[size] + 1}),
        {'1x1': 0, '2x1': 0, '1x2': 0, '2x2': 0},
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

    test('gives the longest descriptions the big, tall and wide cards on a full masonry page', () => {
        const items = Array.from({length: 16}, (_, index) => ({
            description: 'x'.repeat((index + 1) * 10),
        }));

        const sizes = assignHomeCardSizes(items);

        expect(countSizes(sizes)).toEqual({'1x1': 11, '2x1': 2, '1x2': 1, '2x2': 2});
        // Longest two descriptions (indices 15 and 14) get 2x2.
        expect(sizes.slice(14)).toEqual(['2x2', '2x2']);
        // Next longest (index 13) gets 1x2.
        expect(sizes[13]).toBe('1x2');
        // Next two (indices 12 and 11) get 2x1.
        expect(sizes.slice(11, 13)).toEqual(['2x1', '2x1']);
        expect(sizes.slice(0, 11)).toEqual(Array.from({length: 11}, () => '1x1'));
    });

    test('still produces a mixed layout when descriptions are identical or missing', () => {
        const identical = assignHomeCardSizes(
            Array.from({length: 16}, () => ({description: 'gleich lang'})),
        );
        const missing = assignHomeCardSizes(
            Array.from({length: 16}, () => ({description: null})),
        );

        expect(new Set(identical)).toEqual(new Set<HomeCardSize>(['1x1', '2x1', '1x2', '2x2']));
        expect(missing).toEqual(identical);
        expect(countSizes(identical)).toEqual({'1x1': 11, '2x1': 2, '1x2': 1, '2x2': 2});
    });

    test('produces all three smaller sizes for an exactly three-item page', () => {
        const sizes = assignHomeCardSizes([
            {description: 'lang'.repeat(50)},
            {description: 'mittel'.repeat(10)},
            {description: 'kurz'},
        ]);

        expect(countSizes(sizes)).toEqual({'1x1': 1, '2x1': 1, '1x2': 1, '2x2': 0});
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
