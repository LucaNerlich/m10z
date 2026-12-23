/**
 * Utility functions for safely handling and categorizing errors.
 */

/**
 * Safely extracts an error message from an unknown error value.
 *
 * Handles various error types:
 * - Error instances: returns error.message
 * - Objects with message property: returns the message string
 * - Strings: returns the string as-is
 * - Other values: returns String(value) or a fallback message
 *
 * @param error - The error value to extract a message from
 * @returns A string representation of the error message
 */
export function getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }

    if (typeof error === 'string') {
        return error;
    }

    if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
        return error.message;
    }

    return String(error ?? 'Unknown error');
}

/**
 * Determines if an error is a timeout or socket-related connection error.
 *
 * Inspects the error and its `cause` chain (up to 4 parts), reading each
 * part's `message`, `code` and `name` for common timeout/socket indicators:
 * - 'timeout', 'timed out', 'etimedout' - Request/connect timeout errors
 * - 'connection error' - Generic connection error message
 * - 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN' - Socket/DNS connection errors
 * - 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT',
 *   'UND_ERR_BODY_TIMEOUT' - Undici socket/timeout errors
 *
 * @param error - The error to check
 * @returns true if the error appears to be a timeout or socket error, false otherwise
 */
export function isTimeoutOrSocketError(error: unknown): boolean {
    const parts: unknown[] = [error];
    let current: unknown = error;
    while (current && typeof current === 'object' && parts.length < 4) {
        const record = current as {cause?: unknown};
        if (!record.cause) break;
        parts.push(record.cause);
        current = record.cause;
    }

    const message = parts
        .flatMap((part) => {
            if (typeof part === 'string') return [part];
            if (!part || typeof part !== 'object') return [];
            const record = part as {message?: unknown; code?: unknown; name?: unknown};
            return [record.message, record.code, record.name].filter(
                (value): value is string => typeof value === 'string',
            );
        })
        .join(' ')
        .toLowerCase();

    return (
        message.includes('timeout') ||
        message.includes('timed out') ||
        message.includes('connection error') ||
        message.includes('econnreset') ||
        message.includes('econnrefused') ||
        message.includes('und_err_socket') ||
        message.includes('und_err_connect_timeout') ||
        message.includes('und_err_headers_timeout') ||
        message.includes('und_err_body_timeout') ||
        message.includes('etimedout') ||
        message.includes('eai_again')
    );
}

// The transport's HTTP-error message, e.g. "Strapi request failed: 404 Not Found".
// Anchored so request data embedded in another message — a slug or URL such as
// `filters[slug][$eq]=404-games` in a timeout error — is never read as a status.
// Only consulted when the error carries no numeric `status` property.
const STRAPI_404_MESSAGE_PATTERN = /^strapi request failed: 404(\s|$)/;

/**
 * Determines if an error represents a genuine "not found" response, as opposed
 * to a transient failure (timeout, socket error, 5xx) that should be rethrown
 * so ISR keeps serving the last successfully cached page.
 *
 * Classifies on the structured HTTP status the transport attaches first; only
 * errors without one fall back to the anchored message match, so a URL or slug
 * inside an error message can never masquerade as a 404.
 *
 * @param error - The error to check
 * @returns true if the error is a 404 response
 */
export function isNotFoundError(error: unknown): boolean {
    if (error && typeof error === 'object' && 'status' in error && typeof error.status === 'number') {
        return error.status === 404;
    }

    const message = getErrorMessage(error).toLowerCase();

    return message.includes('not found') || STRAPI_404_MESSAGE_PATTERN.test(message);
}

/**
 * Lower-case message fragments that identify a stale-build chunk/module load
 * failure across bundlers and browsers:
 * - `failed to load chunk` — Turbopack (`next build` default) ChunkLoadError
 * - `loading chunk` / `chunkloaderror` — webpack ChunkLoadError
 * - `module factory is not available` — Turbopack module missing from the
 *   loaded chunk graph (HTML and chunks from different builds)
 * - `failed to fetch dynamically imported module` (Chromium),
 *   `error loading dynamically imported module` (Firefox),
 *   `importing a module script failed` (Safari) — native `import()` failures
 */
export const STALE_CHUNK_ERROR_SIGNATURES: readonly string[] = [
    'failed to load chunk',
    'loading chunk',
    'chunkloaderror',
    'module factory is not available',
    'failed to fetch dynamically imported module',
    'error loading dynamically imported module',
    'importing a module script failed',
];

/**
 * Detects a stale-build module/chunk loading error: a browser tab that loaded
 * before a deployment tries to load a JS chunk that no longer exists under the
 * new build. No in-page retry can fix this — only a full reload against the
 * current deployment can, since it fetches a fresh HTML shell and chunk graph.
 *
 * Checks the error name as well as the message: Turbopack throws
 * `name = 'ChunkLoadError'` with a message of `Failed to load chunk …`.
 *
 * @param error - The error to check
 * @returns true if the error matches a known stale-chunk signature
 */
export function isStaleChunkError(error: unknown): boolean {
    if (error && typeof error === 'object' && 'name' in error && error.name === 'ChunkLoadError') {
        return true;
    }

    const message = getErrorMessage(error).toLowerCase();

    return STALE_CHUNK_ERROR_SIGNATURES.some((signature) => message.includes(signature));
}

