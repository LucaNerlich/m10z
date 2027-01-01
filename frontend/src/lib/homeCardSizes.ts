export type HomeCardSize = '1x1' | '2x1' | '1x2' | '2x2';

type HomeCardSizeInput = {
    description?: string | null;
};

type SizeCounts = Record<HomeCardSize, number>;

function countsFor(count: number): SizeCounts {
    if (count <= 0) return {'1x1': 0, '2x1': 0, '1x2': 0, '2x2': 0};
    if (count === 1) return {'1x1': 1, '2x1': 0, '1x2': 0, '2x2': 0};
    if (count === 2) return {'1x1': 1, '2x1': 0, '1x2': 1, '2x2': 0};
    if (count === 3) return {'1x1': 1, '2x1': 1, '1x2': 1, '2x2': 0};

    const big = Math.max(1, Math.floor(count / 8));
    const wide = Math.max(1, Math.floor((count * 3) / 20));
    const tall = Math.max(1, Math.floor(count / 10));
    return {
        '1x1': count - big - wide - tall,
        '2x1': wide,
        '1x2': tall,
        '2x2': big,
    };
}

/**
 * Assign masonry card footprints from description length: longest descriptions
 * get the 2x2 feature card, next the tall 1x2, next the wide 2x1 and the rest
 * the compact 1x1. Fixed quotas keep the layout mixed when descriptions match.
 */
export function assignHomeCardSizes(items: ReadonlyArray<HomeCardSizeInput>): HomeCardSize[] {
    const counts = countsFor(items.length);
    const sizes: HomeCardSize[] = Array.from({length: items.length}, () => '1x1');
    const ranked = items
        .map((item, index) => ({
            index,
            length: item.description?.trim().length ?? 0,
        }))
        .sort((a, b) => b.length - a.length || a.index - b.index);

    let cursor = 0;
    const assign = (size: HomeCardSize, count: number) => {
        for (let i = 0; i < count; i += 1) {
            const entry = ranked[cursor];
            if (!entry) return;
            sizes[entry.index] = size;
            cursor += 1;
        }
    };

    assign('2x2', counts['2x2']);
    assign('1x2', counts['1x2']);
    assign('2x1', counts['2x1']);
    return sizes;
}
