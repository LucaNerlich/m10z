/**
 * Strapi populate and field presets.
 *
 * Centralised so that broadening or narrowing what's fetched for a given
 * concept (Article detail vs Article list vs Article related, etc.) is one
 * edit — not five.
 */

/**
 * A Strapi REST `populate` tree, e.g. `{cover: {fields: ['url']}, youtube: true,
 * file: {populate: '*'}}`. Leaf values are `true`/`false` (populate all/none),
 * `'*'` (populate all relations), or a component/relation config with `fields`
 * and a nested `populate`.
 */
export type StrapiPopulateValue =
    | boolean
    | '*'
    | {fields?: readonly string[]; populate?: StrapiPopulateValue | StrapiPopulate};

export type StrapiPopulate = Record<string, StrapiPopulateValue>;

export const MEDIA_FIELDS = [
    'url',
    'width',
    'height',
    'blurhash',
    'alternativeText',
    'caption',
    'formats',
    // Enclosure type/length and the audio-file size read these; a media object
    // without a `medium` derivative has no `formats` entry to fall back on.
    'mime',
    'size',
] as const;

const populateMedia = {fields: MEDIA_FIELDS};

const AUTHOR_FIELDS = ['title', 'slug', 'description'] as const;
export const populateAuthorAvatar = {
    populate: {avatar: populateMedia},
    fields: AUTHOR_FIELDS,
};

const populateCategoryForStats = {fields: ['slug', 'title'] as const};

const CATEGORY_CONTENT_FIELDS = ['title', 'description'] as const;
export const populateCategory = {
    populate: {
        cover: populateMedia,
        banner: populateMedia,
    },
    fields: [...CATEGORY_CONTENT_FIELDS, 'slug', 'date'],
};

// ─── Article and podcast presets ───────────────────────────────────────────

const CONTENT_LIST_FIELDS = ['slug', 'wordCount', 'publishedAt', 'title', 'description', 'date'] as const;

export const ARTICLE_LIST_FIELDS = CONTENT_LIST_FIELDS;
export const ARTICLE_DETAIL_FIELDS = [...CONTENT_LIST_FIELDS, 'content', 'updatedAt'] as const;
export const PODCAST_LIST_FIELDS = [...CONTENT_LIST_FIELDS, 'duration'] as const;
export const PODCAST_DETAIL_FIELDS = [...PODCAST_LIST_FIELDS, 'shownotes'] as const;

/** Related-content sidebars: minimal population. */
export const articleRelatedPopulate = {
    cover: populateMedia,
    banner: populateMedia,
    categories: populateCategory,
};

/** List cards render author names only (no avatars). */
const authorRefPopulate = {fields: ['title', 'slug'] as const};

/** Detail / by-slug / by-slugs population for Articles (incl. authors). */
export const articleDetailPopulate = {...articleRelatedPopulate, authors: populateAuthorAvatar, youtube: true};

/** Paginated lists: cards render author attribution. */
export const articleListPopulate = {...articleDetailPopulate, authors: authorRefPopulate};

export const podcastRelatedPopulate = {...articleRelatedPopulate, file: {populate: '*'} as const};

export const podcastDetailPopulate = {
    ...podcastRelatedPopulate,
    authors: populateAuthorAvatar,
    youtube: {fields: ['title', 'url'] as const},
};

export const podcastListPopulate = {...podcastDetailPopulate, authors: authorRefPopulate};

// ─── Author presets ────────────────────────────────────────────────────────

export const AUTHOR_FIELDS_LIST = ['slug', 'title', 'description'] as const;

const authorContentRef = {fields: ['slug', 'publishedAt'] as const};

export const authorListPopulate = {
    avatar: true,
    articles: authorContentRef,
    podcasts: authorContentRef,
};

const contentTeaserFields = ['slug', 'publishedAt', 'title', 'date'] as const;

const authorDetailContent = {
    populate: {categories: populateCategoryForStats},
    fields: contentTeaserFields,
};

export const authorBySlugPopulate = {
    avatar: true,
    articles: authorDetailContent,
    podcasts: authorDetailContent,
};

// ─── Category presets ──────────────────────────────────────────────────────

export const CATEGORY_FIELDS_LIST = ['slug', 'title', 'description', 'date'] as const;

export const categoryWithContentPopulate = {
    cover: populateMedia,
    banner: populateMedia,
    articles: {fields: contentTeaserFields},
    podcasts: {fields: contentTeaserFields},
};
