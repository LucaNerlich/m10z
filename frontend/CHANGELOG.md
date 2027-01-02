# Changelog

All notable changes to this project will be documented in this file.

## [1.20.7] - 2027-01-02

### Fixed
- Production images include `curl` so Coolify healthchecks succeed.

### Changed
- Production builds now use a multi-stage Dockerfile with standalone Next.js output.
- Detail pages render on demand through ISR instead of being prerendered at build time, and `pnpm build` no longer runs tests, cutting Coolify deploy time.

## [1.20.6] - 2027-01-02

### Changed
- Mermaid diagrams now render with Pele, a smaller and faster SVG renderer.

## [1.20.5] - 2027-01-01

### Fixed
- Detail-page full-bleed hero images are now capped at 960px wide while keeping their 16:9 ratio, so titles stay visible on laptop screens.

### Changed
- Bento side cards now show up to eight lines of description instead of being limited to two.

## [1.20.4] - 2027-01-01

### Added
- Added the December 2026 M12G lineup.

### Changed
- Bento side cards now show a two-line description.

## [1.20.3] - 2027-01-01

### Fixed
- Homepage bento and masonry cards now fill their 1:1 and 16:9 media slots without stretching, and long headlines and descriptions clamp cleanly instead of overlapping or clipping.

### Changed
- Homepage cards now share the site card styles and spacing roles, with consistent hover/focus feedback and compact variants for dense tiles.

## [1.20.2] - 2027-01-01

### Fixed
- Homepage cards now use only the 1:1 cover and 16:9 banner images, avoiding extra cropping from custom aspect ratios.

## [1.20.1] - 2027-01-01

### Fixed
- Headlines across pages and cards use balanced text wrapping, and shared card and statistik list titles no longer clip after two lines.

## [1.20.0] - 2027-01-01

### Added
- The homepage now leads with a bento grid for the four newest pieces and continues with a mixed masonry of 1x1, 2x1, 1x2 and 2x2 cards.
- Homepage pages load 20 items instead of 10, with a five-column masonry on desktop (four at 1024 px, three at 768 px); cards pick their footprint from description length.

### Fixed
- Homepage headlines are no longer truncated, and article/podcast detail banners are full-bleed edge to edge.

### Changed
- Refreshed the frontend design system with shared spacing, inset, border, radius, typography and motion tokens, semantic danger colours across themes, consistent interaction states, and reduced-motion support.
- Updated dependencies (serialize-javascript, tsx).

## [1.19.3] - 2026-12-29

### Fixed
- `/changelog.md` stays available alongside `/changelog`, and the reading-time fallback ignores longer and unclosed fenced code blocks.

### Changed
- Reduced frontend duplication across Strapi reads, RSS feeds, detail/list pages, CSS, Wichteln state, theme/font preferences, header shortcuts, shared-contract sync, and tests; feed goldens now run as Vitest snapshots and feed ETag values change once while XML stays byte-identical.
- Refreshed the statistik snapshot.

## [1.19.2] - 2026-12-25

### Changed
- Updated dependencies (Next.js 16.5.3, TypeScript 7.1.2, @types/node 26.6.12).

## [1.19.1] - 2026-12-23

### Fixed
- M12G month parsing rejects duplicate or empty game names, and the November 2026 list no longer hand-writes the title-defender suffix or carries wrong vote counts.
- Excerpts and JSON-LD keep inline code, fenced code blocks, literal operators, and nested or escaped link destinations intact.
- Out-of-range home and author list pages return 404 instead of streaming a 200 empty-page panel.
- Same-origin image fallbacks reject protocol-relative, backslash, and control-character URLs.
- Podcast download tracking ignores suffix Range probes such as `bytes=-500`.
- Wichteln validates hydrated profile URLs, persists migrated participant ids, and re-reads stored state before mutating, so cross-tab changes survive.
- Theme and font preferences wait for hydration before applying, and external stored changes clear the local override.
- Strapi requests retry wrapped undici timeout and DNS failures and classify them as connection errors.
- Empty or whitespace `STRAPI_URL`/`NEXT_PUBLIC_DOMAIN` values fall back to their defaults, and the CSP follows `NEXT_PUBLIC_UMAMI_URL` and `PODCAST_DOWNLOAD_ALLOWED_HOSTS`.
- Media enrichment is idempotent for authored alt/title fallbacks, cached single-type reads share one cache entry, and unused audio-feed timing plumbing is gone.
- Discarded MCP response bodies are cancelled before throwing.

### Changed
- Updated dependencies (Next.js 16.5.1, Mermaid 12.4.1, undici 8.14.1, and related packages).
- Refreshed the media index and statistik snapshot and finalized the November 2026 M12G list.
- Simplified shared tooling: one reusable snapshot-refresh workflow, canonical contract-sync guard, derived load-test endpoint counters, fixed `.editorconfig` globs, and removed the unused root manifest/lockfile.

## [1.19.0] - 2026-12-03

### Fixed
- Search results and selection follow the current query: results clear during the debounce and a new query resets the highlight even when the match count is unchanged.
- Preview visits are dropped at the analytics tracker, including on a document that first loads `/preview`, and the recorder is torn down on the reload.
- A failing Umami upstream is remembered per operation for 30 seconds instead of retrying on every stats request.
- `/api/contentfeed` is rate-limited and capped at 50 pages, with matching `pageCount`/`hasNextPage`.
- The sitemap keeps the previous cached render when a configured CMS fails, and still builds when no CMS is configured.
- The search-index ETag includes the static page records, and a late feed-cache disk read can no longer replace a fresh feed.
- `STRAPI_URL` must be http(s); an empty value falls back to `NEXT_PUBLIC_STRAPI_URL`.
- Markdown preserves literal `C++` and spaced `==`/`^` delimiters, protects bare URLs, keeps literal `_ * ~` in excerpts, renders one `<pre>` per code block, and shows the image load-error warning again, including before hydration.
- The article table of contents is built from the rendered headings, so anchors and text always match; the client no longer bundles the markdown pipeline.
- Paginated article, podcast, author and home feeds self-canonicalize, and out-of-range list pages return 404.
- BlogPosting `dateModified` uses `updatedAt` and is never earlier than `datePublished`.
- M12G fails loudly on misnamed months and malformed game lines, ignores unrelated markdown, and drops two unused projection fields.
- Wichteln rejects incomplete assignment sets and server-renders its heading.
- The home feed skeleton matches the loaded card layout, and `/apps` cards no longer reserve an empty column.

### Changed
- Removed the generated OG image routes, which the explicit cover/logo metadata already shadowed.
- Removed the unused `github-slugger` dependency and the unreferenced Poppins-Bold TTF.
- One pnpm build allowlist; `jean.json` points at the frontend workspace.

### Removed
- `/llms.txt` is gone. The endpoint walked four paginated collections per uncached request and its `force-dynamic` directive bypassed the fetch cache; the sitemap and feeds remain.

## [1.18.2] - 2026-11-27

### Fixed
- Feed content keeps working anchors: feed Markdown now emits heading IDs, and enclosures carry the real MIME type and byte length.
- Preview pages are excluded from analytics and session replay, and the preview token is bound to the version being previewed.
- `/team` refresh after article, podcast, author and category edits, and author pages no longer keep stale category names.
- Podcast download counts are rate-limited per client, and HEAD probes no longer count as downloads.
- Search no longer fails when the length cap lands inside an emoji.
- The header menu keeps focus on the control clicked outside it, and its accessible name no longer contradicts an open menu.
- `mailto:` and `tel:` links open in the same tab; `tel:` links render again.
- Wichteln rejects duplicate participant names on hydration and asks before an edit discards a finished draw.
- `/llms.txt` uses the fetch cache again (redundant `force-dynamic` removed).
- The snapshot generators refuse to overwrite the committed media index or statistik snapshot with an empty result.

### Changed
- Removed unused `AuthorList`/`CategoryList` options, unified the theme picker with stored-value validation, and removed a write-only localStorage mirror.
- Removed the redundant Spiele pro Monat card from the M12G dashboard.
- Updated dependencies (Next.js 16.4.5, undici 8.12.4, vitest 5).
- Refreshed the media index and statistik snapshot; finalized October 2026 content.

## [1.18.1] - 2026-11-12

### Added
- October 2026 M12G games, with the September 2026 list finalized and ranked.

### Fixed
- The search dialog keeps showing "Suchen ..." while a new query is debouncing instead of surfacing an error from the previous query.
- The podcast player falls back to native audio if the CDN script loads without the player global, instead of leaving an invisible player area.

## [1.18.0] - 2026-10-24

### Added
- Homepage cards show the banner artwork on phones and tablets (up to 1080 px) and the square cover on desktop, so neither slot crops the other format.
- Pages declare a pnpm 10 engine alongside Node and npm.

### Changed
- Node.js 24 or newer is required (previously 22); CI, mise and the workspace engines pin the same version.
- Dependencies are updated (Next.js 16.4.2, React 19.3.1, undici 8.12.3).

## [1.17.4] - 2026-10-21

### Fixed
- Generated Open Graph images render again instead of returning 502: the bundled font was a format the image renderer cannot parse and is now shipped as TrueType.
- Podcast episodes whose slug contains an underscore can be downloaded again; their enclosure URL returned 404 while the episode page worked.
- RSS enclosures declare the real byte length (the KB→bytes conversion used 1024 where Strapi stores decimal kilobytes).
- Episodes advertise artwork of at least 1400 px to Apple Podcasts instead of the 750 px card variant.
- Pages declare `og:locale` as `de_DE`, which strict link-preview consumers understand.
- The table of contents keeps the current section highlighted on short sections instead of jumping to the next one.
- Selecting text in the search dialog and releasing on the backdrop no longer closes it, and a right-click no longer dismisses it.
- The stored theme and font are applied before first paint, removing the flash on cold loads.
- Legal pages, the about page and the feeds are no longer cached with their error fallback for an hour after a brief CMS outage.
- Wichteln warns when the browser cannot save the list instead of losing it silently on reload.
- Editing an author no longer drops every team page from the cache, and deleting a category makes its page 404 immediately.
- Sitemap and llms.txt paging keeps a stable order, so a publish during a rebuild cannot drop or repeat a URL.
- Custom Markdown syntax (`==`, `++`, `^`, `~`) no longer rewrites link destinations, attribute values or inline code samples.
- Markdown images resolve their CMS URL before hydration, so a relative image no longer 404s or causes a hydration mismatch.
- Mermaid diagrams keep their natural size in the lightbox instead of rendering at a default width.
- The apps pages carry their own title, canonical URL and link preview, including `/apps/wichteln`.
- M12G game pages return a 404 for an unknown slug instead of metadata pointing at the index.
- Removed unreachable render branches and an unused layout API (no visible change).

## [1.17.3] - 2026-10-21

### Fixed
- Mermaid diagrams recover from a temporary render error instead of staying broken.
- The menu shortcut is ignored while typing in an editable field.
- Search results are cleared when the query drops below the minimum length.
- Every table-of-contents entry resolves to its own heading, including repeated text.
- Shared card images request a rendered-size `sizes`, so high-DPR screens no longer fetch up to twice the pixels a card renders.

## [1.17.2] - 2026-10-20

### Fixed
- The Wichteln organizer keeps participants and assignments when another tab writes them, instead of overwriting the newer list.
- Author overview pages keep the article section and its retry message when the paginated fetch fails; the 404 and About pages render a single brand and a single content container at the list width.
- The sitemap lists every M12G game page plus the apps and changelog routes.
- The merged content feed bounds its page window, stops over-fetching page 1, and drops an item repeated by a shifting parallel page.
- The table of contents follows CommonMark heading rules, and repeated heading text resolves to its own anchor.
- Mermaid diagrams recover when a failing chart is replaced by a valid one, and the hidden render target stays out of the lightbox.
- Page metadata keeps the feed alternates and `twitter:site` on list, detail and author-section pages.
- M12G games whose names normalize to the same slug get distinct URLs, including the win-streak card.
- Umami statistics are no longer cached as zeros after a partial upstream failure, and unread response bodies are released.
- The search index rejects hrefs the URL parser would resolve off-site, such as backslash or control-character variants.
- The Podlove player omits the duration when an episode has none instead of showing 0:00.

### Changed
- Cache invalidation also covers single-type create/delete and admin clones.

## [1.17.1] - 2026-10-20

### Fixed
- Production builds run the test suite with `NODE_ENV=test`, so a jsdom suite that imports a server-only module no longer fails in Docker with `No such built-in module: node:`.

## [1.17.0] - 2026-10-20

### Added
- Inline images in article and podcast text use the Media Library's precomputed blur placeholder, so they fade in like cover images. The committed `media-index.json` now also stores each image's `blurhash`; the generator merges it from the upload content API while keeping alt text and captions from the MCP listing.

### Fixed
- Feeds stay complete and correctly ordered: the merged feed pages past the 100-item per-type window, parallel page fetches no longer duplicate items, and an unparseable date no longer renders as `Invalid Date`.
- Feed entries render through the site's Markdown pipeline, and relative links resolve against the public site.
- The static share image declares its real dimensions, and JSON-LD omits `duration` when the CMS has no value.
- Reading-time estimation ignores `~`-fenced code, Fancybox captions are sanitized before they reach `innerHTML`, and Markdown links or images with a non-HTTP scheme (such as `javascript:`) are dropped instead of being rewritten onto the CMS origin.
- Category pages keep serving cached content between publishes instead of hard-expiring on every publish, and the reach page no longer carries an inert revalidation.
- Search caps input at the server's query limit, and the load test stays under the app's rate limiter.
- A blocked image host is reported as a blocked host instead of a failed load, and the runtime host gate agrees with the image optimizer.
- Privileged Strapi reads fail loudly when the API token is missing, and upstream failures no longer surface as 404s.
- List fetches populate their authors, the About description is derived with the shared excerpt helper, and a failed author fetch keeps the podcast section.
- The site-wide JSON-LD is rendered by the server with a native `<script>` tag.
- Client storage keeps unsynced writes across tab focus and guards property access in the font picker, the stored font is applied before first paint, and reach-page title lookups are guarded against `__proto__` slugs.
- HEAD requests are no longer counted as podcast downloads.

### Changed
- Internal cleanups: the unused `cacheTtlSeconds` is gone from stats payloads, the duplicated search-index error mapping is collapsed, `SearchRecordType` is derived from `SEARCH_RECORD_TYPES`, the media index's atomic snapshot write is shared between both generators, and feed builds skip unused population and author-triggered rebuilds.

## [1.16.2] - 2026-10-19

### Fixed
- Client storage reads prefer the in-memory store over `localStorage`, so stale values are no longer returned.
- The category, team, and monthly-statistics list pages serve the last good content with a notice during a CMS outage.
- A missing category renders the 404 page instead of a logged fetch error.
- Category cards take the blurhash from the image they actually render.
- The image optimizer's remote patterns include configured subdomains, matching the runtime host gate.
- Markdown code-fence detection tracks the opening fence character, so fences closed with a different character are handled correctly.
- Host checks for robots/noindex split `x-forwarded-host` correctly, including comma-separated proxy chains.
- Homepage cards render a single image instead of a cover plus hidden banner.
- JSON-LD is emitted with a native `<script>` tag instead of `next/script`.
- Short dates only shift whole-hour 22:00–23:59 UTC timestamps, so other times keep their intended date.
- The audio feed converts its footer once per build.
- Non-OK Strapi responses have their body cancelled before the error is thrown, keeping connections reusable.

### Changed
- Internal refactors and dead-code removal (static-page search links, component props, `ContentImage`, author statistics input, feed-cache seams, shared contract alias).

## [1.16.1] - 2026-10-18

### Fixed
- Preview pages work again: the IP lookup crashed on Next's readonly headers, so every preview request answered "Service unavailable"; draft previews now fetch through the privileged API token and show the edited draft instead of the stale published version.
- Feed builds stay inside their item cap, no longer fail on a single unparseable date, and can no longer start a second concurrent build; podcast feeds omit `itunes:duration` when no duration is known, and the article enclosure advertises the real byte size.
- Search no longer reports "no results" before a request is issued, the status message matches the actual fetch minimum, the full-index endpoint is rate-limited, and thumbnails respect the image allowlist.
- During a CMS outage, the category, author, list, and month pages serve the last good content with a dedicated notice instead of an error.
- Markdown: heading anchors use GitHub-compatible slugs, custom transforms no longer rewrite inline code, and footnote and anchor metadata survives sanitizing.
- Wichteln rejects impossible pairings on hydration; the body stays locked while any overlay is open; images retry when their source changes after a failure; superseded Mermaid renders are discarded.
- Hardening: the preview rate limit keys on the proxy-appended IP, robots noindex detection matches host labels, a leading slash no longer implies an internal link, Do Not Track is honored for server-side download events, the download-dedup map is capped, and Umami event names/values are capped and no longer cached on soft failure.
- `/feeds`, `/impressum`, `/datenschutz`, `/ueber-uns`, and `/m12g` fall through to the root error boundary again.
- Accessibility: the header disclosure no longer claims a menu role.

### Changed
- Performance: the author-list formatter is hoisted and the reading-time cache no longer retains article bodies.
- Dependency upgrades (Next 16.4, Mermaid 12).
- Internal refactors, dead-code removal, and additional tests across the feed, search, caching, markdown, and tooling layers.

## [1.16.0] - 2026-10-12

### Added
- Images embedded in article and podcast text now render with the alt text and caption authored in the CMS Media Library instead of the raw filename. A committed `media-index.json` snapshot (refreshed weekly by CI, or locally with `pnpm media:index`) maps media URLs to their metadata and is applied while rendering Markdown.

## [1.15.0] - 2026-10-11

### Added
- Per-article and per-podcast Umami breakdowns on the Statistik pages.
- `/statistik/reichweite`: detailed Umami rankings for articles and podcasts across 7 days, 30 days, and 6 months (linked from the Statistik overview panels).

### Changed
- Dependency upgrades.

### Fixed
- Article table-of-contents indentation now matches the rendered heading levels: `#` and `##` headings are flush and `###` headings are indented.
- React-Markdown's internal `node` prop is no longer rendered as a stray `node="[object Object]"` attribute on headings, links, and code.
- Statistik: article bars no longer duplicate when switching the Zeitraum filter, and the Artikel panel now hints when the data is likely hidden by an adblocker.

## [1.14.0] - 2026-10-09

### Added
- Public `/statistik` dashboard with publication counts, heatmaps, growth charts, and category/author breakdowns, driven by a committed content snapshot (refreshed weekly via CI).
- Live Umami traffic on `/statistik`: site-wide visitors/visits/pageviews, article pageviews on `/artikel`, and podcast downloads from the `podcast-download` event (soft-fails when Umami is unavailable).
- Strapi admin “Umami-Statistiken” widget for website views and podcast-download breakdowns.
- `/kategorien` now splits categories into active and archived sections.
- September 2026 M12G draft from the forum poll.

### Changed
- Sitewide `corner-shape` squircle styling and larger border radii.
- Reading and listening time display aligned across content cards and detail pages.
- Upgraded TypeScript to 7 (and related frontend tooling); continued Strapi and dependency upgrades on the CMS side.

### Fixed
- Stale-chunk recovery after deploys now actually reloads instead of stranding the tab on an error UI.
- Client navigations to slug pages no longer get stuck; transient Strapi errors are no longer cached as 404s.
- Statistik stats-bar tone accents no longer eat or merge with the container border on wrapped mobile rows.
- Homepage cache invalidation on publish; Mermaid diagrams open in the Fancybox lightbox again.
- Word-count cron no longer republishes live content; duration/word count recalculate correctly when duplicating articles/podcasts.
- Security audit findings resolved across frontend and backend.

## [1.13.1] - 2026-08-17

### Fixed
- The image optimizer no longer rejects a local Strapi origin in production-like ('next start') setups, while still keeping Next's private-IP blocking enabled for real deployments with a public `STRAPI_URL`.
- Podcast download tracking no longer double-counts plays, and Umami's Do-Not-Track setting is now respected.
- Wichteln: duplicate participant names, shuffle randomness, and per-participant export are now handled correctly.
- Several page-level correctness fixes: timezone handling, table-of-contents anchors, domain fallback, empty states, and CMS outage handling.
- Search payload correctness, link/href validation, and search-modal focus management.
- Client-side UX fixes: scroll restoration, cross-tab theme sync, the search keyboard shortcut, and a theme-switching crash.
- Hardened the markdown pipeline against protocol-relative links and malformed code fences, and tightened the sanitize schema and Mermaid diagram handling.
- RSS feed fixes: XML validity, URL resolution, refresh race conditions, and rate-limit responses.
- Strapi list fetches now respect the backend's REST `maxLimit`, and the slug index is cached.
- Hardened rate limiting, authentication ordering, and image optimizer configuration.
- The about-page feed is now included in cache invalidation.

### Changed
- Upgraded Next.js to 16.3.1.
- Prepared the July 2026 M12G post.

## [1.13.0] - 2026-08-07

### Added
- Cache invalidation now targets the specific content that changed — including which authors/categories an article or podcast belongs to — instead of broadly invalidating whole content-type lists on every publish.

### Changed
- Replaced the per-target `/api/{target}/invalidate` routes with a single `POST /api/invalidate` endpoint.
- Unified the article and podcast preview routes into one, and folded author/category data fetching into the same shared pattern already used for articles/podcasts.

### Fixed
- The article preview route now shows an error page instead of a misleading "not found" when Strapi is briefly unreachable (matching existing podcast preview behavior).
- Invalidation requests with malformed data are now rejected with a clean error instead of risking a server error.

## [1.12.0] - 2026-07-26

### Added
- A new `/apps` section with a `/apps/wichteln` game for organizing Steam Wichtel (secret santa) rounds, including participant management, shuffle/assignment, localStorage persistence, and Markdown export.
- The YouTube section on article pages now shows a "YouTube-Videos" heading.

### Fixed
- Podcast download-tracking URLs (RSS `<enclosure>` URLs and the on-site audio player) now carry a fake `.mp3` extension (e.g. `/api/podcast-download/some-slug.mp3`), since Apple Podcasts and other podcatchers sniff the `<enclosure>` URL for a recognizable audio-file extension and reject or mishandle URLs that don't look like audio files. The API route strips the suffix before slug validation, and the redirect target and RSS `<guid>` are unaffected.
- Several semantic HTML and accessibility issues found via an MDN Web Docs audit, across the homepage, footer, changelog, article/podcast list pages, category/team pages, and the M12G components (proper headings, `<nav>`/`<dl>` usage, `Link` instead of raw `<a>`, and visually-hidden "opens in new window" indicators on external links).

### Changed
- Upgraded dependencies (including Strapi and the frontend `.npmrc` config).
- Prepared the June 2026 M12G post.

## [1.11.0] - 2026-07-01

### Added
- Podcast episodes now play through the Podlove Web Player instead of the native audio element, including episode cover art and a German-localized download file title.
- M12G: the longest win streak now appears directly in the top stats bar, which was restyled as a connected, mobile-friendly strip.

### Fixed
- The Podlove player now collapses by default and releases its reserved height, and falls back gracefully if the player fails to load (with an http CDN allowance in the CSP).

### Changed
- M12G stats no longer show the redundant "nominiert" count — the win count is surfaced instead (including a new leaderboard win badge), and the month's slogan is now visually separated on the month card.
- Prepared the June 2026 M12G post.
- Upgraded dependencies, including undici 8.5.0 and Strapi.

## [1.10.3] - 2026-06-20

### Fixed
- Podcast download tracking now sends a non-bot User-Agent to Umami, so RSS/podcatcher downloads and on-site plays are recorded again — the previous "stable analytics" User-Agent was itself filtered as bot traffic. Downloads now also carry the originating app for per-app breakdowns.
- Preview secret validation is now rate-limited.
- Feed cache warmup errors are now logged instead of swallowed.
- External links in RSS feed HTML now include `rel="noopener"`.

### Changed
- Upgraded Strapi and related dependencies.
- Finalized the May 2026 post and updated the game list with rankings.

## [1.10.2] - 2026-06-09

### Fixed
- RSS podcast download tracking now uses a stable server-side analytics user agent so podcatcher downloads are not silently filtered as bot traffic.

### Changed
- Updated frontend and backend dependency patch versions.

## [1.10.1] - 2026-06-05

### Changed
- Category tags and homepage meta tags use regular font weight instead of bold.

### Fixed
- Committed shared contract copies so frontend-only Docker builds do not depend on the repo-root `shared/` folder at image build time.

## [1.10.0] - 2026-06-05

### Added
- Shared cross-repo invalidation manifest with a synced local copy on predev, prebuild, and pretest.
- Search index module (`searchIndexService`) for load, validation, Fuse caching, and static-page augmentation; the API route is now a thin HTTP adapter.
- Slug-page metadata builder (`buildContentSlugMetadata`) shared by article, podcast, category, and author routes.
- Category page loader (`fetchCategoryPageData`) with parallel batched article and podcast hydration.
- Feed registry owning RSS disk cache, schedulers, and invalidation side effects.

### Changed
- Content access reads consolidated into `contentAccess.ts`; `fetchJson` and `reads` remain as deprecated shims.
- Cache invalidation taxonomy derives target names from the shared manifest.

## [1.9.0] - 2026-06-05

### Added
- Public CMS import surface at `src/lib/strapi/` for content types, media helpers, cache tags, and the unified Strapi read interface.

### Changed
- CMS types and media helpers are imported from `strapi/` instead of the RSS folder, so UI, JSON-LD, and feeds share one namespace.
- All Strapi HTTP reads (pages, sitemap, feeds) go through one Content access read interface; endpoint vs `/api/` path shape and privileged auth are handled internally.
- Cache invalidation tag sets are defined next to fetch-surface tag builders so read and purge sides cannot drift.
- RSS feed assembly (fetch → XML → ETag) lives in dedicated build modules; route handlers only wire HTTP caching.
- M12G Archive loading uses an explicit filesystem MonthSource adapter in production — same reader-facing data, swappable in tests.
- Strapi media URLs and markdown image URLs share one base-URL resolver.

## [1.8.0] - 2026-06-05

### Changed
- M12G: the request-cached archive is now the single aggregation hub — title-defender marking and the overview view-model (stats, streaks, newest-first months) are derived once behind the archive instead of being recomposed in the page. No change to what's displayed.
- Collapsed the parallel article/podcast Strapi fetchers behind one content-type descriptor, so batching, cache-tagging, and pagination are defined once. Same data and cache behaviour.
- Cache tags are now built from one shared module used by both the data fetchers (read) and the invalidation taxonomy (write), so a tag can no longer drift between where it is set and where it is purged.
- The Strapi transport now owns the privileged-read token and base-URL resolution; the feeds and search index request a "privileged" read instead of wiring the token themselves.
- The RSS and audio feed handlers now share one feed-definition module (site URL, channel query, list-query builder, fetch orchestration, ETag), removing the duplicated wiring between them.

### Removed
- Unused content-list fetchers, feed populate presets, and feed-route helpers.

### Fixed
- Production Content-Security-Policy now includes the configured Strapi origin in `connect-src`, so service workers (e.g. Umami session replay) and `fetch()` can load podcast audio and other Strapi uploads; previously only `media-src` allowed them.

## [1.7.4] - 2026-06-05

### Added
- Expanded the Vitest suite to 486 tests, covering the new M12G archive pipeline, the unified Strapi transport (auth, retries, timeout, cache directives), paginated feed fetching, published-slug pagination, content-fetch helpers, and the cache-invalidation endpoint.

### Changed
- Refactored the M12G data layer behind a single request-cached archive: the months are loaded, sorted, and aggregated once per request instead of repeatedly per page, and a game's appearance timeline is now derived from its history rather than re-scanning every month. No change to what's displayed.
- Unified all Strapi data fetching behind one transport seam with shared timeout, single-retry, and cache-tag handling; behaviour and auth (content unauthenticated, feeds/search tokened) are unchanged.
- Updated `dompurify` to 3.4.7.

### Fixed
- Reserve the scrollbar gutter page-wide so the layout no longer shifts horizontally when navigating between pages with and without a vertical scrollbar.

## [1.7.3] - 2026-06-02

### Added
- May 2026 M12G (Mindestens 12 Gamevorschläge) article placeholder with curated game list.

### Changed
- `articleBody` is now included in the `BlogPosting` JSON-LD on article pages: article content is stripped of Markdown syntax and embedded as plain text (capped at 10 000 characters), giving search engines direct access to the article body.
- Removed the `potentialAction` / `SearchAction` block from the site-wide `WebSite` schema — it was pointing to a JSON API endpoint rather than a user-facing search page, which would have caused Google's Sitelinks Search Box to malfunction.

## [1.7.2] - 2026-05-29

### Added
- Expanded the Vitest suite to cover the RSS feed pipeline (XML escaping, Strapi media normalization, Markdown→HTML sanitization/XSS, article feed, feed-route helpers), Strapi query builders, metadata helpers (excerpt, keywords, Open Graph image), Markdown preprocessing and heading extraction, JSON-LD generators, analytics event IDs, image URL/hostname allow-listing, client-IP parsing, and relative date formatting. The suite now runs 436 tests across 38 files as part of `pnpm run build`.
- Cross-package contract test pinning the cache-invalidation target list to the Strapi backend's, so the frontend taxonomy and backend targets can no longer drift silently.

## [1.7.1] - 2026-05-28

### Added
- The on-site audio player on podcast detail pages now routes through the same download-tracking endpoint as the RSS feed, so plays started on the website are recorded as `podcast-download` Umami events too (when `FEED_AUDIO_TRACKING_ENABLED` is enabled).

### Changed
- Podcast download counting now ignores seek/continuation range requests so a single play or download counts once; with tracking enabled the on-site player uses `preload="none"` so the event fires when playback starts rather than on every page load.

## [1.7.0] - 2026-05-28

### Added
- Podcast RSS download tracking: when enabled, each episode's `<enclosure>` URL points at an on-domain endpoint that records a custom Umami `podcast-download` event (episode slug and title) before redirecting to the audio file, so downloads initiated by podcatcher apps can finally be measured. Off by default; toggle with the `FEED_AUDIO_TRACKING_ENABLED` environment variable. Episode GUIDs stay identical whether tracking is on or off, so existing subscribers are unaffected.

### Changed
- Build/dependency tooling: pinned pnpm to v10 and removed redundant `ignore-scripts` settings from `.npmrc`.

## [1.6.0] - 2026-05-16

### Added
- Per-game detail pages at `/m12g/spiele/[slug]`: each nominated game now has its own shareable page with stats (nominations, wins, total votes) and a per-month timeline showing votes earned and which months it won. All 56 pages are prerendered at build time; unknown slugs return 404.
- Streaks card on `/m12g`: highlights the longest consecutive-month nomination streak and the longest consecutive-month win streak, with deep links to the streak holder's detail page.
- Open Graph image for `/m12g`: dynamic share card showing the all-time top-3 leaderboard.

### Changed
- Game names in the leaderboard and game index now link to the internal detail pages; the external store link is preserved as a small `↗` affordance next to each name.

## [1.5.7] - 2026-05-16

### Added
- Vitest test suite for pure utility modules — m12g pipeline (parser, game-history aggregate, stats projections, title-defender derivation), formatters, validators, security helpers (slug validation, secret comparison, rate limit). 18 test files / 215 tests, runs in ~150ms. `pnpm test` (watch) and `pnpm test:run` (one-shot) scripts.

### Changed
- `pnpm run build` now runs `vitest run` before `next build`, so failing tests block the build and regressions in pure-logic modules are caught at build time.

### Fixed
- `formatMonthCompact` no longer throws `RangeError` on invalid month-id input; falls back to the input string, matching `formatMonthLong` and `formatMonthShort` behaviour.

## [1.5.6] - 2026-05-16

### Changed
- Refactored the M12G data pipeline: markdown parsing is split from filesystem loading, a new Game-history aggregate powers both the leaderboard and the alphabetical game index, and title-defender derivation is now a pure projection (no in-place mutation). No behaviour changes for valid month files.

### Fixed
- M12G month files with missing required frontmatter (`forum`, `title`, `finalized`) or malformed list items now fail loud with the file name in the error, instead of silently dropping the month from the overview.

## [1.5.5] - 2026-05-16

### Changed
- Added `.npmrc` with supply-chain security settings: 7-day package quarantine, blocked exotic subdependency specifiers, and disabled lifecycle scripts
- Updated April 2026 m12g list content

## [1.5.4] - 2026-05-11

### Fixed
- Docker production build no longer fails on `/changelog` prerender with `ENOENT: /app/public/changelog.md`: the root and `frontend/` `.dockerignore` files excluded all `*.md` from the build context, so `CHANGELOG.md` was missing inside the container and `scripts/copy-changelog.mjs` had nothing to copy; both files now whitelist `CHANGELOG.md` with `!CHANGELOG.md`, and the script exits with a clear error (instead of warning and continuing) when the source file is missing, so this kind of misconfiguration fails fast and visibly

## [1.5.3] - 2026-05-11

### Changed
- Simplified the `/changelog` implementation: a new `scripts/copy-changelog.mjs` prebuild step copies `CHANGELOG.md` to `public/changelog.md`, and the page reads it directly via `fs.readFileSync`; replaces the previous generated TypeScript module approach. As a bonus, the raw markdown is now also available at `/changelog.md`

### Fixed
- Silenced a pre-existing Turbopack "Encountered unexpected file in NFT list" build warning originating from `src/lib/rss/feedCache.ts` runtime cache writes; the documented `/*turbopackIgnore: true*/` magic comment is a no-op for `fs.*` / `path.join` (it only applies to dynamic imports/requires), so the warning is suppressed via the new `turbopack.ignoreIssue` config in `next.config.ts`

## [1.5.2] - 2026-05-11

### Fixed
- `/changelog` page now shows content: replaced the fragile build-time `process.cwd()` + env-var approach with a `scripts/generate-changelog.mjs` prebuild script that uses `import.meta.dirname` (always relative to the script file, never to the working directory) to read `CHANGELOG.md` and write its content into `src/generated/changelog-content.ts`; the page imports this TypeScript constant directly, so the content is resolved at compile time regardless of where the CI/CD runner executes from

## [1.5.1] - 2026-05-11

### Fixed
- `/changelog` page now builds reliably in all CI/CD environments: `CHANGELOG.md` is read in `next.config.ts` where `process.cwd()` is guaranteed to be the project root, then injected as a build-time environment variable (`BUILD_CHANGELOG_CONTENT`) — eliminating runtime filesystem access and the path ambiguity that broke cloud builds

## [1.5.0] - 2026-05-10

### Added
- Version number in the site footer (next to the font and theme pickers) linking to a new `/changelog` page that renders this CHANGELOG; the footer label and the page's metadata both read from `package.json` so future releases update both automatically

### Fixed
- `/changelog` loads `CHANGELOG.md` reliably in CI and cloud deploys: `getChangelogMarkdown()` checks both the app root and `frontend/CHANGELOG.md` when `process.cwd()` is the monorepo root, and `outputFileTracingIncludes` in `next.config.ts` forces the file into the traced server output so Turbopack/serverless bundles no longer omit it

## [1.4.0] - 2026-05-10

### Added
- Per-page Twitter Card metadata on all static and list routes (`/`, `/artikel`, `/podcasts`, `/kategorien`, `/team`, `/datenschutz`, `/impressum`, `/feeds`, `/m12g`, `/m12g/spiele`, `/ueber-uns`); previously these routes inherited the root default and rendered with the wrong title in social shares
- `articleSection`, `keywords`, `wordCount`, and `inLanguage` fields on `BlogPosting` JSON-LD; `keywords`, `inLanguage`, and a `partOfSeries.image` on `PodcastEpisode` JSON-LD
- `inLanguage` and `isPartOf` (WebSite reference) on `CollectionPage` (category) and `ProfilePage` (author) JSON-LD; `worksFor` (Organization reference) on author `Person` JSON-LD
- Description fallback for article and podcast detail pages: when the CMS `description` is empty, a 155-character excerpt is now derived from the article body or podcast shownotes for both the `<meta name="description">` tag and the JSON-LD, eliminating duplicate meta descriptions across articles
- Alt text on the static `/images/m10z.jpg` Open Graph image for every static and list route

### Changed
- Consolidated the eleven near-identical static-page metadata blocks behind a single `buildStaticListMetadata()` helper that emits the standard OpenGraph, Twitter Card, canonical URL, and alt-tagged share image in one call

## [1.3.4] - 2026-05-10

### Changed
- Centralised image URL handling behind a single `lib/image` module: the hostname allowlist, Strapi-relative URL resolution, and search-index URL normalisation now live in one place; `SearchModal`'s duplicated normaliser was collapsed onto the shared seam
- Split the Markdown component's plugin pipeline and rehype-sanitize allowlist out into `lib/markdown/plugins.ts` and the custom inline-syntax pre-processor (`==mark==`, `++ins++`, `^sup^`, `~sub~`) into `lib/markdown/preprocess.ts` so the security-relevant allowlist is auditable in one file
- Extracted the article and audio feed handlers' shared paginated-fetch and feed-single-config logic into `lib/rss/feedFetcher.ts`; both handlers slimmed (article 140 → 90 lines, audio 360 → 311 lines) while preserving their content-specific concerns intact
- Replaced the 16 inline `qs.stringify` call sites in `lib/strapiContent.ts` with three intent-shaped query builders (`buildBySlugQuery`, `buildBySlugsQuery`, `buildListQuery`) and named populate presets in `lib/strapi-queries`; the file shrank from 1,214 to 787 lines and each fetcher is now 5–15 lines of intent
- Tightened the cache-invalidation taxonomy: the frontend `InvalidationTarget` type now derives from `INVALIDATION_TAXONOMY` keys, the backend collapses its separate publish/update target maps into one declarative `UID_TO_TARGETS` config, and a documented cross-wire contract is now present in both files
- Added a `pnpm run snapshot:feeds` script that locks the public `/rss.xml` and `/audiofeed.xml` XML byte-output to a golden fixture; runs after refactors as a regression guard
- Upgraded backend dependencies (Strapi-side) and minor frontend dependency bumps
- Updated team page description copy

## [1.3.3] - 2026-05-06

### Fixed
- RSS and audio feed requests no longer block on synchronous Strapi rebuilds — the request path always serves the cached XML from disk or memory; the background scheduler is the sole refresh path under normal operation. Prevents the request-pile-up failure mode that previously crashed the site under load.

### Changed
- Consolidated the article and audio feed route handlers into a shared `feedCache` module that owns disk I/O, scheduling, ETag/304, rate limiting, and fallback responses; the per-feed handlers now only supply Strapi fetch and XML generation specifics

## [1.3.2] - 2026-05-06

### Added
- April 2026 M12G dataset draft

### Changed
- Upgraded Next.js (16.2.3 → 16.2.4), undici, dompurify, and @fancyapps/ui
- Cache invalidation endpoints now accept either `FEED_INVALIDATION_TOKEN` or `LEGAL_INVALIDATION_TOKEN` for any target
- Consolidated ten `/api/<type>/invalidate` route handlers into a single dynamic `/api/[target]/invalidate` route backed by a declarative invalidation taxonomy

## [1.3.1] - 2026-04-20

### Added
- Status page link (status.m10z.de) in the footer's Rechtliches section

## [1.3.0] - 2026-04-20

### Added
- Enabled Umami session replay by default via `recorder.js` with `data-sample-rate`, `data-mask-level`, and `data-max-duration` attributes
- Support overriding the Umami base URL via `NEXT_PUBLIC_UMAMI_URL`; session replay tunables via `NEXT_PUBLIC_UMAMI_SAMPLE_RATE`, `NEXT_PUBLIC_UMAMI_MASK_LEVEL`, and `NEXT_PUBLIC_UMAMI_MAX_DURATION`

## [1.2.3] - 2026-04-16

### Fixed
- Participation chart now shows newest months first, consistent with the Hall of Fame ordering

## [1.2.2] - 2026-04-16

### Added
- Early Access badge on M12G game cards, replacing the verbose "(Early Access)" suffix in game titles with a compact "EA" pill

## [1.2.1] - 2026-04-16

### Added
- March 2026 M12G dataset ("Early-Access-Armee vs. Full-Release-Rudel")

### Fixed
- Titelträger badge only appearing for one game when multiple previous winners were nominated again

## [1.2.0] - 2026-04-13

### Added
- `/llms.txt` route following the llmstxt.org proposal for LLM-friendly site discovery

### Changed
- Updated undici dependency (7.24.7 → 7.24.8)

## [1.1.2] - 2026-04-11

### Changed
- Added technical inline comments across 26 files in frontend and backend to improve readability and maintainability
- Documented non-obvious patterns: retry/backoff strategies, Strapi response normalization, atomic writes, timing-safe comparison, feed deduplication, focus trapping, and cache invalidation hierarchies

## [1.1.1] - 2026-04-11

### Fixed
- Feed rebuild race condition where concurrent disk writes could corrupt cached XML
- Article feed `lastBuildDate` changing on every rebuild, defeating ETag-based 304 responses
- New content taking up to 30 minutes to appear in feeds after publishing (now rebuilds within 10 seconds)
- In-memory feed cache bypassed on every request, causing unnecessary disk I/O
- Invalid `<lastBuildDate>` element inside `<item>` tags in audio feed (RSS 2.0 spec violation)
- Missing XML declaration in generated article and audio feeds
- ETag comparison not handling multi-value `If-None-Match` headers per RFC 7232
- Fallback feed XML not escaping interpolated values
- Rate limit cleanup timer preventing clean process exit

### Changed
- Feed disk writes now use atomic rename to prevent partial-file corruption on crash
- Feed invalidation uses debounced rebuild to prevent server overload during batch publishing

## [1.1.0] - 2026-04-11

### Added
- Related content sections on article and podcast detail pages
- Searchable game index page at /m12g/spiele
- Static pages included in search index
- Open Graph image generation for improved social sharing
- Scheduled publishing support for prepared entries
- SQL injection protection on user-facing inputs
- Retry logic for transient Strapi fetch failures (timeouts, connection resets)

### Fixed
- Cache invalidation now covers related-content, article-feed, and audio-feed tags
- Sitemap invalidation endpoint returning incorrect response body
- Secret verification no longer leaks token length through timing differences
- Improved error handling and logging in cache invalidation process

### Changed
- Updated dependencies (Next.js 16.2.3, React 19.2.5, undici 7.24.7)
- Refactored content structure to use root attributes instead of BaseContent component
- Removed Beta badge from M12G header
