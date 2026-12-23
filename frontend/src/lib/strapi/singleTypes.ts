import qs from 'qs';
import {cache} from 'react';

import {CACHE_REVALIDATE_DEFAULT} from '@/src/lib/cache/constants';
import {routes} from '@/src/lib/routes';
import {ABOUT_PAGE_TAG, ABOUT_TAG, LEGAL_TAGS, feedSourceTag} from '@/src/lib/shared/contracts/strapi-contract/tags';
import {fetchStrapiSingle} from '@/src/lib/strapi/contentAccess';
import type {StrapiMediaRef} from '@/src/lib/strapi/media';
import {transientPageFallback} from '@/src/lib/transientPageFallback';

/**
 * Shared shape for Strapi single types that carry a title and a Markdown body
 * (imprint, privacy, and feeds-info pages).
 */
export type StrapiTextPage = {
    id: number;
    documentId: string;
    title: string;
    content: string;
    createdAt: string;
    updatedAt: string;
    publishedAt: string | null;
};

export type StrapiLegalDoc = StrapiTextPage;

export type StrapiAbout = {
    id: number;
    documentId: string;
    name: string;
    alternateName: string | null;
    content: string;
    logo: StrapiMediaRef | null;
    createdAt: string;
    updatedAt: string;
    publishedAt: string | null;
};

export type StrapiFeedsInfo = StrapiTextPage;

function assertIsLegalDoc(data: unknown): asserts data is StrapiLegalDoc {
    if (!data || typeof data !== 'object') throw new Error('Invalid Strapi data');
    const d = data as Partial<StrapiLegalDoc>;

    if (typeof d.title !== 'string' || d.title.length === 0) {
        throw new Error('Invalid Strapi legal doc: missing title');
    }
    if (typeof d.content !== 'string') {
        throw new Error('Invalid Strapi legal doc: missing content');
    }
}

async function getLegalDocWithFallback(
    kind: 'imprint' | 'privacy',
): Promise<StrapiLegalDoc> {
    const nowIso = new Date().toISOString();
    const fallback: StrapiLegalDoc = {
        id: -1,
        documentId: `fallback-${kind}`,
        title: kind === 'imprint' ? 'Impressum' : 'Datenschutz',
        content:
            kind === 'imprint'
                ? 'Das Impressum konnte leider nicht geladen werden. Bitte versuche es später erneut.'
                : 'Die Datenschutzerklärung konnte leider nicht geladen werden. Bitte versuche es später erneut.',
        createdAt: nowIso,
        updatedAt: nowIso,
        publishedAt: null,
    };

    try {
        const res = await fetchStrapiSingle<StrapiLegalDoc>(kind, '', {
            tags: [...LEGAL_TAGS],
            revalidate: CACHE_REVALIDATE_DEFAULT,
        });
        assertIsLegalDoc(res.data);
        return res.data;
    } catch (err) {
        console.warn(`[legal-doc] Failed to fetch ${kind}: ${err instanceof Error ? err.message : 'unknown error'}`);
        // Runtime failures propagate instead of being cached as this fallback for
        // the full revalidate window. Note what that buys and what it does not:
        // single-type invalidations hard-expire the page, so the first request
        // after an edit during an outage renders an error once; the retained page
        // is served afterwards. Caching the fallback would have kept it for the
        // whole TTL.
        return transientPageFallback(err, () => fallback);
    }
}

export const getImprint = cache(async () => {
    return getLegalDocWithFallback('imprint');
});

export const getPrivacy = cache(async () => {
    return getLegalDocWithFallback('privacy');
});

function assertIsAbout(data: unknown): asserts data is StrapiAbout {
    if (!data || typeof data !== 'object') throw new Error('Invalid Strapi data');
    const d = data as Partial<StrapiAbout>;

    if (typeof d.name !== 'string' || d.name.length === 0) {
        throw new Error('Invalid Strapi about: missing name');
    }
    if (typeof d.content !== 'string') {
        throw new Error('Invalid Strapi about: missing content');
    }
}

async function getAboutWithFallback(): Promise<StrapiAbout> {
    const nowIso = new Date().toISOString();
    const fallback: StrapiAbout = {
        id: -1,
        documentId: 'fallback-about',
        name: 'Über Uns',
        alternateName: null,
        content:
            'Mindestens 10 Zeichen ist ein deutschsprachiges Magazin über Games und Technik.\n\n'
            + 'Wir schreiben über Spiele, Hardware und alles dazwischen - im Magazin und im Podcast.',
        logo: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        publishedAt: null,
    };

    try {
        const query = qs.stringify(
            {populate: {logo: {fields: ['url', 'width', 'height', 'blurhash', 'alternativeText', 'formats']}}},
            {encodeValuesOnly: true},
        );
        const res = await fetchStrapiSingle<StrapiAbout>('about', query, {
            tags: [ABOUT_TAG, ABOUT_PAGE_TAG],
            revalidate: CACHE_REVALIDATE_DEFAULT,
        });
        assertIsAbout(res.data);
        return res.data;
    } catch (err) {
        console.warn(`[about] Failed to fetch about: ${err instanceof Error ? err.message : 'unknown error'}`);
        return transientPageFallback(err, () => fallback);
    }
}

export const getAbout = cache(async () => {
    return getAboutWithFallback();
});

function assertIsFeeds(data: unknown): asserts data is StrapiFeedsInfo {
    if (!data || typeof data !== 'object') throw new Error('Invalid Strapi data');
    const d = data as Partial<StrapiFeedsInfo>;

    if (typeof d.title !== 'string' || d.title.length === 0) {
        throw new Error('Invalid Strapi feeds: missing title');
    }
}

/**
 * Normalize the feeds single-type `content` field. The backend schema types it
 * as richtext, so the CMS may return it as a string (markdown), as structured
 * blocks, or omit it entirely; only a markdown string is renderable.
 */
function feedsContentToString(content: unknown): string {
    return typeof content === 'string' ? content : '';
}

async function getFeedsInfoWithFallback(): Promise<StrapiFeedsInfo> {
    // Use the shared site URL: every other site-URL site guards this, and the
    // fallback is exactly when the CMS is unreachable, so an unset
    // NEXT_PUBLIC_DOMAIN must not render literal `undefined/rss.xml` links.
    const feed = `${routes.siteUrl}/rss.xml`;
    const audioFeed = `${routes.siteUrl}/audiofeed.xml`;
    const nowIso = new Date().toISOString();
    const fallback: StrapiFeedsInfo = {
        id: -1,
        documentId: 'fallback-feeds',
        title: 'RSS-Feeds',
        content:
            'Diese Seite erklärt, wie du die Feeds von Mindestens 10 Zeichen nutzen kannst.\n\n'
            + `- Artikel-Feed: \`${feed}\`\n`
            + `- Podcast-Feed: \`${audioFeed}\`\n\n`
            + 'Du kannst diese URLs in deinem RSS-Reader oder Podcast-Client abonnieren.',
        createdAt: nowIso,
        updatedAt: nowIso,
        publishedAt: null,
    };

    try {
        const res = await fetchStrapiSingle<StrapiFeedsInfo>('about-feed', '', {
            tags: [feedSourceTag('article')],
            revalidate: CACHE_REVALIDATE_DEFAULT,
        });
        assertIsFeeds(res.data);
        return {
            ...res.data,
            content: feedsContentToString(res.data.content),
        };
    } catch (err) {
        console.warn(`[feeds] Failed to fetch feeds: ${err instanceof Error ? err.message : 'unknown error'}`);
        return transientPageFallback(err, () => fallback);
    }
}

export const getFeedsInfo = cache(async () => {
    return getFeedsInfoWithFallback();
});
