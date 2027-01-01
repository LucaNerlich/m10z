export type HomeCardSize = '1x1' | '2x1' | '1x2';

type HomeCardSizeInput = {
    description?: string | null;
};

type SizeCounts = Record<HomeCardSize, number>;

function countsFor(count: number): SizeCounts {
    if (count <= 0) return {'1x1': 0, '2x1': 0, '1x2': 0};
    if (count === 1) return {'1x1': 1, '2x1': 0, '1x2': 0};
    if (count === 2) return {'1x1': 1, '2x1': 0, '1x2': 1};

    const tall = Math.max(1, Math.floor(count / 5));
    const wide = Math.max(1, Math.floor((count * 3) / 10));
    return {'1x1': count - tall - wide, '2x1': wide, '1x2': tall};
}

/**
 * Assign masonry card variants from description length: longest descriptions
 * get the rich 1x2 card, middle lengths the regular 2x1 card and the rest the
 * compact 1x1 card. Fixed quotas keep the layout mixed when descriptions match.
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

    assign('1x2', counts['1x2']);
    assign('2x1', counts['2x1']);
    return sizes;
}
