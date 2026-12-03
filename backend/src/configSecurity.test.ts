import {afterEach, describe, expect, test, vi} from 'vitest';

import adminConfig from '../config/admin';
import serverConfig from '../config/server';

type EnvValues = Record<string, string | undefined>;

function makeEnv(values: EnvValues) {
    const read = (name: string, fallback?: unknown) => values[name] ?? fallback;
    const env = ((name: string, fallback?: unknown) => read(name, fallback)) as {
        (name: string, fallback?: unknown): unknown;
        bool: (name: string, fallback?: boolean) => boolean;
        int: (name: string, fallback?: number) => number;
        array: (name: string, fallback?: unknown) => unknown;
    };
    env.bool = (name: string, fallback = false) => {
        const value = values[name];
        if (value === undefined) return fallback;
        return value === 'true' || value === '1';
    };
    env.int = (name: string, fallback = 0) => Number(values[name] ?? fallback);
    env.array = (name: string, fallback?: unknown) =>
        values[name] === undefined ? fallback : values[name]!.split(',');
    return env;
}

describe('server proxy config', () => {
    test('does not trust proxy headers by default', () => {
        const config = serverConfig({env: makeEnv({NODE_ENV: 'production'})});
        expect(config.proxy).toBe(false);
    });

    test('trusts the proxy only when TRUST_PROXY is set', () => {
        const config = serverConfig({env: makeEnv({TRUST_PROXY: 'true'})});
        expect(config.proxy).toEqual({
            koa: true,
            ipHeader: 'X-Forwarded-For',
            maxIpsCount: 1,
        });
    });
});

describe('admin cookie config', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    test('marks the refresh cookie Secure in production by default', () => {
        vi.stubEnv('NODE_ENV', 'production');
        const config = adminConfig({env: makeEnv({NODE_ENV: 'production'})});
        expect(config.auth.cookie.secure).toBe(true);
    });

    test('honours ADMIN_COOKIE_SECURE=false', () => {
        vi.stubEnv('NODE_ENV', 'production');
        const config = adminConfig({
            env: makeEnv({NODE_ENV: 'production', ADMIN_COOKIE_SECURE: 'false'}),
        });
        expect(config.auth.cookie.secure).toBe(false);
    });

    test('leaves the cookie non-Secure outside production', () => {
        vi.stubEnv('NODE_ENV', 'development');
        const config = adminConfig({env: makeEnv({NODE_ENV: 'development'})});
        expect(config.auth.cookie.secure).toBe(false);
    });
});
