/**
 * Duration extraction middleware for podcasts.
 *
 * Extracts audio duration from podcast audio files and sets it in the data object.
 */

import {parseFile} from 'music-metadata';
import {existsSync} from 'fs';

import {hasFileIdentity, isSameFileReference, type FileIdentifier} from './durationFile';
import {resolveFileWithinPublicDir} from '../utils/resolveFileWithinPublicDir';
import type {
    DocumentServiceContext,
    DocumentServiceNext,
    FileReference,
    PodcastDocument,
    StrapiInstance,
} from '../types/middleware';

async function getExistingPodcastFile(
    strapi: StrapiInstance,
    documentId?: string | number,
): Promise<FileIdentifier> {
    if (!documentId) return null;
    try {
        const podcast = await strapi.documents('api::podcast.podcast').findOne({
            documentId,
            populate: ['file'],
        });
        return podcast?.file as FileIdentifier;
    } catch (error) {
        strapi.log.warn('Failed to load podcast for duration comparison:', error);
        return null;
    }
}

/**
 * Extracts audio duration from the podcast file referenced by `data.file` and sets `data.duration` to the rounded number of seconds.
 *
 * Attempts to locate the file URL from `data.file` (object with `url`, numeric/string id, `id`, or `documentId`), resolves the path inside Strapi's public directory, reads audio metadata, and sets `data.duration` to the rounded seconds, or to `null` when no usable duration is found (so a replace cannot keep stale metadata). Errors are logged and do not interrupt the save operation.
 *
 * @param data - The entity data being saved; if a file is present its duration will be assigned to `data.duration` as an integer number of seconds
 */
async function extractDuration(strapi: StrapiInstance, data: PodcastDocument): Promise<void> {
    try {
        // Check if file is already populated with URL (common in Strapi)
        let fileUrl: string | undefined;

        const rawFile = data.file;
        if (Array.isArray(rawFile)) {
            // A to-many relation carries no single file identity of its own.
            strapi.log.debug('No file ID found in podcast data');
            return;
        }
        const fileRef: number | string | FileReference | undefined = rawFile;

        if (typeof fileRef === 'object' && fileRef !== null && fileRef.url) {
            // File object already contains URL
            fileUrl = fileRef.url;
        } else if (fileRef !== undefined) {
            // Extract file identifier (can be ID, documentId, or object with id/documentId)
            let fileId: number | string | undefined;
            if (typeof fileRef === 'number' || typeof fileRef === 'string') {
                fileId = fileRef;
            } else if (fileRef.id) {
                fileId = fileRef.id;
            } else if (fileRef.documentId) {
                fileId = fileRef.documentId;
            }

            if (!fileId) {
                strapi.log.debug('No file ID found in podcast data');
                return;
            }

            // Query upload file record
            const uploadRecord = (typeof fileId === 'number'
                ? await strapi.db.query('plugin::upload.file').findOne({where: {id: fileId}})
                : await strapi.documents('plugin::upload.file').findOne({
                      documentId: fileId,
                  })) as {url?: string} | null;

            if (!uploadRecord) {
                strapi.log.warn(`Upload file record not found for ID: ${fileId}`);
                return;
            }

            // Extract file URL from record
            fileUrl = typeof uploadRecord.url === 'string' ? uploadRecord.url : undefined;
        }

        if (!fileUrl) {
            strapi.log.warn('File URL not found in upload record');
            return;
        }

        // Resolve file path securely
        // Handle both relative URLs (starting with /) and absolute URLs
        const publicDir = strapi.dirs?.public || strapi.dirs?.static?.public;
        if (!publicDir) {
            strapi.log.warn('Public directory not found in strapi.dirs');
            return;
        }

        // Security: resolve within the public directory to prevent path traversal.
        const filePath = resolveFileWithinPublicDir(publicDir, fileUrl);
        if (!filePath) {
            strapi.log.warn(`File path outside public directory for url: ${fileUrl}`);
            return;
        }

        // Check if file exists
        if (!existsSync(filePath)) {
            strapi.log.warn(`Audio file does not exist at path: ${filePath}`);
            return;
        }

        const metadata = await parseFile(filePath);
        const duration = metadata.format?.duration;

        // Round before the positivity guard: the podcast schema declares `min: 1`, so a
        // file whose rounded duration is 0 (shorter than 0.5s) must not store a value
        // the publish validator rejects. Clear the field instead of leaving it unset:
        // `duration` is not editable in the content manager, so an update that replaces
        // the audio carries no duration and a partial update would otherwise keep the
        // replaced episode's old value.
        const seconds = typeof duration === 'number' ? Math.round(duration) : 0;
        if (seconds > 0) {
            data.duration = seconds;
            strapi.log.info(`Extracted duration: ${seconds} seconds for file: ${fileUrl}`);
        } else {
            data.duration = null;
            strapi.log.warn(
                `No usable duration for file: ${fileUrl} (metadata duration: ${duration ?? 'missing'})`,
            );
        }
    } catch (error) {
        // Log error but don't throw - allow save operation to proceed
        strapi.log.error('Error extracting audio duration:', error);
    }
}

/**
 * Runs on podcast create/update to extract audio duration and attach it to the entity data before saving.
 *
 * When the context targets `api::podcast.podcast` and the action is `create` or `update`, this middleware
 * attempts to extract the audio duration when `params.data.file` is present and populate `data.duration`.
 * Any extraction errors are logged and do not block the request.
 *
 * @param context - The middleware context containing `uid`, `action`, and `params` (including `data` and optional `strapi`)
 * @param next - The next middleware function in the chain
 * @returns The value returned by the next middleware
 */
export async function durationMiddleware(
    context: DocumentServiceContext,
    next: DocumentServiceNext,
): Promise<unknown> {
    if (context.uid !== 'api::podcast.podcast') return next();

    const strapiInstance = context.params?.strapi;

    // Strapi's admin "Duplicate" action runs a dedicated `clone` document-service action —
    // it never passes through the `create`/`update` branch below, so a duplicate always
    // inherited whatever duration was stored on the source entry verbatim, stale or not
    // (there's no backfill cron for duration, unlike wordCount). Recompute it here from the
    // source's own file and inject it into `data` (the same object the clone implementation
    // merges into every cloned entry) so the copy gets a freshly-computed value.
    if (context.action === 'clone') {
        if (strapiInstance) {
            try {
                // The clone submission itself may already override `file` (the content-manager
                // sends unsaved form edits — including a newly picked file — as the clone's data
                // override), which must win over the source's file: otherwise a duplicate created
                // to swap in a new episode's audio would have its duration recomputed from the old,
                // merely-inherited file instead of the one actually being attached.
                const overrideFile = (context.params?.data as PodcastDocument | undefined)?.file;
                let probeFile: FileReference | undefined;
                if (overrideFile && !Array.isArray(overrideFile)) {
                    probeFile = overrideFile as FileReference;
                } else {
                    const sourceDocumentId = context.params?.documentId;
                    const source = await strapiInstance
                        .documents('api::podcast.podcast')
                        .findOne({documentId: sourceDocumentId, populate: ['file']});
                    probeFile = source?.file as FileReference | undefined;
                }
                if (probeFile) {
                    const probe: PodcastDocument = {file: probeFile, duration: null};
                    await extractDuration(strapiInstance, probe);
                    if (probe.duration !== undefined) {
                        if (!context.params) context.params = {};
                        context.params.data = {...context.params.data, duration: probe.duration};
                    }
                }
            } catch (error) {
                strapiInstance.log.warn('Failed to recalculate duration for podcast clone:', error);
            }
        }
        return next();
    }

    // Only process create/update actions
    if (['create', 'update'].includes(context.action)) {
        // Same guard as the wordCount middleware: without a Strapi instance there is
        // nothing to query — continue the chain instead of blocking the save.
        if (!strapiInstance) return next();

        try {
            const data = context.params?.data;
            // Only podcast payloads carry the `file` relation this middleware needs.
            if (data && 'file' in data && !Array.isArray(data.file) && data.file) {
                const podcastData: PodcastDocument = data;
                let fileChanged = context.action === 'create';
                if (context.action === 'update') {
                    const documentId =
                        context.params?.documentId ||
                        context.params?.where?.documentId ||
                        context.params?.where?.id ||
                        podcastData.documentId ||
                        podcastData.id;
                    const existingFile = await getExistingPodcastFile(
                        strapiInstance,
                        documentId,
                    );
                    if (isSameFileReference(existingFile, podcastData.file)) {
                        strapiInstance.log.info(
                            `Skipping duration recalculation (file unchanged) for podcast: ${documentId}`,
                        );
                        return next();
                    }
                    // Only clear when both references are identifiable and differ. An
                    // unidentifiable existing file must not let a relation-shaped
                    // payload wipe a valid duration.
                    fileChanged =
                        hasFileIdentity(existingFile) && hasFileIdentity(podcastData.file);
                }
                if (fileChanged) {
                    // The audio is being replaced: clear the previous duration before
                    // extraction. If the file cannot be read, the old value would
                    // otherwise survive a partial update and describe the wrong audio.
                    podcastData.duration = null;
                }
                await extractDuration(strapiInstance, podcastData);
            }
        } catch (error) {
            // Log error but don't block the operation
            strapiInstance.log.warn('Failed to extract podcast duration:', error);
        }
    }
    return next();
}
