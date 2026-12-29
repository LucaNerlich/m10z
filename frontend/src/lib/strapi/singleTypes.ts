import qs from 'qs';
import {cache} from 'react';

import {CACHE_REVALIDATE_DEFAULT} from '@/src/lib/cache/constants';
import {routes} from '@/src/lib/routes';
import {ABOUT_PAGE_TAG, ABOUT_TAG, LEGAL_TAGS, feedSourceTag} from '@/src/lib/shared/contracts/strapi-contract/tags';
import {type StrapiMedia} from '@/src/lib/strapi/media';
import {type StrapiSingleResponse} from '@/src/lib/strapi/responses';
import {readStrapi} from '@/src/lib/strapiTransport';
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
    logo: StrapiMedia | null;
    createdAt: string;
    updatedAt: string;
    publishedAt: string | null;
};

export type StrapiFeedsInfo = StrapiTextPage;

function fallbackMeta(kind: string) {
    const nowIso = new Date().toISOString();
    return {id: -1, documentId: `fallback-${kind}`, createdAt: nowIso, updatedAt: nowIso, publishedAt: null};
}

function assertSingleType<T>(
    data: unknown,
    label: string,
    titleField: 'title' | 'name',
    requireContent: boolean,
): asserts data is T {
    if (!data || typeof data !== 'object') throw new Error('Invalid Strapi data');
    const d = data as Record<string, unknown>;

    const title = d[titleField];
    if (typeof title !== 'string' || title.length === 0) {
        throw new Error(`Invalid Strapi ${label}: missing ${titleField}`);
    }
    if (requireContent && typeof d.content !== 'string') {
        throw new Error(`Invalid Strapi ${label}: missing content`);
    }
}

async function getSingleTypeWithFallback<T>(args: {
    path: string;
    tags: string[];
    logPrefix: string;
    validate: (data: unknown) => T;
    fallback: () => T;
}): Promise<T> {
    try {
        const res = await readStrapi<StrapiSingleResponse<unknown>>(`/api/${args.path}`, {
            tags: args.tags,
            revalidate: CACHE_REVALIDATE_DEFAULT,
        });
        return args.validate(res.data);
    } catch (err) {
        console.warn(`${args.logPrefix}: ${err instanceof Error ? err.message : 'unknown error'}`);
        // Runtime failures propagate instead of being cached as this fallback for
        // the full revalidate window. Note what that buys and what it does not:
        // single-type invalidations hard-expire the page, so the first request
        // after an edit during an outage renders an error once; the retained page
        // is served afterwards. Caching the fallback would have kept it for the
        // whole TTL.
        return transientPageFallback(err, args.fallback);
    }
}

function getLegalDocWithFallback(kind: 'imprint' | 'privacy'): Promise<StrapiLegalDoc> {
    return getSingleTypeWithFallback({
        path: kind,
        tags: [...LEGAL_TAGS],
        logPrefix: `[legal-doc] Failed to fetch ${kind}`,
        validate: (data) => {
            assertSingleType<StrapiLegalDoc>(data, 'legal doc', 'title', true);
            return data;
        },
        fallback: () => ({
            ...fallbackMeta(kind),
            title: kind === 'imprint' ? 'Impressum' : 'Datenschutz',
            content:
                kind === 'imprint'
                    ? 'Das Impressum konnte leider nicht geladen werden. Bitte versuche es später erneut.'
                    : 'Die Datenschutzerklärung konnte leider nicht geladen werden. Bitte versuche es später erneut.',
        }),
    });
}

export const getImprint = cache(() => getLegalDocWithFallback('imprint'));

export const getPrivacy = cache(() => getLegalDocWithFallback('privacy'));

const ABOUT_QUERY = qs.stringify(
    {populate: {logo: {fields: ['url', 'width', 'height', 'blurhash', 'alternativeText', 'formats']}}},
    {encodeValuesOnly: true},
);

export const getAbout = cache(() =>
    getSingleTypeWithFallback<StrapiAbout>({
        path: `about?${ABOUT_QUERY}`,
        tags: [ABOUT_TAG, ABOUT_PAGE_TAG],
        logPrefix: '[about] Failed to fetch about',
        validate: (data) => {
            assertSingleType<StrapiAbout>(data, 'about', 'name', true);
            return data;
        },
        fallback: () => ({
            ...fallbackMeta('about'),
            name: 'Über Uns',
            alternateName: null,
            content:
                'Mindestens 10 Zeichen ist ein deutschsprachiges Magazin über Games und Technik.\n\n'
                + 'Wir schreiben über Spiele, Hardware und alles dazwischen - im Magazin und im Podcast.',
            logo: null,
        }),
    }),
);

export const getFeedsInfo = cache(() =>
    getSingleTypeWithFallback<StrapiFeedsInfo>({
        path: 'about-feed',
        tags: [feedSourceTag('article')],
        logPrefix: '[feeds] Failed to fetch feeds',
        validate: (data) => {
            assertSingleType<StrapiFeedsInfo>(data, 'feeds', 'title', false);
            // The backend schema types `content` as richtext, so the CMS may return
            // it as a string (markdown), as structured blocks, or omit it entirely;
            // only a markdown string is renderable.
            return {...data, content: typeof data.content === 'string' ? data.content : ''};
        },
        // Use the shared site URL: every other site-URL site guards this, and the
        // fallback is exactly when the CMS is unreachable, so an unset
        // NEXT_PUBLIC_DOMAIN must not render literal `undefined/rss.xml` links.
        fallback: () => ({
            ...fallbackMeta('feeds'),
            title: 'RSS-Feeds',
            content:
                'Diese Seite erklärt, wie du die Feeds von Mindestens 10 Zeichen nutzen kannst.\n\n'
                + `- Artikel-Feed: \`${routes.siteUrl}/rss.xml\`\n`
                + `- Podcast-Feed: \`${routes.siteUrl}/audiofeed.xml\`\n\n`
                + 'Du kannst diese URLs in deinem RSS-Reader oder Podcast-Client abonnieren.',
        }),
    }),
);
