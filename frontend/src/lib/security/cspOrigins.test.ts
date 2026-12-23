import {afterEach, describe, expect, test, vi} from 'vitest';

import {
    DEFAULT_UMAMI_ORIGIN,
    deriveDownloadCspOrigins,
    deriveUmamiCspOrigin,
    parseDownloadAllowedHosts,
} from './cspOrigins';

afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
});

describe('deriveUmamiCspOrigin', () => {
    test('uses the default origin when unset or empty', () => {
        expect(deriveUmamiCspOrigin(undefined)).toBe(DEFAULT_UMAMI_ORIGIN);
        expect(deriveUmamiCspOrigin('  ')).toBe(DEFAULT_UMAMI_ORIGIN);
    });

    test('accepts a custom HTTPS URL and omits non-HTTPS/invalid values', () => {
        expect(deriveUmamiCspOrigin('https://umami.example.test/path')).toBe('https://umami.example.test');
        expect(deriveUmamiCspOrigin('http://umami.example.test')).toBeNull();
        expect(deriveUmamiCspOrigin('not a url')).toBeNull();
    });
});

describe('download host parsing', () => {
    test('keeps bare HTTPS hostnames, trimmed and deduplicated', () => {
        expect(parseDownloadAllowedHosts(' cdn.example.net, CDN.example.net ,media.example.org ')).toEqual([
            'cdn.example.net',
            'media.example.org',
        ]);
        expect(deriveDownloadCspOrigins('cdn.example.net')).toEqual(['https://cdn.example.net']);
    });

    test('rejects full URLs, schemes and invalid hostnames', () => {
        expect(parseDownloadAllowedHosts('https://cdn.example.net,http://cdn.example.net,cdn.example.net/path,')).toEqual([]);
    });
});

describe('next.config CSP env origins', () => {
    test('derives Umami and download origins from env', async () => {
        vi.resetModules();
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('NEXT_PUBLIC_UMAMI_URL', 'https://umami.example.test');
        vi.stubEnv('PODCAST_DOWNLOAD_ALLOWED_HOSTS', ' cdn.example.net, cdn.example.net, http://bad.example ');
        const {default: nextConfig} = await import('../../../next.config');
        const headers = await nextConfig.headers!();
        const csp = headers
            .find((rule) => rule.source === '/:path*')
            ?.headers.find((header) => header.key === 'Content-Security-Policy')?.value;

        expect(csp).toBeTruthy();
        expect(csp).toContain('https://umami.example.test');
        expect(csp).not.toContain(DEFAULT_UMAMI_ORIGIN);
        expect(csp).toMatch(/media-src[^;]*https:\/\/cdn\.example\.net/);
        expect(csp).toMatch(/connect-src[^;]*https:\/\/cdn\.example\.net/);
        expect(csp).not.toContain('bad.example');
    });

    test('keeps defaults when env overrides are unset', async () => {
        vi.resetModules();
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('NEXT_PUBLIC_UMAMI_URL', '');
        vi.stubEnv('PODCAST_DOWNLOAD_ALLOWED_HOSTS', '');
        const {default: nextConfig} = await import('../../../next.config');
        const headers = await nextConfig.headers!();
        const csp = headers
            .find((rule) => rule.source === '/:path*')
            ?.headers.find((header) => header.key === 'Content-Security-Policy')?.value;

        expect(csp).toContain(DEFAULT_UMAMI_ORIGIN);
    });
});
