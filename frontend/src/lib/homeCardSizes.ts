export type HomeCardSize = '1x1' | '2x1' | '1x2';

type HomeCardSizeInput = {
    description?: string | null;
};

type SizeCounts = Record<HomeCardSize, number>;

// Keep in sync with the 5-column desktop masonry grid in app/page.module.css.
const MASONRY_COLUMNS = 5;

function countsFor(count: number): SizeCounts {
    if (count <= 0) return {'1x1': 0, '2x1': 0, '1x2': 0};
    if (count === 1) return {'1x1': 1, '2x1': 0, '1x2': 0};
    if (count === 2) return {'1x1': 1, '2x1': 0, '1x2': 1};

    const tall = Math.max(1, Math.floor(count / 5));
    const wide = Math.max(1, Math.floor((count * 3) / 10));
    return {'1x1': count - tall - wide, '2x1': wide, '1x2': tall};
}

/** Mirrors CSS grid-auto-flow: dense in the 5-column desktop masonry grid. */
function emptyCellCount(sizes: readonly HomeCardSize[]): number {
    const occupied = new Set<number>();
    const maxRows = Math.max(1, sizes.length * 2 + 1);
    let rows = 0;

    for (const size of sizes) {
        let placed = false;
        for (let row = 0; row < maxRows && !placed; row += 1) {
            for (let col = 0; col < MASONRY_COLUMNS && !placed; col += 1) {
                const cells = [row * MASONRY_COLUMNS + col];
                if (size === '2x1') {
                    if (col + 1 >= MASONRY_COLUMNS) continue;
                    cells.push(row * MASONRY_COLUMNS + col + 1);
                }
                if (size === '1x2') {
                    cells.push((row + 1) * MASONRY_COLUMNS + col);
                }
                if (cells.some((cell) => occupied.has(cell))) continue;
                for (const cell of cells) occupied.add(cell);
                rows = Math.max(rows, ...cells.map((cell) => Math.floor(cell / MASONRY_COLUMNS) + 1));
                placed = true;
            }
        }
        if (!placed) return Number.POSITIVE_INFINITY;
    }

    return rows * MASONRY_COLUMNS - occupied.size;
}

/**
 * Assign homepage card footprints from description length: longest descriptions
 * get the tall 1x2 card, middle lengths the wide 2x1 card and the rest 1x1.
 * Fixed per-page quotas keep the mosaic mixed even when descriptions are alike.
 * Near-equal descriptions may swap sizes to reduce empty cells in the grid.
 */
export function assignHomeCardSizes(items: ReadonlyArray<HomeCardSizeInput>): HomeCardSize[] {
    const lengths = items.map((item) => item.description?.trim().length ?? 0);
    const counts = countsFor(items.length);
    let sizes: HomeCardSize[] = Array.from({length: items.length}, () => '1x1');
    const ranked = lengths
        .map((length, index) => ({index, length}))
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

    let emptyCells = emptyCellCount(sizes);
    if (counts['1x2'] > 0 && counts['2x1'] > 0 && counts['1x1'] > 0) {
        let improved = true;
        while (improved && emptyCells > 0) {
            improved = false;
            outer: for (let i = 0; i < sizes.length; i += 1) {
                for (let j = i + 1; j < sizes.length; j += 1) {
                    const sizeI = sizes[i];
                    const sizeJ = sizes[j];
                    if (!sizeI || !sizeJ || sizeI === sizeJ) continue;

                    const maxLength = Math.max(lengths[i] ?? 0, lengths[j] ?? 0);
                    const tolerance = Math.max(10, Math.floor(maxLength * 0.25));
                    if (Math.abs((lengths[i] ?? 0) - (lengths[j] ?? 0)) > tolerance) continue;

                    const candidate = [...sizes];
                    candidate[i] = sizeJ;
                    candidate[j] = sizeI;
                    const candidateEmpty = emptyCellCount(candidate);
                    if (candidateEmpty < emptyCells) {
                        sizes = candidate;
                        emptyCells = candidateEmpty;
                        improved = true;
                        break outer;
                    }
                }
            }
        }
    }

    return sizes;
}
