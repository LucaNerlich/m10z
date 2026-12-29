#!/usr/bin/env node

/**
 * Audio Files Migration Script
 *
 * Downloads 68 audio files from m10z.picnotes.de and uploads them to Strapi CMS.
 * Files are processed sequentially with retry logic and proper error handling.
 *
 * Usage:
 *   pnpm migrate:audio
 *
 * Environment variables can be set in .env file or as environment variables:
 *   STRAPI_API_TOKEN=your_token
 */

import {existsSync} from 'node:fs';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import {
    buildUploadFormData,
    decideUploadRetry,
    extractFilename,
    findExistingFileByName,
    getMimeType,
    interpretUploadResponse,
    isRedirectRefusal,
    validateUrl,
    type ExistingFileLookup,
} from './audioMigrationUtils';
import {AUDIO_FILE_URLS, EXPECTED_FILE_COUNT} from './audioMigrationList';

if (existsSync('.env')) {
    process.loadEnvFile();
}

interface FileProcessingStatus {
    url: string;
    filename: string;
    status: 'pending' | 'downloading' | 'uploading' | 'success' | 'failed';
    error?: string;
    uploadedFileId?: number;
}

interface MigrationReport {
    total: number;
    successful: number;
    failed: number;
    files: FileProcessingStatus[];
}

const STRAPI_UPLOAD_URL = 'https://cms.m10z.de/api/upload';
/** Base URL of the CMS, derived from the upload endpoint (used for idempotency lookups). */
const STRAPI_API_BASE = STRAPI_UPLOAD_URL.replace(/\/api\/upload$/, '');
const MAX_RETRIES = 3; // Total number of attempts (1 initial + 2 retries)
const RETRY_DELAYS = [2000, 5000]; // Delays for retries (one less than MAX_RETRIES)
const BETWEEN_FILE_DELAY_MIN = 1000;
const BETWEEN_FILE_DELAY_MAX = 2000;
const CLIENT_TIMEOUT_MS = 600000; // 10 minutes client-side timeout


function log(...args: unknown[]): void {
    console.log('[migrate-audio-files]', ...args);
}

function error(...args: unknown[]): void {
    console.error('[migrate-audio-files] ERROR:', ...args);
}

/**
 * A media-library lookup failed, so the migration cannot prove the file is absent.
 * Failing the file (instead of retrying the upload) keeps an ambiguous accepted
 * request from being POSTed a second time; a re-run skips a file that landed.
 */
class LookupUnavailableError extends Error {
    constructor(filename: string, reason: string) {
        super(
            `Media library lookup failed for ${filename} (${reason}); not retrying because the file may already exist. Re-run the migration once the lookup works.`,
        );
        this.name = 'LookupUnavailableError';
    }
}

function randomDelay(min: number, max: number): Promise<void> {
    const delay = Math.floor(Math.random() * (max - min + 1)) + min;
    return new Promise((resolve) => setTimeout(resolve, delay));
}

async function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Check whether a file with the given name already exists in the media library,
 * so re-runs of the migration do not duplicate every upload. Reports `unknown`
 * when the lookup itself fails, so callers can refuse to upload blindly.
 */
async function lookupExistingFile(filename: string): Promise<ExistingFileLookup> {
    const apiToken = process.env.STRAPI_API_TOKEN;
    if (!apiToken) return {status: 'unknown', reason: 'STRAPI_API_TOKEN is not set'};
    return findExistingFileByName(fetch, STRAPI_API_BASE, apiToken, filename);
}

async function downloadFileWithRetry(
    url: string,
    outputPath: string,
    attempt: number = 1,
): Promise<void> {
    try {
        validateUrl(url);

        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'User-Agent': 'm10z-migration-script/1.0',
            },
            // validateUrl() only checks this first hop. Following a redirect would
            // let an allowlisted host point the download at an arbitrary target
            // (and copy its body into the media library). Refuse redirects instead.
            redirect: 'error',
            // Without a timeout a stalled connection (no FIN, no response) hangs the
            // sequential run forever and the retry loop below never sees an error.
            signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS),
        });

        if (!response.ok) {
            throw new Error(
                `HTTP ${response.status} ${response.statusText}`,
            );
        }

        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        await fs.writeFile(outputPath, buffer);

        log(`Downloaded: ${path.basename(outputPath)} (${buffer.length} bytes)`);
    } catch (err) {
        // A refused redirect is a deliberate security guard, not a transient
        // failure: surface it clearly and do not retry it.
        if (isRedirectRefusal(err)) {
            error(`Refusing to follow redirect for ${url}`);
            throw new Error(`Refusing to follow redirect for ${url}`);
        }
        if (attempt < MAX_RETRIES) {
            const delay = RETRY_DELAYS[attempt - 1];
            log(
                `Download failed (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms...`,
            );
            await sleep(delay);
            return downloadFileWithRetry(url, outputPath, attempt + 1);
        }
        throw err;
    }
}

async function uploadToStrapiWithRetry(
    filePath: string,
    filename: string,
    attempt: number = 1,
): Promise<{id: number; url: string}> {
    const apiToken = process.env.STRAPI_API_TOKEN;

    if (!apiToken) {
        throw new Error('STRAPI_API_TOKEN environment variable is not set');
    }

    try {
        const fileBuffer = await fs.readFile(filePath);
        const fileSizeMB = (fileBuffer.length / (1024 * 1024)).toFixed(2);
        const mimeType = getMimeType(filename);

        log(`Uploading ${filename} (${fileSizeMB} MB, ${mimeType})...`);

        const formData = buildUploadFormData(fileBuffer, filename);

        // Calculate estimated upload time (rough estimate: 1MB per second)
        const estimatedSeconds = Math.ceil(fileBuffer.length / (1024 * 1024));
        if (estimatedSeconds > 30) {
            log(`Large file detected, estimated upload time: ~${estimatedSeconds} seconds`);
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => {
            controller.abort();
        }, CLIENT_TIMEOUT_MS);

        try {
            // The global fetch sets the multipart Content-Type/boundary from the
            // native FormData body itself.
            const response = await fetch(STRAPI_UPLOAD_URL, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiToken}`,
                },
                body: formData,
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                let errorDetails = '';
                let errorJson: unknown = null;

                try {
                    const text = await response.text();
                    // Try to parse as JSON for structured error messages
                    try {
                        errorJson = JSON.parse(text) as unknown;
                        const errRecord = (errorJson ?? {}) as {
                            error?: {message?: unknown; details?: unknown};
                            message?: unknown;
                        };
                        if (errRecord.error) {
                            // Strapi error format: { error: { message: "...", details: {...} } }
                            const errorMsg = typeof errRecord.error.message === 'string' ? errRecord.error.message : '';
                            const errorDetailsObj = errRecord.error.details ?? errRecord.error;
                            if (errorMsg) {
                                errorDetails = errorMsg;
                                if (errorDetailsObj && typeof errorDetailsObj === 'object') {
                                    const detailsStr = JSON.stringify(errorDetailsObj);
                                    if (detailsStr !== '{}' && detailsStr !== JSON.stringify({message: errorMsg})) {
                                        errorDetails += ` - Details: ${detailsStr}`;
                                    }
                                }
                            } else {
                                errorDetails = JSON.stringify(errRecord.error);
                            }
                        } else if (typeof errRecord.message === 'string') {
                            errorDetails = errRecord.message;
                        } else {
                            errorDetails = JSON.stringify(errorJson);
                        }
                    } catch {
                        // If not JSON, use the text as-is
                        errorDetails = text || response.statusText;
                    }
                } catch {
                    errorDetails = response.statusText;
                }

                if (response.status >= 500) {
                    error(`Server error details for ${filename}:`, errorJson || errorDetails);
                }

                throw new Error(
                    `Upload failed: HTTP ${response.status} ${response.statusText}${errorDetails ? ` - ${errorDetails}` : ''}`,
                );
            }

            // Ensure we fully read the response before closing. An unreadable body
            // (e.g. an empty 200) is ambiguous: the upload may still have succeeded
            // server-side, so verify against the media library before retrying —
            // retrying blindly would upload the same file a second time.
            let parsed: unknown;
            try {
                parsed = await response.json();
            } catch (parseError) {
                const lookup = await lookupExistingFile(filename);
                if (lookup.status === 'found') {
                    log(
                        `Upload of ${filename} returned an unreadable response, but the file exists in the media library (ID: ${lookup.file.id}) — treating as success.`,
                    );
                    return lookup.file;
                }
                if (lookup.status === 'unknown') {
                    throw new LookupUnavailableError(filename, lookup.reason);
                }
                throw new Error(
                    `Unexpected Strapi upload response (unreadable body): ${parseError instanceof Error ? parseError.message : String(parseError)}`,
                );
            }

            // Strapi upload returns an array of uploaded files. Any other 200 body is
            // equally ambiguous — the request was accepted, so the upload may still have
            // succeeded server-side — and is resolved the same way as the unreadable-body
            // branch above: verify the media library before retrying (a blind retry would
            // POST the same file a second time).
            const outcome = await interpretUploadResponse(parsed, async () => {
                const lookup = await lookupExistingFile(filename);
                if (lookup.status === 'unknown') {
                    throw new LookupUnavailableError(filename, lookup.reason);
                }
                return lookup.status === 'found' ? lookup.file : null;
            });
            if (outcome.status === 'existing') {
                log(
                    `Upload of ${filename} returned an unexpected response format, but the file exists in the media library (ID: ${outcome.id}) — treating as success.`,
                );
                return {id: outcome.id, url: outcome.url};
            }
            if (outcome.status === 'unexpected') {
                throw new Error(outcome.message);
            }

            const uploadedFile = {id: outcome.id, url: outcome.url};
            log(
                `Uploaded: ${filename} (ID: ${uploadedFile.id}, URL: ${uploadedFile.url})`,
            );

            // Small delay to ensure connection is fully closed
            await sleep(100);

            return {
                id: uploadedFile.id,
                url: uploadedFile.url || '',
            };
        } finally {
            clearTimeout(timeoutId);
        }
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);

        // The upload may have been accepted; without a working lookup a retry would
        // POST the same file again, so fail the file instead.
        if (err instanceof LookupUnavailableError) {
            error(errorMessage);
            throw err;
        }

        // Classify the failure for the operator; every error here is retried.
        if (err instanceof Error) {
            if (err.name === 'AbortError') {
                error(`Client-side timeout for ${filename} (attempt ${attempt}/${MAX_RETRIES}) - upload took longer than ${CLIENT_TIMEOUT_MS / 1000} seconds`);
            } else if (errorMessage.includes('504') || errorMessage.includes('Gateway Timeout')) {
                error(`Gateway timeout for ${filename} (attempt ${attempt}/${MAX_RETRIES}) - server/proxy timeout exceeded`);
                error(`Note: This may indicate a server-side timeout configuration issue. Large files may need server timeout adjustments.`);
            } else if (errorMessage.includes('499') || errorMessage.includes('Client Closed Request')) {
                error(`Connection closed for ${filename} (attempt ${attempt}/${MAX_RETRIES}): ${errorMessage}`);
            }
        }

        if (attempt < MAX_RETRIES) {
            const delay = RETRY_DELAYS[attempt - 1];
            error(
                `Upload failed for ${filename} (attempt ${attempt}/${MAX_RETRIES}): ${errorMessage}`,
            );
            log(`Retrying in ${delay}ms...`);
            await sleep(delay);

            // Check after the backoff, not immediately: a proxy 504 can arrive
            // while Strapi is still finishing the first upload, so a lookup at
            // failure time may see it as absent and the retry would duplicate it.
            const lookup = await lookupExistingFile(filename);
            const decision = decideUploadRetry(lookup);
            if (decision === 'recovered' && lookup.status === 'found') {
                const existing = lookup.file;
                log(
                    `Recovered ${filename} after a failed attempt — already in the media library (ID: ${existing.id})`,
                );
                return {id: existing.id, url: existing.url || ''};
            }
            if (decision === 'fail' && lookup.status === 'unknown') {
                throw new LookupUnavailableError(filename, lookup.reason);
            }
            return uploadToStrapiWithRetry(filePath, filename, attempt + 1);
        }

        error(`Upload failed for ${filename} after ${MAX_RETRIES} attempts: ${errorMessage}`);
        throw err;
    }
}

async function processFile(
    url: string,
    tempDir: string,
    index: number,
    total: number,
): Promise<FileProcessingStatus> {
    const status: FileProcessingStatus = {
        url,
        filename: '',
        status: 'pending',
    };

    try {
        status.filename = extractFilename(url);

        // Idempotency: skip files that are already in the media library so a
        // re-run (e.g. after a partial failure) does not duplicate uploads.
        const lookup = await lookupExistingFile(status.filename);
        if (lookup.status === 'found') {
            const existing = lookup.file;
            status.status = 'success';
            status.uploadedFileId = existing.id;
            log(
                `[${index + 1}/${total}] Skipping ${status.filename} — already in the media library (ID: ${existing.id})`,
            );
            return status;
        }
        if (lookup.status === 'unknown') {
            throw new LookupUnavailableError(status.filename, lookup.reason);
        }

        status.status = 'downloading';

        log(`[${index + 1}/${total}] Processing: ${status.filename}`);

        const tempFilePath = path.join(tempDir, status.filename);

        await downloadFileWithRetry(url, tempFilePath);

        status.status = 'uploading';
        const uploadedFile = await uploadToStrapiWithRetry(
            tempFilePath,
            status.filename,
        );

        status.status = 'success';
        status.uploadedFileId = uploadedFile.id;

        await fs.unlink(tempFilePath).catch((err) => {
            error(`Failed to delete temp file ${tempFilePath}:`, err);
        });

        // Delay between files to avoid connection issues
        // The delay is already included in uploadToStrapiWithRetry, but add extra here
        if (index < total - 1) {
            await randomDelay(BETWEEN_FILE_DELAY_MIN, BETWEEN_FILE_DELAY_MAX);
        }
    } catch (err) {
        status.status = 'failed';
        status.error = err instanceof Error ? err.message : String(err);
        error(`Failed to process ${status.filename || url}:`, status.error);
    }

    return status;
}

async function generateReport(
    files: FileProcessingStatus[],
): Promise<MigrationReport> {
    const successful = files.filter((f) => f.status === 'success').length;
    const failed = files.filter((f) => f.status === 'failed').length;

    return {
        total: files.length,
        successful,
        failed,
        files,
    };
}

function printReport(report: MigrationReport): void {
    log('\n' + '='.repeat(60));
    log('Migration Report');
    log('='.repeat(60));
    log(`Total files: ${report.total}`);
    log(`Successful: ${report.successful}`);
    log(`Failed: ${report.failed}`);

    if (report.failed > 0) {
        log('\nFailed files:');
        report.files
            .filter((f) => f.status === 'failed')
            .forEach((f) => {
                log(`  - ${f.filename || f.url}`);
                log(`    Error: ${f.error || 'Unknown error'}`);
            });
    }

    log('='.repeat(60) + '\n');
}

async function main(): Promise<void> {
    if (!process.env.STRAPI_API_TOKEN) {
        error('STRAPI_API_TOKEN environment variable is required');
        process.exit(1);
    }

    if (AUDIO_FILE_URLS.length !== EXPECTED_FILE_COUNT) {
        error(
            `AUDIO_FILE_URLS lists ${AUDIO_FILE_URLS.length} files, expected ${EXPECTED_FILE_COUNT}. ` +
                'Update the list or EXPECTED_FILE_COUNT before running the migration.',
        );
        process.exit(1);
    }

    log(`Starting migration of ${AUDIO_FILE_URLS.length} audio files...`);
    log(`Strapi endpoint: ${STRAPI_UPLOAD_URL}`);

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'm10z-audio-migration-'));

    log(`Temporary directory: ${tempDir}`);

    const files: FileProcessingStatus[] = [];

    try {
        for (let i = 0; i < AUDIO_FILE_URLS.length; i++) {
            const url = AUDIO_FILE_URLS[i];
            const status = await processFile(url, tempDir, i, AUDIO_FILE_URLS.length);
            files.push(status);
        }
    } finally {
        try {
            const entries = await fs.readdir(tempDir);
            if (entries.length > 0) {
                log(`Cleaning up ${entries.length} remaining temporary files...`);
                for (const entry of entries) {
                    await fs.unlink(path.join(tempDir, entry)).catch(() => {
                        // Ignore errors during cleanup
                    });
                }
            }
            await fs.rmdir(tempDir);
            log('Temporary directory cleaned up');
        } catch (err) {
            error('Failed to cleanup temporary directory:', err);
        }
    }

    const report = await generateReport(files);
    printReport(report);

    if (report.failed > 0) {
        process.exit(1);
    }

    log('Migration completed successfully!');
}

main().catch((err) => {
    error('Fatal error:', err);
    process.exit(1);
});

