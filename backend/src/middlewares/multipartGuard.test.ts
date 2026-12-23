import {afterEach, describe, expect, test, vi} from 'vitest';

import multipartGuard, {hasMultipartContentType, isMultipartUploadPath} from './multipartGuard';
import middlewares from '../../config/middlewares';

describe('isMultipartUploadPath', () => {
    test('accepts the content-API and admin upload endpoints', () => {
        expect(isMultipartUploadPath('/api/upload')).toBe(true);
        expect(isMultipartUploadPath('/api/upload/')).toBe(true);
        expect(isMultipartUploadPath('/upload')).toBe(true);
        expect(isMultipartUploadPath('/upload/')).toBe(true);
        expect(isMultipartUploadPath('/upload/files')).toBe(true);
        expect(isMultipartUploadPath('/upload/files/12')).toBe(true);
        expect(isMultipartUploadPath('/upload/files/12/replace')).toBe(true);
        expect(isMultipartUploadPath('/admin/project-settings')).toBe(true);
    });

    test('rejects every other path, including nested lookalikes', () => {
        expect(isMultipartUploadPath('/api/articles')).toBe(false);
        expect(isMultipartUploadPath('/api/articles/upload')).toBe(false);
        expect(isMultipartUploadPath('/api/upload/files')).toBe(false);
        expect(isMultipartUploadPath('/upload/anything')).toBe(false);
        expect(isMultipartUploadPath('/upload/filesx')).toBe(false);
        expect(isMultipartUploadPath('/')).toBe(false);
    });

    test('is registered before the body parser', () => {
        const names = middlewares.map((entry) =>
            typeof entry === 'string' ? entry : entry.name,
        );
        expect(names).toContain('global::multipartGuard');
        expect(names).toContain('strapi::body');
        expect(names.indexOf('global::multipartGuard')).toBeLessThan(
            names.indexOf('strapi::body'),
        );
    });

    test('honours a custom API prefix', () => {
        expect(isMultipartUploadPath('/cms/upload', '/cms')).toBe(true);
        expect(isMultipartUploadPath('/api/upload', '/cms')).toBe(false);
    });
});

describe('hasMultipartContentType', () => {
    test('matches with or without a boundary and in any case', () => {
        expect(hasMultipartContentType('multipart/form-data; boundary=abc')).toBe(true);
        expect(hasMultipartContentType('Multipart/Form-Data')).toBe(true);
        expect(hasMultipartContentType(['multipart/form-data'])).toBe(true);
        expect(hasMultipartContentType('application/json')).toBe(false);
        expect(hasMultipartContentType(undefined)).toBe(false);
    });
});

describe('multipartGuard middleware', () => {
    function makeCtx(path: string, contentType?: string, authorization?: string) {
        const headers: Record<string, string> = {};
        if (contentType) headers['content-type'] = contentType;
        if (authorization) headers.authorization = authorization;
        return {
            path,
            request: {headers},
        };
    }

    function useStrapi(
        options: {
            expiredApiToken?: boolean;
            apiTokenType?: string;
            apiTokenPermissions?: string[];
            blockedUser?: boolean;
        } = {},
    ) {
        (globalThis as {strapi?: unknown}).strapi = {
            sessionManager: () => ({
                validateAccessToken: (token: string) => ({
                    isValid: token === 'admin-token',
                    payload: {sessionId: 'session-1'},
                }),
                isSessionActive: async (sessionId: string) => sessionId === 'session-1',
            }),
            plugin: () => ({
                service: (name: string) =>
                    name === 'jwt'
                        ? {
                              verify: async (token: string) =>
                                  token === 'user-token' ? {id: 7} : (() => {
                                      throw new Error('invalid jwt');
                                  })(),
                          }
                        : null,
            }),
            db: {
                query: () => ({
                    findOne: async () => ({
                        blocked: options.blockedUser === true,
                        confirmed: true,
                    }),
                }),
            },
            service: (uid: string) => {
                if (uid !== 'admin::api-token-content-api') return null;
                return {
                    hash: (token: string) => `hash:${token}`,
                    getByAccessKey: async (hash: string) => {
                        if (hash !== 'hash:api-token') return null;
                        return {
                            expiresAt: options.expiredApiToken
                                ? new Date(Date.now() - 60_000).toISOString()
                                : null,
                            type: options.apiTokenType ?? 'full-access',
                            permissions: options.apiTokenPermissions ?? null,
                        };
                    },
                };
            },
        };
    }

    afterEach(() => {
        delete (globalThis as {strapi?: unknown}).strapi;
    });

    test('rejects multipart before the body parser on a public route', async () => {
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/articles', 'multipart/form-data; boundary=abc');

        await multipartGuard()(ctx, next);

        expect(next).not.toHaveBeenCalled();
        expect(ctx.status).toBe(413);
    });

    test('rejects an anonymous upload before buffering', async () => {
        useStrapi();
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/upload', 'multipart/form-data; boundary=abc');

        await multipartGuard()(ctx, next);

        expect(next).not.toHaveBeenCalled();
        expect(ctx.status).toBe(401);
    });

    test('lets a verified admin session upload through', async () => {
        useStrapi();
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/upload', 'multipart/form-data; boundary=abc', 'Bearer admin-token');

        await multipartGuard()(ctx, next);

        expect(next).toHaveBeenCalledTimes(1);
        expect(ctx.status).toBeUndefined();
    });

    test('lets a verified content-API token upload through', async () => {
        useStrapi();
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/upload', 'multipart/form-data; boundary=abc', 'Bearer api-token');

        await multipartGuard()(ctx, next);

        expect(next).toHaveBeenCalledTimes(1);
        expect(ctx.status).toBeUndefined();
    });

    test('lets a verified users-permissions JWT upload through', async () => {
        useStrapi();
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/upload', 'multipart/form-data; boundary=abc', 'Bearer user-token');

        await multipartGuard()(ctx, next);

        expect(next).toHaveBeenCalledTimes(1);
        expect(ctx.status).toBeUndefined();
    });

    test('rejects a blocked users-permissions user', async () => {
        useStrapi({blockedUser: true});
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/upload', 'multipart/form-data; boundary=abc', 'Bearer user-token');

        await multipartGuard()(ctx, next);

        expect(next).not.toHaveBeenCalled();
        expect(ctx.status).toBe(401);
    });

    test('rejects a read-only content-API token', async () => {
        useStrapi({apiTokenType: 'read-only'});
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/upload', 'multipart/form-data; boundary=abc', 'Bearer api-token');

        await multipartGuard()(ctx, next);

        expect(next).not.toHaveBeenCalled();
        expect(ctx.status).toBe(401);
    });

    test('lets a custom token with the upload action through', async () => {
        useStrapi({
            apiTokenType: 'custom',
            apiTokenPermissions: ['plugin::upload.content-api.upload'],
        });
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/upload', 'multipart/form-data; boundary=abc', 'Bearer api-token');

        await multipartGuard()(ctx, next);

        expect(next).toHaveBeenCalledTimes(1);
        expect(ctx.status).toBeUndefined();
    });

    test('rejects an unverifiable token', async () => {
        useStrapi();
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/upload', 'multipart/form-data; boundary=abc', 'Bearer forged');

        await multipartGuard()(ctx, next);

        expect(next).not.toHaveBeenCalled();
        expect(ctx.status).toBe(401);
    });

    test('rejects an expired content-API token', async () => {
        useStrapi({expiredApiToken: true});
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/upload', 'multipart/form-data; boundary=abc', 'Bearer api-token');

        await multipartGuard()(ctx, next);

        expect(next).not.toHaveBeenCalled();
        expect(ctx.status).toBe(401);
    });

    test('leaves non-multipart bodies alone', async () => {
        const next = vi.fn(async () => 'parsed');
        const ctx = makeCtx('/api/articles', 'application/json');

        await multipartGuard()(ctx, next);

        expect(next).toHaveBeenCalledTimes(1);
    });
});
