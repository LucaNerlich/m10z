/**
 * Pre-body multipart guard.
 *
 * `strapi::body` parses multipart bodies on every path before routing and auth
 * run, with a global `formidable.maxFileSize` sized for podcast uploads. That
 * makes the upload allowance remotely reachable without credentials, and a
 * request rejected later by auth/routing can leave its temp file behind.
 *
 * This middleware runs *before* `strapi::body`. It rejects multipart requests
 * that target anything but the upload endpoint, and it requires a credential
 * it can verify (admin session access token or content-API token) before the
 * upload paths are allowed to buffer. JSON and urlencoded bodies are untouched.
 */

type MultipartGuardContext = {
    path: string;
    request: {headers: Record<string, string | string[] | undefined>};
    status?: number;
    body?: unknown;
};

type UploadAuthStrapi = {
    sessionManager?: (type: 'admin') => {
        validateAccessToken?: (token: string) => {isValid?: boolean; payload?: {sessionId?: string}};
        isSessionActive?: (sessionId: string) => Promise<boolean>;
    };
    service?: (uid: string) => {
        hash?: (token: string) => string;
        getByAccessKey?: (hash: string) => Promise<{
            expiresAt?: string | null;
            type?: string | null;
            permissions?: string[] | null;
        } | null>;
    } | null;
    plugin?: (name: string) => {
        service?: (name: string) => {verify?: (token: string) => Promise<unknown> | unknown} | null;
    } | null;
    db?: {
        query?: (uid: string) => {
            findOne?: (args: unknown) => Promise<{blocked?: boolean; confirmed?: boolean} | null>;
        } | null;
    };
};

const UPLOAD_ACTION = 'plugin::upload.content-api.upload';

/**
 * Paths allowed to carry a multipart body. The content-API upload endpoint is
 * `${apiPrefix}/upload`; the admin Media Library uses `/upload/files` (create),
 * `/upload/files/:id` (metadata updates) and `/upload/files/:id/replace`, and
 * the admin project settings accept the logo upload. Everything else is
 * rejected before the body parser.
 */
export function isMultipartUploadPath(path: string, apiPrefix = '/api'): boolean {
    const normalized = path.replace(/\/+$/, '');
    return (
        normalized === '/upload' ||
        normalized === `${apiPrefix}/upload` ||
        normalized === '/upload/files' ||
        /^\/upload\/files\/[^/]+$/.test(normalized) ||
        /^\/upload\/files\/[^/]+\/replace$/.test(normalized) ||
        normalized === '/admin/project-settings'
    );
}

export function hasMultipartContentType(contentType: string | string[] | undefined): boolean {
    const value = Array.isArray(contentType) ? contentType[0] : contentType;
    return typeof value === 'string' && value.toLowerCase().includes('multipart/form-data');
}

function bearerToken(headers: Record<string, string | string[] | undefined>): string | null {
    const raw = headers.authorization;
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value !== 'string') return null;
    const parts = value.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
    return parts[1] || null;
}

function getStrapi(): UploadAuthStrapi | undefined {
    return (globalThis as {strapi?: UploadAuthStrapi}).strapi;
}

/**
 * Verify the bearer token against the admin session manager, the
 * users-permissions JWT (the Authenticated role may upload), and finally the
 * content-API token store. Anything unverifiable is rejected before the body
 * parser runs, so an anonymous caller cannot force the 2 GB buffer.
 */
export async function hasVerifiedUploadCredential(token: string | null): Promise<boolean> {
    if (!token) return false;
    const strapi = getStrapi();
    if (!strapi) return false;

    const manager = strapi.sessionManager?.('admin');
    if (manager?.validateAccessToken) {
        try {
            const result = manager.validateAccessToken(token);
            if (result?.isValid && result.payload?.sessionId) {
                const active = await manager.isSessionActive?.(result.payload.sessionId);
                if (active) return true;
            }
        } catch {
            // Fall through to the API-token check.
        }
    }

    const jwtService = strapi.plugin?.('users-permissions')?.service?.('jwt');
    if (jwtService?.verify) {
        try {
            const payload = (await jwtService.verify(token)) as {id?: string | number} | null;
            const id = payload?.id;
            if (id !== undefined && id !== null) {
                const user = await strapi.db
                    ?.query?.('plugin::users-permissions.user')
                    ?.findOne?.({where: {id}});
                if (user && user.blocked !== true && user.confirmed !== false) return true;
            }
        } catch {
            // Not a users-permissions JWT; fall through to the API-token check.
        }
    }

    const apiTokenService = strapi.service?.('admin::api-token-content-api');
    if (apiTokenService?.hash && apiTokenService.getByAccessKey) {
        try {
            const apiToken = await apiTokenService.getByAccessKey(apiTokenService.hash(token));
            if (!apiToken) return false;
            if (apiToken.expiresAt && new Date(apiToken.expiresAt).getTime() <= Date.now()) {
                return false;
            }
            // A read-only token must not buy the multi-gigabyte buffer.
            const mayUpload =
                apiToken.type === 'full-access' ||
                (apiToken.type === 'custom' &&
                    Array.isArray(apiToken.permissions) &&
                    apiToken.permissions.includes(UPLOAD_ACTION));
            return mayUpload;
        } catch {
            return false;
        }
    }

    return false;
}

function reject(ctx: MultipartGuardContext, status: number, message: string): void {
    ctx.status = status;
    ctx.body = {
        error: {
            status,
            name: status === 401 ? 'UnauthorizedError' : 'PayloadTooLargeError',
            message,
        },
    };
}

export default function multipartGuard() {
    return async (ctx: MultipartGuardContext, next: () => Promise<unknown>): Promise<unknown> => {
        if (!hasMultipartContentType(ctx.request.headers?.['content-type'])) {
            return next();
        }

        if (!isMultipartUploadPath(ctx.path)) {
            reject(ctx, 413, 'Multipart uploads are only accepted on the upload endpoint.');
            return;
        }

        const verified = await hasVerifiedUploadCredential(bearerToken(ctx.request.headers));
        if (!verified) {
            reject(ctx, 401, 'Uploads require a valid admin session or content-API token.');
            return;
        }

        return next();
    };
}
