/**
 * Word count calculation middleware for articles and podcasts.
 *
 * Calculates wordCount from content (articles) or shownotes (podcasts)
 * and sets it in the data object before save.
 */

import {countWords} from '../shared/contracts/markdown/countWords';
import type {
    DocumentServiceContext,
    DocumentServiceNext,
    StrapiInstance,
    ArticleDocument,
    PodcastDocument,
} from '../types/middleware';

const RICHTEXT_FIELD = {
    article: 'content',
    podcast: 'shownotes',
} as const;

/**
 * Sets `data.wordCount` from `content` (articles) or `shownotes` (podcasts).
 * If the payload omits that field (partial update), does not modify `wordCount` — required so cron
 * backfills that only send `{wordCount}` are not reset to 0 by this middleware.
 */
export async function extractWordCount(
    strapi: StrapiInstance,
    data: ArticleDocument | PodcastDocument,
    contentType: 'article' | 'podcast',
): Promise<void> {
    try {
        const field = RICHTEXT_FIELD[contentType];
        if (!Object.prototype.hasOwnProperty.call(data, field)) {
            return;
        }

        const content = (data as PodcastDocument)[field];
        if (typeof content !== 'string' || content.length === 0) {
            strapi.log.warn(
                `No richtext value found for ${contentType} (${data.slug || 'new'}), type: ${typeof content}, setting wordCount to 0`,
            );
            data.wordCount = 0;
            return;
        }

        const wordCount = countWords(content);
        data.wordCount = wordCount;

        if (wordCount > 0) {
            strapi.log.info(
                `Calculated wordCount: ${wordCount} for ${contentType} (${data.slug || 'new'}), content length: ${content.length}`,
            );
        } else {
            strapi.log.warn(
                `WordCount is 0 for ${contentType} (${data.slug || 'new'}) but extracted content exists (length: ${content.length}), preview: ${content.substring(0, 100)}`,
            );
        }
    } catch (error) {
        // Never block the save; wordCount stays defined either way.
        strapi.log.error(`Error extracting word count for ${contentType}:`, error);
        data.wordCount = 0;
    }
}

/**
 * Compute and attach a wordCount to article or podcast data before save operations, then continue the middleware chain.
 *
 * This middleware runs for create and update actions when the context uid refers to an article or podcast.
 *
 * @param context - Middleware context containing `uid`, `action`, and optional `params` (where `params.data` is the entity being saved)
 * @param next - The next middleware function to invoke
 * @returns The value returned by the next middleware
 */
export async function wordCountMiddleware(
    context: DocumentServiceContext,
    next: DocumentServiceNext,
): Promise<unknown> {
    const uid = context.contentType?.uid;
    if (uid !== 'api::article.article' && uid !== 'api::podcast.podcast') {
        return next();
    }

    const contentType = uid === 'api::article.article' ? 'article' : 'podcast';
    const strapiInstance = context.params?.strapi;

    // Strapi's admin "Duplicate" action runs a dedicated `clone` document-service action —
    // it never passes through the `create`/`update` branch below, so a duplicate always
    // inherited whatever wordCount was stored on the source entry verbatim, stale or not.
    // Recompute it here and inject it into `data` (the same object the clone implementation
    // merges into every cloned entry), bypassing the partial-update guard in
    // `extractWordCount`. The clone submission itself may already override the richtext field
    // (the content-manager sends unsaved form edits as the clone's data override) — that must
    // win over the source's stored content/shownotes, otherwise a duplicate created to swap in
    // new text would have its wordCount recomputed from the old, merely-inherited body instead
    // of the one actually being saved.
    if (context.action === 'clone') {
        if (strapiInstance) {
            try {
                const richtextField = RICHTEXT_FIELD[contentType];
                const overrideValue = (context.params?.data as Record<string, unknown> | undefined)?.[richtextField];

                let probe: ArticleDocument | PodcastDocument;
                if (overrideValue !== undefined) {
                    probe = {[richtextField]: overrideValue} as ArticleDocument | PodcastDocument;
                } else {
                    const sourceDocumentId = context.params?.documentId;
                    const source = await strapiInstance.documents(uid).findOne({documentId: sourceDocumentId});
                    probe = {[richtextField]: source?.[richtextField]} as ArticleDocument | PodcastDocument;
                }

                await extractWordCount(strapiInstance, probe, contentType);
                if (probe.wordCount !== undefined) {
                    if (!context.params) context.params = {};
                    context.params.data = {...context.params.data, wordCount: probe.wordCount};
                }
            } catch (error) {
                strapiInstance.log.warn(`Failed to recalculate wordCount for ${contentType} clone:`, error);
            }
        }
        return next();
    }

    if (['create', 'update'].includes(context.action)) {
        const data = context.params?.data;
        if (data) {
            if (!strapiInstance) return next();
            // extractWordCount handles its own errors and never rejects, so a
            // failed word count cannot block the save operation.
            await extractWordCount(strapiInstance, data, contentType);
        }
    }

    return next();
}
