import {type StrapiAuthor, type StrapiCategoryRef} from '@/src/lib/strapi/media';
import {formatDateShort, formatDuration} from '@/src/lib/dateFormatters';
import {formatIso8601Duration} from '@/src/lib/jsonld/helpers';
import {ContentAuthors} from './ContentAuthors';
import {CategoryList} from './CategoryList';
import styles from './ContentMetadata.module.css';
import {BookIcon, MusicNoteIcon} from '@phosphor-icons/react/dist/ssr';

type ContentMetadataProps = {
    publishedDate?: string | null;
    readingTime?: string | null;
    duration?: number | null;
    authors?: StrapiAuthor[];
    categories?: StrapiCategoryRef[];
};

/**
 * Component for displaying content metadata on detail pages (articles, podcasts).
 *
 * Displays published date, reading time (for articles) or duration (for podcasts),
 * authors, and categories in a consistent layout.
 */
export function ContentMetadata({
                                    publishedDate,
                                    readingTime,
                                    duration,
                                    authors,
                                    categories,
                                }: ContentMetadataProps) {
    const hasDateOrTime = publishedDate || readingTime || duration;
    const hasTags = (authors && authors.length > 0) || (categories && categories.length > 0);

    if (!hasDateOrTime && !hasTags) return null;

    return (
        <div className={styles.metaRow}>
            {categories && categories.length > 0 ? (
                <CategoryList categories={categories} />
            ) : null}
            {readingTime ? (
                <span className={styles.readingTime}><BookIcon size={16} aria-hidden="true" />{readingTime}</span>
            ) : null}
            {duration ? (
                <time dateTime={formatIso8601Duration(duration)} className={styles.duration}>
                    <MusicNoteIcon size={16} aria-hidden="true" />{formatDuration(duration)}
                </time>
            ) : null}
            {publishedDate ? (
                <time dateTime={publishedDate} className={styles.publishedDate}>
                    {formatDateShort(publishedDate)}
                </time>
            ) : null}
            {authors && authors.length > 0 ? <ContentAuthors authors={authors} /> : null}
        </div>
    );
}

