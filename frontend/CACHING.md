# Cache Strategy Documentation

This document describes the caching strategy used in the Next.js frontend application, including cache tag naming conventions, usage patterns, and invalidation mechanisms.

## Overview

The application uses a two-tier caching approach:

1. **Server-Side Caching**: Next.js cache tags and time-based revalidation for Server Components
2. **Client-Side Caching**: SWR (stale-while-revalidate) for client-side data fetching

## Cache Tag Naming Convention

The application uses a consistent naming convention for cache tags:

- **`strapi:{content-type}`** - Content-type tags for Strapi content (e.g., `strapi:article`, `strapi:podcast`, `strapi:author`, `strapi:category`)
- **`feed:{type}`** - RSS feed tags (e.g., `feed:article`, `feed:audio`)
- **`page:{name}`** - Page-specific tags (e.g., `page:home`)
- **`search-index`** - Search index tag

### Content-Type Tags

Content-type tags follow the pattern `strapi:{content-type}` and may include additional qualifiers:

- `strapi:article` - Base tag for all articles
- `strapi:article:{slug}` - Tag for a specific article by slug
- `strapi:article:list` - Tag for article list pages
- `strapi:article:list:page` - Tag for paginated article lists

Similar patterns apply to podcasts (`strapi:podcast`), authors (`strapi:author`), and categories (`strapi:category`).

### Author Section Pages (Paginated)

Author section pages under `/team/{authorSlug}` use author-qualified list tags in addition to the base content tags:

- **Articles by author**: `strapi:article:list:author:{authorSlug}` and `strapi:article:list:author:{authorSlug}:page`
- **Podcasts by author**: `strapi:podcast:list:author:{authorSlug}` and `strapi:podcast:list:author:{authorSlug}:page`

When a category filter is applied (e.g. `/team/{authorSlug}/artikel?category={categorySlug}`), additional tags are attached:

- **Filtered articles by author+category**: `strapi:article:list:author:{authorSlug}:category:{categorySlug}` and `strapi:article:list:author:{authorSlug}:category:{categorySlug}:page`
- **Filtered podcasts by author+category**: `strapi:podcast:list:author:{authorSlug}:category:{categorySlug}` and `strapi:podcast:list:author:{authorSlug}:category:{categorySlug}:page`

These requests also include base tags (`strapi:article` / `strapi:podcast`), author tags (`strapi:author:{authorSlug}`), and (when filtered) category tags (`strapi:category:{categorySlug}`) so existing invalidation endpoints continue to work.

## Tag Usage

### Content Pages

Content pages use content-type tags for cache invalidation:

- **Article pages** (`/artikel`, `/artikel/[slug]`): Use `strapi:article` tags
- **Podcast pages** (`/podcasts`, `/podcasts/[slug]`): Use `strapi:podcast` tags
- **Home page** (`/`): Uses both `strapi:article` and `strapi:podcast` tags, plus `page:home`

### Feed Endpoints

RSS feed endpoints use feed-specific tags and revalidate periods:

- **Article feed** (`/rss.xml`): Uses `feed:article` tag with `CACHE_REVALIDATE_DEFAULT` (3600s)
- **Audio feed** (`/audiofeed.xml`): Uses `feed:audio` tag with `CACHE_REVALIDATE_DEFAULT` (3600s)

### Invalidation Endpoint

There is a single invalidation endpoint, `POST /api/invalidate`. Strapi POSTs an
entity-level JSON payload (`{type, action, slug?, relations?}`) rather than a bare
target name, so the frontend knows exactly which entity changed and which related
authors/categories it belongs to — see "Invalidation Flow" below.

## Cache Duration

The application uses a two-tier caching strategy:

1. **Tag-based invalidation** (primary): Takes precedence over time-based expiration
2. **Time-based expiration** (fallback): Provides a safety net for cache refresh

### Explicit Revalidate Periods

Explicit revalidation periods are now applied throughout the codebase as fallback mechanisms to tag-based invalidation. All fetch functions use the `revalidate` option in Next.js fetch's `next` configuration, which works alongside cache tags.

**Important**: The application uses traditional Next.js fetch cache options (`next: { tags, revalidate }`), not the 'use cache' directive. This ensures compatibility with Next.js's standard caching mechanisms.

### Cache Duration Constants

Cache duration constants are defined in `src/lib/cache/constants.ts`:

- **`CACHE_REVALIDATE_DEFAULT`** (3600 seconds / 1 hour)
  - Used for: List/collection pages, legal/static pages, RSS feeds
  - Applied to: `fetchAuthorsList()`, `fetchCategoriesWithContent()`, `fetchArticlesPage()`, `fetchPodcastsPage()`, `fetchArticlesBySlugs()`, `fetchPodcastsBySlugs()`, `getPrivacy()`, `getImprint()`, `getAbout()`

- **`CACHE_REVALIDATE_CONTENT_PAGE`** (900 seconds / 15 minutes)
  - Used for: Individual content detail pages
  - Applied to: `fetchArticleBySlug()`, `fetchPodcastBySlug()`, `fetchAuthorBySlug()`, `fetchCategoryBySlug()`
  - Shorter duration ensures more frequent updates for detail pages while tag-based invalidation handles immediate updates when content changes

- **`CACHE_REVALIDATE_SEARCH`** (3600 seconds / 1 hour)
  - Used for: Search index API endpoint
  - Applied to: `loadSearchIndex()` in `/api/search-index/route.ts`

### Combined Tag and Revalidate Strategy

Tags and revalidate periods work together:

1. **Tag-based invalidation takes precedence**: When `revalidateTag()` is called, the cache is immediately invalidated regardless of the revalidate period
2. **Revalidate serves as fallback**: If tag invalidation doesn't occur, the cache will automatically refresh after the revalidate period expires
3. **Both are always specified**: All fetch calls include both `tags` and `revalidate` for comprehensive cache management

**Example**:
```typescript
const res = await fetchJson('/api/articles', {
  tags: ['strapi:article', 'strapi:article:list'],
  revalidate: CACHE_REVALIDATE_DEFAULT, // 3600 seconds
});
```

In this example:
- The cache can be immediately invalidated by calling `revalidateTag('strapi:article')`
- If no tag invalidation occurs, the cache will automatically refresh after 1 hour
- Both mechanisms ensure the cache stays fresh

### Cache Duration by Page

- **Home page** (`/`): 900s (15 minutes)
- **Article list** (`/artikel`): Uses `CACHE_REVALIDATE_DEFAULT` (3600s / 1 hour)
- **Podcast list** (`/podcasts`): Uses `CACHE_REVALIDATE_DEFAULT` (3600s / 1 hour)
- **Individual content pages**: Use `CACHE_REVALIDATE_CONTENT_PAGE` (900s / 15 minutes)

## Reference Implementation

The search-index endpoint (`/api/search-index/route.ts`) serves as a reference implementation:

- Uses `tags: ['search-index']` pattern with `revalidate: CACHE_REVALIDATE_SEARCH`
- Implements both tag-based and time-based caching
- Demonstrates proper cache header configuration for different use cases
- Shows how to combine tags and revalidate periods

**Example from search-index route**:
```typescript
const res = await fetch(url, {
  headers: getAuthHeader(),
  next: {
    tags: ['search-index'],
    revalidate: CACHE_REVALIDATE_SEARCH, // 3600 seconds
  },
});
```

## Implementation Details

### Fetch Functions

All fetch functions support cache configuration with both tags and revalidate periods:

**Transport** (`src/lib/strapiTransport.ts`) and **content access** (`src/lib/strapi/contentAccess.ts`):
- `fetchJson()` / `fetchJsonNoStore()`: Accept `tags` and `revalidate` (or bypass the cache entirely for preview reads)

**Single-type pages** (`src/lib/strapi/singleTypes.ts`):
- `getPrivacy()`, `getImprint()`, `getAbout()`, `getFeedsInfo()`: Default to `CACHE_REVALIDATE_DEFAULT`

**Content fetching** (`src/lib/strapiContent.ts`):
- `fetchAuthorsList()`: Uses `CACHE_REVALIDATE_DEFAULT`
- `fetchCategoriesWithContent()`: Uses `CACHE_REVALIDATE_DEFAULT`
- `fetchArticlesPage()`: Uses `CACHE_REVALIDATE_DEFAULT`
- `fetchPodcastsPage()`: Uses `CACHE_REVALIDATE_DEFAULT`
- `fetchArticlesBySlugs()`: Uses `CACHE_REVALIDATE_DEFAULT`
- `fetchPodcastsBySlugs()`: Uses `CACHE_REVALIDATE_DEFAULT`
- `fetchArticleBySlug()`: Uses `CACHE_REVALIDATE_CONTENT_PAGE`
- `fetchPodcastBySlug()`: Uses `CACHE_REVALIDATE_CONTENT_PAGE`
- `fetchAuthorBySlug()`: Uses `CACHE_REVALIDATE_CONTENT_PAGE`
- `fetchCategoryBySlug()`: Uses `CACHE_REVALIDATE_CONTENT_PAGE`

**RSS feeds** (`src/lib/rss/feedRoute.ts`):
- `fetchStrapiJson()`: Accepts `revalidate` parameter in `StrapiFetchArgs`

**RSS feed handlers**:
- `buildArticleFeedResponse()` (`src/lib/rss/articleFeedRouteHandler.ts`): Uses `CACHE_REVALIDATE_DEFAULT` for all Strapi fetches
- `buildAudioFeedResponse()` (`src/lib/rss/audioFeedRouteHandler.ts`): Uses `CACHE_REVALIDATE_DEFAULT` for all Strapi fetches

Most fetch helpers accept an optional `revalidate` override; the single-type getters (`getAbout`, `getImprint`, `getPrivacy`, `getFeedsInfo`) take no arguments and use their fixed tag/revalidate defaults.

### Invalidation Flow

The content-type ↔ cache contract lives in one place, `shared/strapi-contract/`
(synced into both apps by `scripts/sync-shared-contracts.mjs`):

- `registry.ts` — one entry per Strapi content type: its UID, which Document Service
  actions should trigger invalidation, which relation fields to resolve into the event
  payload, and which flat "cascade" tags it always busts (feeds, sitemap sections, etc.)
- `tags.ts` — the pure tag-string builders (`entityTag`, `typeTag`, `listTag`,
  `authorListTag`, ...), imported identically by the read side (fetchers attach tags)
  and the write side (the invalidate route computes tags to bust), so the two cannot
  drift apart.
- `invalidationEvent.ts` — the `{type, action, slug?, relations?}` payload shape.

End-to-end flow when content is published/updated in Strapi:

1. Strapi's Document Service middleware (`backend/src/middlewares/cacheInvalidation.ts`)
   matches the mutated content type against the registry, resolves the entity's slug
   and (for article/podcast) its author/category relation slugs, and enqueues an
   `InvalidationEvent` on a debounced, durable queue.
2. The queue POSTs the event to `POST /api/invalidate` with a shared secret.
3. `computeRevalidation()` (`src/lib/cache/computeRevalidation.ts`) turns the event into
   an exact set of tags/pages/paths, using the registry's cascade tags plus precise
   per-relation tags (e.g. only the specific author/category list pages the entity
   belongs to, not every list).
4. `handleInvalidation()` calls `revalidateTag()`/`revalidatePath()` for those, and
   notifies the RSS feed registry so it can schedule a debounced feed rebuild.

**Detail pages are never expired by route pattern.** `/artikel/[slug]`,
`/podcasts/[slug]`, `/kategorien/[slug]`, and `/team/[slug]` are ISR pages.
`revalidatePath('/artikel/[slug]', 'page')` would hard-expire *every* cached detail
page, turning the next visit to any old page into a blocking server render against
Strapi (the source of intermittent "page does not load" errors). Instead their data
tags (`strapi:article`, `strapi:podcast`, `strapi:category`, `related-content`) are
busted with `revalidateTag(tag, 'max')`, so visitors get the cached page
(`x-nextjs-cache: STALE`) while it regenerates in the background. Only the changed
entity's own path (e.g. `/artikel/my-article`) is hard-expired, so a publish,
unpublish or delete shows up immediately.

## Client-Side Caching with SWR

The application uses [SWR](https://swr.vercel.app/) for client-side data fetching and caching. SWR provides automatic caching, request deduplication, background revalidation, and error handling.

### SWR Configuration

Global SWR configuration is defined in `src/lib/swr/config.ts`:

- **Fetcher**: Secure fetcher function that handles errors without exposing sensitive information
- **Revalidation**: Disabled on focus for search queries (prevents unnecessary requests)
- **Deduplication**: 2-second deduplication interval to prevent duplicate requests
- **Error Retry**: Automatic retry with 3 attempts and 5-second intervals

### SWR Hooks

The application provides reusable SWR hooks for common data fetching patterns:

#### `useSearchIndex()`

Fetches and caches the full search index from `/api/search-index`:

```typescript
import {useSearchIndex} from '@/src/hooks/useSearchIndex';

const {data, error, isLoading, isValidating} = useSearchIndex();
```

- **Cache Key**: `['search-index']`
- **Use Case**: Loading the full search index for client-side search operations

#### `useSearchQuery(query, debounceMs?)`

Performs search queries with automatic debouncing:

```typescript
import {useSearchQuery} from '@/src/hooks/useSearchQuery';

const {results, total, error, isLoading, isValidating} = useSearchQuery('search term', 150);
```

- **Cache Key**: `['search-index', query]` (only fetches when query length > 0)
- **Debouncing**: Default 150ms debounce to avoid excessive API calls
- **Use Case**: Search modal and other search interfaces

### SWR Benefits

1. **Automatic Caching**: Data is cached across component mounts/unmounts
2. **Request Deduplication**: Multiple components requesting the same data share one request
3. **Background Revalidation**: Automatic stale-while-revalidate pattern keeps data fresh
4. **Better Error Handling**: Built-in retry logic and error states
5. **Loading States**: Simplified loading state management
6. **Developer Experience**: Less boilerplate, more declarative code

### Migration from Manual Fetching

The search functionality has been migrated from manual `useEffect` + `fetch` patterns to SWR hooks:

- **Before**: Manual debouncing, loading states, error handling, and no caching
- **After**: Automatic debouncing, caching, deduplication, and error handling via SWR

See `src/components/SearchModal.tsx` for an example of SWR usage.

## Best Practices

### Server-Side Caching

1. **Always use content-type tags** for content pages to ensure proper invalidation
2. **Use specific tags** (e.g., `strapi:article:{slug}`) for individual items when possible
3. **Invalidate both feed and content tags** when content changes
4. **Always specify both tags and revalidate** - tags for immediate invalidation, revalidate as fallback
5. **Use cache duration constants** from `src/lib/cache/constants.ts` for consistency
6. **Prefer tag-based invalidation** over time-based expiration for immediate updates
7. **Use traditional Next.js fetch options** (`next: { tags, revalidate }`), not the 'use cache' directive

### Client-Side Caching (SWR)

1. **Use SWR hooks** for all client-side data fetching
2. **Leverage automatic caching** - don't manually cache data that SWR can handle
3. **Use conditional fetching** - set SWR key to `null` when data shouldn't be fetched
4. **Configure revalidation appropriately** - disable `revalidateOnFocus` for search/input fields
5. **Handle errors securely** - ensure error messages don't expose sensitive information
6. **Use debouncing** for user input - implement debouncing in hooks, not components

