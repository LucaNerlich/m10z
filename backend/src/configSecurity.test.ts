import {describe, expect, test} from 'vitest';

import databaseConfig from '../config/database';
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

describe('database config', () => {
    test('builds the postgres connection with SSL verification on by default', () => {
        const {connection} = databaseConfig({env: makeEnv({DATABASE_SSL: 'true'})});
        expect(connection.client).toBe('postgres');
        expect(connection.connection.ssl).toMatchObject({rejectUnauthorized: true});
        expect(connection.pool).toMatchObject({min: 2, max: 25});
    });
});
