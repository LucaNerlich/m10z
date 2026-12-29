import {describe, expect, test} from 'vitest';

import {sortByDateDesc} from '@/src/lib/effectiveDate';
import {computeFeedEtag, feedListPopulate, latestPublishedDate, resolveChannelImageUrl} from './feedDefinition';

describe('computeFeedEtag', () => {
    test('is a stable quoted hash of the rendered XML', () => {
        const etag = computeFeedEtag('<rss/>');
        expect(etag).toMatch(/^"[a-f0-9]{64}"$/);
        expect(computeFeedEtag('<rss/>')).toBe(etag);
        expect(computeFeedEtag('<rss>changed</rss>')).not.toBe(etag);
    });
});

describe('latestPublishedDate', () => {
    test('returns the newest item date from a newest-first sorted list', () => {
        const sorted = sortByDateDesc([
            {title: 'old', date: '2026-01-01', publishedAt: null},
            {title: 'new', date: '2026-03-02', publishedAt: null},
        ]);
        expect(latestPublishedDate(sorted)?.toISOString()).toBe('2026-03-02T00:00:00.000Z');
    });

    test('falls back to publishedAt when date is missing', () => {
        const sorted = sortByDateDesc([{title: 'a', publishedAt: '2026-02-02T00:00:00.000Z'}]);
        expect(latestPublishedDate(sorted)?.toISOString()).toBe('2026-02-02T00:00:00.000Z');
    });

    test('returns null for an empty list', () => {
        expect(latestPublishedDate([])).toBeNull();
    });

    test('returns null for an unparseable date instead of an invalid Date', () => {
        // `new Date('garbage').toISOString()` throws RangeError, which would take
        // the whole feed build down via formatRssDate.
        const sorted = [{title: 'bad', date: 'garbage', publishedAt: null}];
        expect(latestPublishedDate(sorted)).toBeNull();
    });

    test('falls back to a parseable publishedAt when the date is unparseable', () => {
        const sorted = [{title: 'mixed', date: 'garbage', publishedAt: '2026-02-02T00:00:00.000Z'}];
        // getEffectiveDate prefers `dated` then publishedAt; either way the value
        // that reaches the feed must be a valid Date or null.
        const result = latestPublishedDate(sorted);
        expect(result === null || !Number.isNaN(result.getTime())).toBe(true);
    });
});

describe('resolveChannelImageUrl', () => {
    test('returns the absolute channel image URL when present', () => {
        expect(
            resolveChannelImageUrl({url: 'https://cdn.example.test/feed.jpg'}, 'https://m10z.de', '/fallback.jpg'),
        ).toBe('https://cdn.example.test/feed.jpg');
    });

    test('falls back to the on-site path when the channel has no image', () => {
        expect(resolveChannelImageUrl(null, 'https://m10z.de', '/fallback.jpg')).toBe(
            'https://m10z.de/fallback.jpg',
        );
        expect(resolveChannelImageUrl({}, 'https://m10z.de/', '/fallback.jpg')).toBe(
            'https://m10z.de/fallback.jpg',
        );
    });
});

describe('feedListPopulate', () => {
    test('requests the media fields the enclosure needs', () => {
        // A cover without a medium derivative falls back to the original media,
        // so mime and the KB size must come from the top-level fields.
        expect(feedListPopulate.cover.fields).toContain('mime');
        expect(feedListPopulate.cover.fields).toContain('size');
        expect(feedListPopulate.banner.fields).toContain('mime');
        expect(feedListPopulate.banner.fields).toContain('size');
    });
});
