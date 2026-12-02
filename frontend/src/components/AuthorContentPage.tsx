import {type Metadata} from 'next';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {type ReactNode} from 'react';

import {AuthorHeader} from '@/src/components/AuthorHeader';
import {AuthorNav, type AuthorSection} from '@/src/components/AuthorNav';
import {ContentGrid} from '@/src/components/ContentGrid';
import {EmptyState} from '@/src/components/EmptyState';
import {Pagination} from '@/src/components/Pagination';

import {Tag} from '@/src/components/Tag';
import {FEED_ALTERNATES_TYPES, OG_LOCALE, OG_SITE_NAME} from '@/src/lib/metadata/constants';
import {formatOpenGraphImage} from '@/src/lib/metadata/formatters';
import {parseCategoryParam, parsePageParam, type PageSearchParamsInput, type SlugParams} from '@/src/lib/params';
import {absoluteRoute, routes} from '@/src/lib/routes';
import {getOptimalMediaFormat} from '@/src/lib/strapi/media';
import {validateSlugSafe} from '@/src/lib/security/slugValidation';
import {fetchAuthorBySlug, fetchCategoryBySlug, type PaginatedResult} from '@/src/lib/strapiContent';
import styles from './AuthorContentPage.module.css';

export async function generateAuthorContentMetadata(args: {
    params: Promise<SlugParams>;
    searchParams?: PageSearchParamsInput;
    sectionLabel: 'Artikel' | 'Podcasts';
    sectionPath: 'artikel' | 'podcasts';
}): Promise<Metadata> {
    const {slug: rawSlug} = await args.params;
    const slug = validateSlugSafe(rawSlug);
    if (!slug) return {};

    const sp = await Promise.resolve(args.searchParams ?? {});
    const categorySlug = parseCategoryParam(sp);

    const author = await fetchAuthorBySlug(slug).catch((error: unknown) => {
        console.error(`generateAuthorContentMetadata: failed to fetch author "${slug}":`, error);
        return null;
    });
    if (!author) return {};

    const page = parsePageParam(sp);
    const basePath = `/team/${slug}/${args.sectionPath}`;
    const canonicalPath = page > 1 ? `${basePath}?page=${page}` : basePath;
    const titleBase = author.title || 'Autor';
    const title = categorySlug ? `${titleBase} – ${args.sectionLabel} (${categorySlug})` : `${titleBase} – ${args.sectionLabel}`;
    const description = author.description || undefined;
    const avatarMedia = getOptimalMediaFormat(author.avatar, 'medium');
    const avatarImage = avatarMedia ? formatOpenGraphImage(avatarMedia) : undefined;

    return {
        title,
        description,
        alternates: {
            canonical: absoluteRoute(canonicalPath),
            types: FEED_ALTERNATES_TYPES,
        },
        openGraph: {
            type: 'profile',
            locale: OG_LOCALE,
            siteName: OG_SITE_NAME,
            url: absoluteRoute(canonicalPath),
            title,
            description,
            images: avatarImage,
        },
        twitter: {
            card: 'summary',
            site: routes.twitter,
            title,
            description,
            images: avatarImage,
        },
        ...(categorySlug
            ? {
                robots: {
                    index: false,
                    follow: true,
                },
            }
            : {}),
    };
}

export type AuthorContentPageProps<TItem extends {slug: string}> = {
    params: Promise<SlugParams>;
    searchParams?: PageSearchParamsInput;

    sectionLabel: 'Artikel' | 'Podcasts';
    sectionPath: 'artikel' | 'podcasts';
    activeSection: AuthorSection;

    pageSize?: number;

    fetchPage: (authorSlug: string, page: number, pageSize: number, categorySlug?: string) => Promise<PaginatedResult<TItem>>;
    renderCard: (item: TItem) => ReactNode;

    emptyMessageNoFilter: string;
    emptyMessageCategoryFilter: string;
    categoryFilterLabel?: string;
};

export async function AuthorContentPage<TItem extends {slug: string}>(props: AuthorContentPageProps<TItem>) {
    const {slug: rawSlug} = await props.params;
    const slug = validateSlugSafe(rawSlug);
    if (!slug) return notFound();

    const sp = await Promise.resolve(props.searchParams ?? {});
    const page = parsePageParam(sp);
    const categorySlug = parseCategoryParam(sp);
    const pageSize = props.pageSize ?? 12;

    // Fetch all data in parallel; degrade to a fallback card instead of the
    // error boundary when the CMS is unreachable.
    let category: Awaited<ReturnType<typeof fetchCategoryBySlug>> = null;
    let author: Awaited<ReturnType<typeof fetchAuthorBySlug>> = null;
    let data: Awaited<ReturnType<typeof props.fetchPage>>;
    try {
        [category, author, data] = await Promise.all([
            categorySlug ? fetchCategoryBySlug(categorySlug) : null,
            fetchAuthorBySlug(slug),
            props.fetchPage(slug, page, pageSize, categorySlug ?? undefined),
        ]);
    } catch (error) {
        console.error(`AuthorContentPage: failed to load data for "${slug}":`, error);
        return (
            <div data-list-page>
                <section>
                    <h2 className={styles.sectionTitle}>{props.sectionLabel}</h2>
                    <EmptyState message="Inhalte konnten gerade nicht geladen werden. Bitte später erneut versuchen." />
                </section>
            </div>
        );
    }

    if (!author) return notFound();

    const fetchedCategoryTitle = category?.title ?? null;
    const categoryLabel = props.categoryFilterLabel ?? fetchedCategoryTitle ?? categorySlug;

    const {page: currentPage, pageCount, total} = data.pagination;
    const isOutOfRange = total > 0 && page > pageCount;
    const prevPage = currentPage > 1 ? currentPage - 1 : null;
    const nextPage = currentPage < pageCount ? currentPage + 1 : null;

    const buildHref = (p: number) => {
        const qs = new URLSearchParams();
        qs.set('page', String(p));
        if (categorySlug) qs.set('category', categorySlug);
        return `/team/${slug}/${props.sectionPath}?${qs.toString()}`;
    };

    return (
        <div data-list-page>
            <AuthorHeader author={author} />
            <AuthorNav authorSlug={slug} activeSection={props.activeSection} />

            <section>
                <h2 className={styles.sectionTitle}>{props.sectionLabel}</h2>
                {categorySlug ? (
                    <div className={styles.filterRow}>
                        <Link
                            href={`/kategorien/${encodeURIComponent(categorySlug)}`}
                            aria-label={`Kategorie anzeigen: ${categoryLabel}`}
                        >
                            <Tag>{categoryLabel}</Tag>
                        </Link>
                        <Link href={`/team/${slug}/${props.sectionPath}`}>Filter entfernen</Link>
                    </div>
                ) : null}

                {isOutOfRange ? (
                    <div>
                        <EmptyState message="Diese Seite existiert nicht." />
                        <p>
                            <Link href={buildHref(1)}>Zur ersten Seite</Link>
                        </p>
                    </div>
                ) : data.items.length === 0 ? (
                    <div>
                        <EmptyState
                            message={categorySlug ? props.emptyMessageCategoryFilter : props.emptyMessageNoFilter}
                        />
                        {categorySlug ? (
                            <p>
                                <Link
                                    href={`/team/${slug}/${props.sectionPath}`}>Alle {props.sectionLabel} anzeigen</Link>
                            </p>
                        ) : null}
                    </div>
                ) : (
                    <>
                        <ContentGrid gap="comfortable">{data.items.map((item) => props.renderCard(item))}</ContentGrid>
                        {pageCount > 1 ? (
                            <Pagination
                                currentPage={currentPage}
                                totalPages={pageCount}
                                previousHref={prevPage ? buildHref(prevPage) : undefined}
                                nextHref={nextPage ? buildHref(nextPage) : undefined}
                            />
                        ) : null}
                    </>
                )}
            </section>
        </div>
    );
}


