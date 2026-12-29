import {PHASE_PRODUCTION_BUILD} from 'next/constants';
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

const {readStrapi} = vi.hoisted(() => ({readStrapi: vi.fn()}));

vi.mock('@/src/lib/strapiTransport', () => ({readStrapi}));

import {routes} from '@/src/lib/routes';
import {getAbout, getFeedsInfo, getImprint, getPrivacy} from './singleTypes';

describe('outage fallbacks', () => {
    beforeEach(() => {
        readStrapi.mockReset();
        // The whole point of a fallback: Strapi is unreachable.
        readStrapi.mockRejectedValue(new Error('ECONNREFUSED'));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        // The fallback is a build-phase-only escape hatch; at runtime the error
        // must propagate so ISR keeps the last good page.
        vi.stubEnv('NEXT_PHASE', PHASE_PRODUCTION_BUILD);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    test('getFeedsInfo renders absolute feed URLs from the shared site URL, not `undefined/…`', async () => {
        const info = await getFeedsInfo();

        expect(info.content).toContain(`${routes.siteUrl}/rss.xml`);
        expect(info.content).toContain(`${routes.siteUrl}/audiofeed.xml`);
        expect(info.content).not.toContain('undefined/');
    });

    test('getAbout describes the publication instead of repeating the feeds copy', async () => {
        const about = await getAbout();

        // The About fallback used to be a copy of the feeds fallback, so during an
        // outage /ueber-uns explained how to subscribe to RSS.
        expect(about.content).not.toContain('RSS-Reader');
        expect(about.content).not.toContain('Artikel-Feed');
        expect(about.content).toContain('Magazin');
    });
});

describe('runtime failures', () => {
    beforeEach(() => {
        readStrapi.mockReset();
        readStrapi.mockRejectedValue(new Error('ECONNREFUSED'));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        vi.stubEnv('NEXT_PHASE', 'phase-production-server');
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    test('propagates instead of caching the fallback', async () => {
        await expect(getImprint()).rejects.toThrow('ECONNREFUSED');
        await expect(getPrivacy()).rejects.toThrow('ECONNREFUSED');
        await expect(getAbout()).rejects.toThrow('ECONNREFUSED');
        await expect(getFeedsInfo()).rejects.toThrow('ECONNREFUSED');
    });
});

describe('loaded single types', () => {
    beforeEach(() => {
        readStrapi.mockReset();
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    test.each([
        [getImprint, '/api/imprint', {title: 'Impressum', content: 'x'}],
        [getPrivacy, '/api/privacy', {title: 'Datenschutz', content: 'x'}],
        [getAbout, '/api/about?populate', {name: 'Über Uns', content: 'x'}],
        [getFeedsInfo, '/api/about-feed', {title: 'Feeds', content: 'x'}],
    ])('returns a valid document from %s', async (load, path, data) => {
        readStrapi.mockResolvedValue({data});
        await expect(load()).resolves.toEqual(data);
        expect(readStrapi.mock.calls[0][0]).toContain(path);
        expect(readStrapi.mock.calls[0][1].revalidate).toBe(3600);
    });

    test.each([
        [getImprint, null, 'Invalid Strapi data'],
        [getImprint, {title: '', content: 'x'}, 'Invalid Strapi legal doc: missing title'],
        [getPrivacy, {title: 'x'}, 'Invalid Strapi legal doc: missing content'],
        [getAbout, {content: 'x'}, 'Invalid Strapi about: missing name'],
        [getAbout, {name: 'x'}, 'Invalid Strapi about: missing content'],
        [getFeedsInfo, {}, 'Invalid Strapi feeds: missing title'],
    ])('rejects an invalid document (%#)', async (load, data, message) => {
        readStrapi.mockResolvedValue({data});
        await expect(load()).rejects.toThrow(message);
    });

    test('blanks non-string feeds content', async () => {
        readStrapi.mockResolvedValue({data: {title: 'Feeds', content: []}});
        await expect(getFeedsInfo()).resolves.toEqual({title: 'Feeds', content: ''});
    });
});
