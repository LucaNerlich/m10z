import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getImageProps} from 'next/image';
import {BookIcon, MusicNoteIcon} from '@phosphor-icons/react/dist/ssr';

import {Tag} from '@/src/components/Tag';
import {Card} from '@/src/components/Card';
import {Pagination} from '@/src/components/Pagination';
import {buildContentFeed} from '@/src/lib/contentFeed';
import {type FeedItem} from '@/src/lib/contentFeed/mergeFeedItems';
import {HOME_PAGE_TAG} from '@/src/lib/shared/contracts/strapi-contract/tags';
import {mediaUrlToAbsolute, type StrapiMedia} from '@/src/lib/strapi/media';
import {formatDateShort, formatDuration} from '@/src/lib/dateFormatters';
import {calculateReadingTimeCompact} from '@/src/lib/readingTime';
import {getErrorMessage} from '@/src/lib/errors';
import {assignHomeCardSizes, type HomeCardSize} from '@/src/lib/homeCardSizes';
import styles from '@/app/page.module.css';
import placeholderCover from '@/public/images/m10z.jpg';

const PAGE_SIZE = 20;
const BENTO_COUNT = 4;

const MEDIA_SIZES = '(max-width: 767px) 100vw, (max-width: 1080px) 33vw, 24vw';

const CARD_SIZE_CLASS: Record<HomeCardSize, string> = {
    '1x1': styles.size1x1,
    '2x1': styles.size2x1,
    '1x2': styles.size1x2,
    '2x2': styles.size2x2,
};

const BENTO_SLOT_CLASSES = [
    styles.bentoLead,
    styles.bentoSide,
    styles.bentoSide,
    styles.bentoWide,
];

/**
 * Card image tuned to the masonry variant: compact and feature tiles show the
 * 16:9 banner, tall tiles the square cover, and wide tiles art-direct between
 * the two (mobile stacks the banner, desktop shows the cover). Only one `<img>`
 * is rendered, so only one image is downloaded per card.
 */
function CardMedia({item, eager, size}: {item: FeedItem; eager: boolean; size: HomeCardSize}) {
    const cover = item.cover?.url ? item.cover : undefined;
    const banner = item.banner?.url ? item.banner : undefined;

    const imageProps = (media: StrapiMedia | undefined) =>
        getImageProps({
            src: mediaUrlToAbsolute({media}) ?? placeholderCover,
            width: media?.width ?? 400,
            height: media?.height ?? 225,
            sizes: MEDIA_SIZES,
            quality: 60,
            alt: media?.alternativeText ?? item.title,
            title: media?.caption ?? undefined,
            className: styles.mediaImage,
            placeholder: media?.blurhash ? 'blur' : media ? 'empty' : 'blur',
            blurDataURL: media?.blurhash ?? undefined,
            loading: eager ? 'eager' : 'lazy',
            fetchPriority: eager ? 'high' : undefined,
        }).props;

    if (size === '1x1' || size === '2x2') return <img {...imageProps(banner ?? cover)} />;
    if (size === '1x2') return <img {...imageProps(cover ?? banner)} />;

    // Regular 2x1: above mobile the media slot is square beside the body, while
    // mobile stacks the 16:9 banner.
    if (!cover || !banner) return <img {...imageProps(cover ?? banner)} />;

    const mobile = imageProps(banner);
    return (
        <picture>
            <source media="(max-width: 767px)" srcSet={mobile.srcSet} sizes={MEDIA_SIZES} />
            <img {...imageProps(cover)} />
        </picture>
    );
}

type HomeCardProps = {
    item: FeedItem;
    eager: boolean;
    size: HomeCardSize;
    className?: string;
};

function HomeCard({item, eager, size, className}: HomeCardProps) {
    const anchor = `${item.type}-${item.slug}`;
    const classes = [styles.contentCard, className].filter(Boolean).join(' ');

    return (
        <Card id={anchor} className={classes}>
            <div className={styles.media}>
                <Link
                    href={item.href}
                    className={styles.mediaLink}
                    aria-label={`${item.type === 'article' ? 'Artikel' : 'Podcast'} öffnen: ${item.title}`}
                >
                    {/* Above-the-fold image of the first card loads eagerly. */}
                    <CardMedia item={item} eager={eager} size={size} />
                </Link>
            </div>
            <div className={styles.cardBody}>
                <div className={styles.metaRow}>
                    <Tag
                        className={styles.metaTag}
                        icon={item.type === 'article' ? <BookIcon size={16} aria-hidden='true' /> :
                            <MusicNoteIcon aria-hidden="true" size={16} />}
                    >
                        {item.type === 'article' ? 'Artikel' : 'Podcast'}
                    </Tag>
                    {item.type === 'article' && item.wordCount != null ? (
                        <span className={styles.readingTime}>
                            <BookIcon size={16} aria-hidden='true' />
                            {calculateReadingTimeCompact(item.wordCount)}
                        </span>
                    ) : null}
                    {item.type === 'podcast' && item.duration != null ? (
                        <span className={styles.readingTime}>
                            <MusicNoteIcon size={16} aria-hidden='true' />
                            {formatDuration(item.duration)}
                        </span>
                    ) : null}
                    <time className={styles.date}>{formatDateShort(item.publishedAt)}</time>
                </div>
                <h2 className={styles.cardTitle}>
                    <Link href={item.href} className={styles.cardLink}>
                        {item.title}
                    </Link>
                </h2>
                {item.description ? <p className={styles.description}>{item.description}</p> : null}
                <div className={styles.cardActions}>
                    <Link href={item.href} className={styles.readMore}>
                        {item.type === 'article' ? 'Weiterlesen' : 'Anhören'}
                    </Link>
                </div>
            </div>
        </Card>
    );
}

/**
 * Render the homepage feed: the newest four items in a bento block, followed by
 * the remaining items in a natural-height masonry.
 *
 * Handles loading, error, and empty states and derives the current page from the URL `page` query parameter.
 *
 * @returns The rendered feed component with bento, masonry, and pagination controls.
 */
export async function HomePage({page, maxPage = 50}: {page: number; maxPage?: number}) {
    let data;
    try {
        data = await buildContentFeed(page, PAGE_SIZE, {tags: [HOME_PAGE_TAG]});
    } catch (error) {
        console.error(`HomePage: failed to build content feed for page ${page}:`, getErrorMessage(error));
        return (
            <Card variant="empty">
                <p>Fehler beim Laden der Inhalte.</p>
                <Link href="/">Erneut versuchen</Link>
            </Card>
        );
    }

    if (data && data.items.length === 0 && data.pagination.total > 0 && page > data.pagination.pageCount) {
        notFound();
    }

    if (!data || data.items.length === 0) {
        return <Card variant="empty">Keine Inhalte gefunden.</Card>;
    }

    const currentPage = data.pagination.page;
    const currentItems = data.items;
    // pageCount comes from the response (real collection totals); the wrapper's
    // page cap still bounds the paginator so it cannot link to a clamped page.
    const lastPage = Math.min(data.pagination.pageCount, maxPage);
    const nextPage = currentPage < lastPage ? currentPage + 1 : null;
    const prevPage = currentPage > 1 ? currentPage - 1 : null;

    const bentoItems = currentItems.length >= BENTO_COUNT ? currentItems.slice(0, BENTO_COUNT) : [];
    const masonryItems = currentItems.slice(bentoItems.length);
    const masonrySizes = assignHomeCardSizes(masonryItems);

    return (
        <>
            <h1 className="visually-hidden">Mindestens 10 Zeichen</h1>
            <section className={styles.feed} aria-label="Neueste Inhalte">
                {bentoItems.length > 0 ? (
                    <div className={styles.bento}>
                        {bentoItems.map((item, index) => (
                            <HomeCard
                                key={`${item.type}-${item.slug}`}
                                item={item}
                                eager={index === 0}
                                size="1x1"
                                className={`${styles.bentoCard} ${BENTO_SLOT_CLASSES[index] ?? styles.bentoSide}`}
                            />
                        ))}
                    </div>
                ) : null}

                {masonryItems.length > 0 ? (
                    <div className={styles.masonry}>
                        {masonryItems.map((item, index) => {
                            const size = masonrySizes[index] ?? '1x1';
                            return (
                                <HomeCard
                                    key={`${item.type}-${item.slug}`}
                                    item={item}
                                    eager={bentoItems.length === 0 && index === 0}
                                    size={size}
                                    className={CARD_SIZE_CLASS[size]}
                                />
                            );
                        })}
                    </div>
                ) : null}

                <Pagination
                    currentPage={currentPage}
                    totalPages={lastPage}
                    previousHref={prevPage ? `/?page=${prevPage}` : undefined}
                    nextHref={nextPage ? `/?page=${nextPage}` : undefined}
                />
            </section>
        </>
    );
}
