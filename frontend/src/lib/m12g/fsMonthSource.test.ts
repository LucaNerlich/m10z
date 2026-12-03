import {describe, expect, test, vi} from 'vitest';

const mocks = vi.hoisted(() => ({
    readdir: vi.fn(),
    readFile: vi.fn(),
}));

vi.mock('node:fs', () => ({
    promises: {
        readdir: mocks.readdir,
        readFile: mocks.readFile,
    },
}));

import {fsMonthSource} from './fsMonthSource';

const MONTH = [
    '---',
    'forum: https://forum.example/t/x/1',
    'title: A Month',
    'finalized: true',
    '---',
    '* [Game](https://a.example) 1',
    '',
].join('\n');

describe('fsMonthSource', () => {
    test('throws for a misnamed month instead of dropping it', async () => {
        mocks.readdir.mockResolvedValue(['2026-1.md']);
        mocks.readFile.mockResolvedValue(MONTH);

        await expect(fsMonthSource()).rejects.toThrow(/invalid month-id/);
    });

    test('accepts an uppercase extension', async () => {
        mocks.readdir.mockResolvedValue(['2026-01.MD']);
        mocks.readFile.mockResolvedValue(MONTH);

        await expect(fsMonthSource()).resolves.toHaveLength(1);
    });

    test('ignores a non-month markdown file', async () => {
        mocks.readdir.mockResolvedValue(['README.md']);
        mocks.readFile.mockResolvedValue('not a month');

        await expect(fsMonthSource()).resolves.toEqual([]);
    });
});
