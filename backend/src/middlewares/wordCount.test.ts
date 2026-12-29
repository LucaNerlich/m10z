import {describe, expect, test, vi} from 'vitest';

import {countWords} from '../shared/contracts/markdown/countWords';
import {extractWordCount, wordCountMiddleware} from './wordCount';

describe('countWords', () => {
    test.each<[unknown, number]>([
        ['', 0],
        ['   \n  ', 0],
        [null, 0],
        [undefined, 0],
        [123, 0],
        ['one two three', 3],
        ['# Title here', 2],
        ['a\n```\ncode block ignored\n```\nb', 2],
        ['a\n~~~\ncode block ignored\n~~~\nb', 2],
        ['~~~\ncode\n```\nmore\n~~~', 0],
        ['before\n````\n```\nstill code\n````\nafter', 2],
        ['before\n```\nunclosed code words', 1],
        ['text with inline ``` markers stays prose', 7],
        ['alpha `beta` gamma', 2],
        ['keep ![alt text](u) here', 4],
        ['see [the docs](https://x)', 3],
        ['**bold** _italic_', 2],
        ['<p>html removed</p> word', 3],
        ['word_one und another_word', 3],
        ['die datei_x_y ist da', 4],
        ['3 < 4 und 5 > 4', 7],
        ['Schöne Größe', 2],
    ])('counts %j as %i', (input, expected) => {
        expect(countWords(input as string)).toBe(expected);
    });
});

function makeStrapi() {
    return {
        log: {info: vi.fn(), warn: vi.fn(), error: vi.fn()},
    } as never;
}

describe('extractWordCount', () => {
    test.each<[Record<string, unknown>, 'article' | 'podcast', number]>([
        [{content: 'one two three'}, 'article', 3],
        [{shownotes: 'alpha beta'}, 'podcast', 2],
        // Cron backfills send only {wordCount}; the middleware must not reset it to 0.
        [{wordCount: 999}, 'article', 999],
        [{content: null}, 'article', 0],
        [{content: 42}, 'article', 0],
    ])('sets wordCount for %j (%s) to %i', async (data, type, expected) => {
        await extractWordCount(makeStrapi(), data as never, type);
        expect(data.wordCount).toBe(expected);
    });
});

/**
 * Strapi's "Duplicate" admin action runs a `clone` document-service action, which merges
 * `context.params.data` into every cloned entry — so the recompute must load the *source*
 * entry (by `context.params.documentId`) and inject the computed value into that same
 * `data` object before `next()` runs the actual clone.
 */
function makeCloneStrapi(sourceEntry: Record<string, unknown>) {
    const findOne = vi.fn(async () => sourceEntry);
    const strapi = {
        documents: vi.fn(() => ({findOne})),
        log: {info: vi.fn(), warn: vi.fn(), error: vi.fn()},
    };
    return {strapi, findOne};
}

describe('wordCountMiddleware clone handling', () => {
    test('injects wordCount computed from the source podcast shownotes into data', async () => {
        const {strapi, findOne} = makeCloneStrapi({shownotes: 'one two three'});
        const next = vi.fn(async () => ({entries: [{documentId: 'clone-1'}]}));
        const context = {
            uid: 'api::podcast.podcast',
            action: 'clone',
            contentType: {uid: 'api::podcast.podcast', modelName: 'podcast'},
            params: {strapi: strapi as never, documentId: 'source-1'},
        };

        await wordCountMiddleware(context, next);

        expect(findOne).toHaveBeenCalledWith({documentId: 'source-1'});
        expect(next).toHaveBeenCalledTimes(1);
        expect(context.params.data).toEqual({wordCount: 3});
    });

    test('injects wordCount computed from the source article content into data', async () => {
        const {strapi} = makeCloneStrapi({content: 'alpha beta'});
        const next = vi.fn(async () => ({entries: [{documentId: 'clone-2'}]}));
        const context = {
            uid: 'api::article.article',
            action: 'clone',
            contentType: {uid: 'api::article.article', modelName: 'article'},
            params: {strapi: strapi as never, documentId: 'source-2'},
        };

        await wordCountMiddleware(context, next);

        expect(context.params.data).toEqual({wordCount: 2});
    });

    test('prefers a content override already submitted with the clone over the source content', async () => {
        // The content-manager sends unsaved form edits as the clone's `data` override — that
        // must win, not the source's still-old content/shownotes.
        const {strapi, findOne} = makeCloneStrapi({shownotes: 'one two three'});
        const next = vi.fn(async () => ({entries: [{documentId: 'clone-override'}]}));
        const context = {
            uid: 'api::podcast.podcast',
            action: 'clone',
            contentType: {uid: 'api::podcast.podcast', modelName: 'podcast'},
            params: {strapi: strapi as never, documentId: 'source-override', data: {shownotes: 'alpha'}},
        };

        await wordCountMiddleware(context, next);

        expect(findOne).not.toHaveBeenCalled();
        expect(context.params.data).toEqual({shownotes: 'alpha', wordCount: 1});
    });

    test('preserves any other override fields already present on data', async () => {
        const {strapi} = makeCloneStrapi({content: 'alpha beta'});
        const next = vi.fn(async () => ({entries: [{documentId: 'clone-3'}]}));
        const context = {
            uid: 'api::article.article',
            action: 'clone',
            contentType: {uid: 'api::article.article', modelName: 'article'},
            params: {strapi: strapi as never, documentId: 'source-3', data: {title: 'Copy'}},
        };

        await wordCountMiddleware(context, next);

        expect(context.params.data).toEqual({title: 'Copy', wordCount: 2});
    });

    test('leaves non-article/podcast content types untouched on clone', async () => {
        const {strapi, findOne} = makeCloneStrapi({});
        const next = vi.fn(async () => ({entries: [{documentId: 'clone-4'}]}));

        await wordCountMiddleware(
            {
                uid: 'api::author.author',
                action: 'clone',
                contentType: {uid: 'api::author.author', modelName: 'author'},
                params: {strapi: strapi as never},
            },
            next,
        );

        expect(findOne).not.toHaveBeenCalled();
    });
});
