import {describe, expect, test, vi} from 'vitest';

import {analyzeWithSplit, type BatchContext, ModelOutputError, type PreparedImage} from './caption-images';

function images(count: number): PreparedImage[] {
    return Array.from({length: count}, (_, index) => ({
        asset: {id: index + 1, url: `/uploads/${index + 1}.jpg`, mime: 'image/jpeg'},
        dataUrl: `data:image/jpeg;base64,${index + 1}`,
    }));
}

const ctx: BatchContext = {
    mcp: {} as never,
    model: 'model',
    apiKey: 'key',
    session: 'session',
    usage: {promptTokens: 0, completionTokens: 0, requests: 0},
};

describe('analyzeWithSplit', () => {
    test('does not split a batch on a gateway/transport error', async () => {
        const analyze = vi.fn().mockRejectedValue(new Error('opencode go request failed with HTTP 401'));
        const batch = images(4);

        const result = await analyzeWithSplit(batch, ctx, analyze);

        expect(analyze).toHaveBeenCalledTimes(1);
        expect(analyze.mock.calls[0][0]).toHaveLength(4);
        expect(result.proposals.size).toBe(0);
        expect(result.failures).toHaveLength(4);
        expect(result.failures.every((failure) => failure.error.includes('401'))).toBe(true);
    });

    test('splits a batch recursively on unparseable model output', async () => {
        const analyze = vi.fn().mockRejectedValue(new ModelOutputError('bad model output'));
        const batch = images(4);

        const result = await analyzeWithSplit(batch, ctx, analyze);

        expect(analyze.mock.calls.map(([items]) => items.length)).toEqual([4, 2, 1, 1, 2, 1, 1]);
        expect(result.proposals.size).toBe(0);
        expect(result.failures).toHaveLength(4);
        expect(result.failures.every((failure) => failure.error === 'bad model output')).toBe(true);
    });

    test('records one failure for a single-image parse error', async () => {
        const analyze = vi.fn().mockRejectedValue(new ModelOutputError('bad model output'));

        const result = await analyzeWithSplit(images(1), ctx, analyze);

        expect(analyze).toHaveBeenCalledTimes(1);
        expect(result.failures).toHaveLength(1);
    });
});
