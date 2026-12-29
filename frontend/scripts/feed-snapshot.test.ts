/**
 * Feed XML golden snapshot.
 *
 * Calls the pure feed generators with deterministic synthetic fixtures and
 * compares the bytes against the committed goldens. The XML output is the
 * public contract consumed by RSS clients; refactors must preserve
 * byte-for-byte output. Refresh with `pnpm run snapshot:feeds:write`.
 */

import {existsSync} from 'node:fs';
import path from 'node:path';

import {afterAll, beforeAll, describe, expect, test, vi} from 'vitest';

import {generateArticleFeedXml, type StrapiArticle, type StrapiArticleFeedSingle} from '@/src/lib/rss/articlefeed';
import {generateAudioFeedXml, type AudioFeedConfig, type StrapiAudioFeedSingle, type StrapiPodcast} from '@/src/lib/rss/audiofeed';
import {sha256Hex} from '@/src/lib/rss/xml';

const SITE_URL = 'https://m10z.de';

const articleChannel: StrapiArticleFeedSingle = {
    channel: {
        title: 'M10Z Artikel',
        description: 'Mindestens 10 Zeichen — Artikel-Feed.',
        mail: 'm10z@example.test',
        image: {
            url: '/uploads/feed-cover.jpg',
            width: 1400,
            height: 1400,
            mime: 'image/jpeg',
            sizeInBytes: 200_000,
        },
    },
};

const articles: StrapiArticle[] = [
    {
        id: 1,
        slug: 'erstes-spiel-test',
        title: 'Erstes Spiel im Test',
        description: 'Eine ausführliche Besprechung.',
        publishedAt: '2026-04-12T10:30:00.000Z',
        date: null,
        wordCount: 1200,
        content: '## Einleitung\n\nDas ist ein **Test**-Artikel mit etwas *Markdown*.\n\n[Interner Link](/artikel/zweiter-beitrag)\n\n- Punkt 1\n- Punkt 2',
        cover: {
            url: '/uploads/cover-1.jpg',
            width: 1920,
            height: 1080,
            mime: 'image/jpeg',
            // Strapi stores `size` as decimal KB rounded to 2 decimals.
            size: 341.8,
            formats: {
                thumbnail: {url: '/uploads/cover-1-thumb.jpg', width: 245, height: 138, mime: 'image/jpeg', sizeInBytes: 20_000},
                small: {url: '/uploads/cover-1-small.jpg', width: 500, height: 281, mime: 'image/jpeg', sizeInBytes: 60_000},
                // KB-valued `size` (117.19 × 1000 = 117190) so the golden exercises the
                // format-merge + KB→bytes path production actually takes, not the
                // synthetic sizeInBytes branch no Strapi upload carries.
                medium: {url: '/uploads/cover-1-medium.jpg', width: 750, height: 422, mime: 'image/jpeg', size: 117.19},
                large: {url: '/uploads/cover-1-large.jpg', width: 1000, height: 562, mime: 'image/jpeg', sizeInBytes: 200_000},
            },
        },
        banner: null,
        authors: [
            {id: 10, slug: 'autor-eins', title: 'Autor Eins'},
            {id: 11, slug: 'autor-zwei', title: 'Autor Zwei'},
        ],
        categories: [
            {slug: 'spiele', title: 'Spiele', description: 'Über Spiele.'},
        ],
    },
    {
        id: 2,
        slug: 'kein-cover-faellt-zurueck',
        title: 'Artikel ohne Cover',
        description: null,
        publishedAt: '2026-03-01T08:00:00.000Z',
        date: null,
        wordCount: 600,
        content: 'Kein eigenes Cover, kein Description — fällt auf Kategorie zurück.',
        cover: null,
        banner: null,
        authors: [],
        categories: [
            {
                slug: 'allgemein',
                title: 'Allgemein',
                description: 'Allgemeine Beiträge.',
                cover: {url: '/uploads/category-cover.jpg', width: 800, height: 600, mime: 'image/jpeg', sizeInBytes: 100_000},
            },
        ],
    },
    {
        id: 3,
        slug: 'absolute-cover-url',
        title: 'Artikel mit absoluter Cover-URL',
        description: 'Cover ist eine externe URL.',
        publishedAt: '2026-02-10T12:00:00.000Z',
        date: '2026-02-15T00:00:00.000Z',
        wordCount: 300,
        content: 'Inhalt.',
        cover: {url: 'https://cdn.example.test/external-cover.jpg', width: 1200, height: 630, mime: 'image/jpeg', sizeInBytes: 150_000},
        banner: null,
        authors: [],
        categories: [],
    },
];

const audioCfg: AudioFeedConfig = {
    siteUrl: SITE_URL,
    ttlSeconds: 60,
    language: 'de',
    copyright: 'All rights reserved',
    webMaster: 'm10z@example.test',
    authorEmail: 'm10z@example.test',
    itunesAuthor: 'M10Z',
    itunesExplicit: 'false',
    itunesType: 'episodic',
    podcastGuid: 'E9QfcR8TYeotS5ceJLmn',
};

const audioChannel: StrapiAudioFeedSingle = {
    channel: {
        title: 'M10Z Podcast',
        description: 'Mindestens 10 Zeichen — Podcast-Feed.',
        mail: 'm10z@example.test',
        image: {
            url: '/uploads/audio-cover.jpg',
            width: 1400,
            height: 1400,
            mime: 'image/jpeg',
            sizeInBytes: 250_000,
        },
    },
    episodeFooter: '## Footer\n\nUnterstütze uns auf [example.test](https://example.test).',
};

const podcasts: StrapiPodcast[] = [
    {
        id: 100,
        slug: 'episode-001',
        title: 'Episode 001',
        description: 'Erste Episode.',
        publishedAt: '2026-04-20T09:00:00.000Z',
        date: null,
        wordCount: 2500,
        duration: 3540,
        shownotes: '## Shownotes\n\nWir reden über *Spiele* und **Technik**.\n\n[Shownotes-Link](/podcasts/episode-002-keine-shownotes)\n\n- Link 1\n- Link 2',
        file: {
            url: '/uploads/episode-001.mp3',
            mime: 'audio/mpeg',
            sizeInBytes: 45_000_000,
        },
        cover: {
            url: '/uploads/episode-001-cover.jpg',
            width: 1400,
            height: 1400,
            mime: 'image/jpeg',
            sizeInBytes: 200_000,
            formats: {
                medium: {url: '/uploads/episode-001-medium.jpg', width: 750, height: 750, mime: 'image/jpeg', sizeInBytes: 80_000},
            },
        },
        banner: null,
        authors: [{id: 10, slug: 'autor-eins', title: 'Autor Eins'}],
        categories: [{slug: 'spiele', title: 'Spiele', description: 'Über Spiele.'}],
    },
    {
        id: 101,
        slug: 'episode-002-keine-shownotes',
        title: 'Episode 002 — keine Shownotes',
        description: 'Beschreibung.',
        publishedAt: '2026-03-15T09:00:00.000Z',
        date: null,
        wordCount: 1800,
        duration: 2700,
        shownotes: null,
        file: {
            url: 'https://cdn.example.test/episode-002.mp3',
            mime: 'audio/mpeg',
            sizeInBytes: 30_000_000,
        },
        cover: null,
        banner: null,
        authors: [],
        categories: [
            {slug: 'allgemein', title: 'Allgemein', description: 'Allgemein.', cover: {url: '/uploads/cat.jpg', mime: 'image/jpeg', width: 800, height: 600}},
        ],
    },
    {
        id: 102,
        slug: 'episode-003-size-in-kb',
        title: 'Episode 003 — Strapi size in KB',
        description: 'Episode mit `size`-Feld in KB statt sizeInBytes.',
        publishedAt: '2026-02-01T09:00:00.000Z',
        date: null,
        wordCount: 1000,
        duration: 1800,
        shownotes: 'Kurze Notizen.',
        file: {
            url: '/uploads/episode-003.mp3',
            mime: 'audio/mpeg',
            size: 15_000,
        },
        cover: null,
        banner: null,
        authors: [],
        categories: [],
    },
];

function snapshot(heading: string, xml: string, lastModified: Date | null, extra: string[] = []): string {
    return [
        `# ${heading}`,
        '',
        `lastModified: ${lastModified ? lastModified.toISOString() : 'null'}`,
        ...extra,
        `xmlSha256: ${sha256Hex(xml)}`,
        '',
        '--- BEGIN XML ---',
        xml,
        '--- END XML ---',
        '',
    ].join('\n');
}

function audioSnapshot(cfg: AudioFeedConfig, heading: string): string {
    const {xml, lastModified, renderedEpisodeCount} = generateAudioFeedXml({
        cfg,
        channel: audioChannel.channel,
        episodeFooter: audioChannel.episodeFooter,
        episodes: podcasts,
    });
    return snapshot(heading, xml, lastModified, [`renderedEpisodeCount: ${renderedEpisodeCount}`]);
}

describe('feed XML goldens', () => {
    beforeAll(() => {
        vi.stubEnv('STRAPI_URL', 'https://strapi.example.test');
        vi.stubEnv('NEXT_PUBLIC_STRAPI_URL', 'https://strapi.example.test');
    });

    afterAll(() => {
        vi.unstubAllEnvs();
    });

    test.each([
        ['article-feed.golden.txt', () => {
            const {xml, lastModified} = generateArticleFeedXml({siteUrl: SITE_URL, channel: articleChannel.channel, articles});
            return snapshot('Article Feed Golden', xml, lastModified);
        }],
        ['audio-feed.golden.txt', () => audioSnapshot(audioCfg, 'Audio Feed Golden')],
        ['audio-feed-tracking.golden.txt', () =>
            audioSnapshot({...audioCfg, downloadTracking: true}, 'Audio Feed Golden (download tracking)')],
    ])('%s matches', async (name, build) => {
        const golden = path.join(__dirname, '__feed-goldens__', name);
        // Outside CI, Vitest would silently create a missing snapshot.
        expect(existsSync(golden), `Missing feed golden ${name}`).toBe(true);
        await expect(build()).toMatchFileSnapshot(golden);
    });
});
