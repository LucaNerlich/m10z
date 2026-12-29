import markdownToTxt from 'markdown-to-txt';

import {type SearchIndexFile, type SearchRecord, type SearchRecordType} from '../shared/contracts/search/types';
import {type StrapiLogger} from '../types/middleware';
import {documentServicePage} from '../utils/documentServicePage';

import {filterAndLimitMetrics} from './metricsHistory';

/**
 * Minimal structural contract for the Strapi instance as used by the search-index
 * builder (documents reads/writes plus info logging). Callers pass the full
 * Strapi app; this only names what is actually touched.
 */
export type SearchIndexStrapi = {
    documents: (
        uid: string,
    ) => {
        findMany: (params?: Record<string, unknown>) => Promise<unknown>;
        findFirst: (params?: Record<string, unknown>) => Promise<unknown>;
        update: (params: {documentId: string | number; data: Record<string, unknown>}) => Promise<unknown>;
        create: (params: {data: Record<string, unknown>}) => Promise<unknown>;
    };
    log: Pick<StrapiLogger, 'info'>;
};

/** Existing search-index single-type document, as far as `saveIndex` relies on it. */
type ExistingIndexDoc = {
    id?: number | string;
    documentId?: string;
    version?: unknown;
};

type MetricsKey = 'articles' | 'podcasts' | 'authors' | 'categories';
type MetricsBreakdown = Record<MetricsKey | 'total', number>;

type SearchIndexMetrics = {
    buildMs: number;
    fetchMs: MetricsBreakdown;
    processingMs: number;
    counts: MetricsBreakdown;
    payloadBytes?: number;
    payloadKb?: number;
};

type SearchIndexMetricsSnapshot = SearchIndexMetrics & {
    updatedAt: string;
    source?: 'cron' | 'queue' | 'manual';
};

const MAX_METRICS_ENTRIES = 1000;
const METRICS_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

let metricsHistory: SearchIndexMetricsSnapshot[] = [];

// Two-pass cleanup: first evict entries older than 30 days, then cap at 1000 entries.
// Both guards are needed — age alone doesn't bound memory during high-frequency rebuilds.
function cleanupMetricsHistory(now: number = Date.now()): void {
    const cutoff = now - METRICS_MAX_AGE_MS;

    // NaN timestamps compare false, so unparseable entries are dropped too.
    metricsHistory = metricsHistory
        .filter((entry) => Date.parse(entry.updatedAt) >= cutoff)
        .slice(0, MAX_METRICS_ENTRIES);
}

export function getLastSearchIndexMetrics(): SearchIndexMetricsSnapshot | null {
    return metricsHistory[0] ?? null;
}

/**
 * Returns historical search index metrics from in-memory history.
 *
 * - History is stored most-recent-first (index 0 is latest).
 * - `limit` controls the maximum number of entries (default 30, capped at MAX_METRICS_ENTRIES).
 * - `from` / `to` are optional ISO date strings used as inclusive bounds on `updatedAt`.
 *   Invalid date strings are ignored.
 */
export function getHistoricalSearchIndexMetrics(
    limit = 30,
    from?: string,
    to?: string,
): SearchIndexMetricsSnapshot[] {
    return filterAndLimitMetrics(metricsHistory, {limit, from, to, maxLimit: MAX_METRICS_ENTRIES});
}
type PlainTextMetrics = {
    addProcessingMs: (ms: number) => void;
};

const PAGE_SIZE = 100;
const DEFAULT_MAX_LEN = 50_000;

function getMaxLen(): number {
    const raw = process.env.SEARCH_INDEX_MAX_LEN;
    if (!raw) return DEFAULT_MAX_LEN;
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return Math.min(n, 100_000);
    return DEFAULT_MAX_LEN;
}

function safeText(value: unknown): string | undefined {
    if (typeof value === 'string' && value.trim().length > 0) return value;
    return undefined;
}

function sanitizeText(value: unknown): string | undefined {
    const text = safeText(value);
    if (!text) return undefined;
    const cleaned = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Normalized flat Strapi v5 document payload consumed by the index normalizers.
 * Nested relations (cover/banner/avatar/categories/authors) are flattened
 * documents as returned by the Document Service populate depth used here.
 */
type IndexEntry = {
    id?: number | string;
    documentId?: string;
    url?: unknown;
    slug?: unknown;
    title?: unknown;
    description?: unknown;
    date?: unknown;
    publishedAt?: unknown;
    updatedAt?: unknown;
    content?: unknown;
    shownotes?: unknown;
    cover?: IndexEntry | null;
    banner?: IndexEntry | null;
    avatar?: IndexEntry | null;
    categories?: readonly IndexEntry[];
    authors?: readonly IndexEntry[];
};

function effectiveDate(raw: IndexEntry): string | null {
    const override = safeText(raw.date);
    if (override) return override;
    return safeText(raw.publishedAt) ?? null;
}

function toPlainText(value: unknown, metrics?: PlainTextMetrics): string | undefined {
    if (typeof value !== 'string') return undefined;

    const startedAt = metrics ? Date.now() : 0;
    const converted = markdownToTxt(value);
    if (metrics) {
        metrics.addProcessingMs(Date.now() - startedAt);
    }

    const text = converted.replace(/\s+/g, ' ').trim();
    if (text.length === 0) return undefined;

    const maxLen = getMaxLen();
    return text.slice(0, maxLen);
}

function extractMediaUrl(mediaRef: IndexEntry | null | undefined, strapiUrl?: string): string | null {
    if (!strapiUrl || !mediaRef) return null;

    const url = mediaRef.url;
    if (!url || typeof url !== 'string' || url.trim().length === 0) return null;

    if (/^https?:\/\//i.test(url)) return url;
    const trimmedBase = strapiUrl.replace(/\/+$/, '');
    const path = url.startsWith('/') ? url : `/${url}`;
    return `${trimmedBase}${path}`;
}

// Fallback chain: cover → banner → first category's cover → first category's banner.
// Ensures search results always show an image even when the entry itself has none.
function extractCoverImageUrl(raw: IndexEntry, strapiUrl?: string): string | null {
    const firstCategory = raw.categories?.[0];
    for (const candidate of [raw.cover, raw.banner, firstCategory?.cover, firstCategory?.banner]) {
        const url = extractMediaUrl(candidate, strapiUrl);
        if (url) return url;
    }
    return null;
}

// Strapi 5's Document Service `findMany()` returns flat documents as a bare array.
async function fetchAllDocuments(
    strapi: SearchIndexStrapi,
    uid: string,
    params: Record<string, unknown>,
): Promise<IndexEntry[]> {
    const items: IndexEntry[] = [];
    let page = 1;

    while (true) {
        const res = (await strapi.documents(uid).findMany({
            ...params,
            status: 'published',
            // Stable ordering for offset-based paging: an unordered scan can shift
            // rows between page queries while a rebuild is running.
            sort: 'documentId:asc',
            ...documentServicePage(page, PAGE_SIZE),
        })) as IndexEntry[];

        items.push(...res);

        // Stop paging once the last page came back shorter than the requested
        // page size. `limit`/`start` (not nested `pagination`) are what actually
        // cap the query.
        if (res.length < PAGE_SIZE) break;
        page += 1;
    }

    return items;
}

function relationTitles(relations: readonly IndexEntry[] | undefined): string[] {
    return (relations ?? [])
        .map((r) => sanitizeText(r.title) ?? sanitizeText(r.slug))
        .filter((t): t is string => Boolean(t));
}

type IndexSource = {
    type: SearchRecordType;
    metricsKey: MetricsKey;
    path: string;
    tag: string;
    query: Record<string, unknown>;
    /** Body field for full content entries; taxonomy entries omit content, date, and relation tags. */
    body?: 'content' | 'shownotes';
};

const CONTENT_POPULATE = {
    cover: true,
    banner: true,
    categories: {
        populate: {cover: true, banner: true},
        fields: ['slug', 'title', 'description', 'date'],
    },
    authors: {fields: ['title', 'slug']},
};

const contentQuery = (body: 'content' | 'shownotes') => ({
    populate: CONTENT_POPULATE,
    fields: ['slug', 'publishedAt', body, 'title', 'description', 'date'],
});

const INDEX_SOURCES: IndexSource[] = [
    {type: 'article', metricsKey: 'articles', path: 'artikel', tag: 'Artikel', body: 'content', query: contentQuery('content')},
    {type: 'podcast', metricsKey: 'podcasts', path: 'podcasts', tag: 'Podcast', body: 'shownotes', query: contentQuery('shownotes')},
    {
        type: 'author',
        metricsKey: 'authors',
        path: 'team',
        tag: 'Autor-In',
        query: {populate: ['avatar'], fields: ['slug', 'title', 'description']},
    },
    {
        type: 'category',
        metricsKey: 'categories',
        path: 'kategorien',
        tag: 'Kategorie',
        query: {populate: {cover: true, banner: true}, fields: ['slug', 'title', 'description', 'date']},
    },
];

function normalizeEntry(
    source: IndexSource,
    entry: IndexEntry,
    strapiUrl: string | undefined,
    metrics: PlainTextMetrics,
): SearchRecord | null {
    const {type, body} = source;
    const slug = safeText(entry.slug);
    const title = sanitizeText(entry.title) ?? (type === 'category' ? slug : undefined);
    if (!slug || !title) return null;

    const base = {id: `${type}:${slug}`, type, slug, title, description: sanitizeText(entry.description) ?? null};
    const href = `/${source.path}/${encodeURIComponent(slug)}`;

    if (body) {
        return {
            ...base,
            content: toPlainText(entry[body], metrics) ?? null,
            href,
            publishedAt: effectiveDate(entry),
            tags: [...new Set<string>([source.tag, ...relationTitles(entry.categories), ...relationTitles(entry.authors)])],
            coverImageUrl: extractCoverImageUrl(entry, strapiUrl),
        };
    }

    return {
        ...base,
        href,
        tags: [source.tag],
        coverImageUrl: type === 'author' ? extractMediaUrl(entry.avatar, strapiUrl) : extractCoverImageUrl(entry, strapiUrl),
    };
}

async function buildIndex(strapi: SearchIndexStrapi): Promise<{index: SearchIndexFile; metrics: SearchIndexMetrics}> {
    // `BASE_DOMAIN` is the CMS's absolute origin (e.g. https://cms.m10z.de);
    // media URLs are built as `${BASE_DOMAIN}/uploads/...`.
    const strapiUrl = process.env.BASE_DOMAIN;
    const buildStartedAt = Date.now();

    const fetched = await Promise.all(
        INDEX_SOURCES.map(async (source) => {
            const startedAt = Date.now();
            const items = await fetchAllDocuments(strapi, `api::${source.type}.${source.type}`, source.query);
            return {source, items, ms: Date.now() - startedAt};
        }),
    );
    // All four fetches started together, so their overlap makes the sum wrong.
    const fetchMs = {total: Date.now() - buildStartedAt} as MetricsBreakdown;
    const counts = {} as MetricsBreakdown;

    let processingMs = 0;
    const textMetrics: PlainTextMetrics = {
        addProcessingMs: (ms) => {
            processingMs += ms;
        },
    };

    const records: SearchRecord[] = [];
    for (const {source, items, ms} of fetched) {
        strapi.log.info(`searchIndexFetch type=${source.type} count=${items.length} fetchMs=${ms}`);
        fetchMs[source.metricsKey] = ms;
        counts[source.metricsKey] = items.length;
        for (const item of items) {
            const record = normalizeEntry(source, item, strapiUrl, textMetrics);
            if (record) records.push(record);
        }
    }
    counts.total = records.length;

    const index = {
        version: 0,
        generatedAt: new Date().toISOString(),
        total: records.length,
        records,
    };

    const metrics: SearchIndexMetrics = {
        buildMs: Date.now() - buildStartedAt,
        fetchMs,
        processingMs,
        counts,
    };

    strapi.log.info(
        `searchIndexBuild totalMs=${metrics.buildMs} fetchMs=${metrics.fetchMs.total} processingMs=${metrics.processingMs} records=${metrics.counts.total}`,
    );

    return {index, metrics};
}

// Persists the index as a Strapi single-type document with monotonically increasing version.
async function saveIndex(strapi: SearchIndexStrapi, index: SearchIndexFile): Promise<SearchIndexFile> {
    const svc = strapi.documents('api::search-index.search-index');
    const current = (await svc.findFirst({fields: ['version']})) as ExistingIndexDoc | null;
    const currentVersion = Number(current?.version) || 0;
    const nextVersion = currentVersion + 1;

    const payload = {...index, version: nextVersion};

    const data = {content: payload, version: nextVersion};
    const existingId = current ? (current.documentId ?? current.id) : undefined;
    if (current && existingId !== undefined && existingId !== null) {
        await svc.update({documentId: existingId, data});
    } else {
        await svc.create({data});
    }

    return payload;
}

/**
 * Serializes builds so the version read-modify-write in `saveIndex` cannot race:
 * the nightly cron calls `rebuildAndInvalidate` directly while a debounced
 * queue-triggered rebuild may be in flight. Without this chain, both builds read
 * the same current version, write the same next version, and one snapshot is
 * silently overwritten.
 */
let buildChain: Promise<unknown> = Promise.resolve();

export async function buildAndPersistSearchIndex(
    strapi: SearchIndexStrapi,
    options?: {source?: 'cron' | 'queue' | 'manual'},
): Promise<{index: SearchIndexFile; metrics: SearchIndexMetrics}> {
    const build = async (): Promise<{index: SearchIndexFile; metrics: SearchIndexMetrics}> => {
        const {index, metrics} = await buildIndex(strapi);
        const saved = await saveIndex(strapi, index);
        const payloadBytes = Buffer.byteLength(JSON.stringify(saved), 'utf8');
        metrics.payloadBytes = payloadBytes;
        metrics.payloadKb = Number((payloadBytes / 1024).toFixed(2));

        const snapshot: SearchIndexMetricsSnapshot = {
            ...metrics,
            updatedAt: new Date().toISOString(),
            source: options?.source,
        };

        // Clean up old metrics before adding the new snapshot to keep memory bounded.
        cleanupMetricsHistory();
        metricsHistory.unshift(snapshot);
        if (metricsHistory.length > MAX_METRICS_ENTRIES) {
            metricsHistory = metricsHistory.slice(0, MAX_METRICS_ENTRIES);
        }

        return {index: saved, metrics};
    };

    // A failed predecessor must not break the chain for later builds.
    const result = buildChain.then(build, build);
    buildChain = result.then(
        () => undefined,
        () => undefined,
    );
    return result;
}