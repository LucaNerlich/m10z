export const DEFAULT_UMAMI_ORIGIN = 'https://umami.m10z.de';

/** Derive the Umami script/connect CSP origin from an HTTPS URL or the production default. */
export function deriveUmamiCspOrigin(raw: string | undefined): string | null {
    const value = raw?.trim() || DEFAULT_UMAMI_ORIGIN;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' ? url.origin : null;
    } catch {
        return null;
    }
}

/**
 * Parse the comma-separated `PODCAST_DOWNLOAD_ALLOWED_HOSTS` value into normalized bare
 * hostnames, matching what the download route's HTTPS host allowlist accepts.
 */
export function parseDownloadAllowedHosts(raw: string | undefined): string[] {
    const hosts = new Set<string>();
    for (const entry of (raw ?? '').split(',')) {
        const host = entry.trim().toLowerCase();
        if (!host || host.includes('://') || host.includes('/') || host.includes(':') || host.includes('@')) {
            continue;
        }
        try {
            const url = new URL(`https://${host}`);
            if (url.hostname === host && url.port === '' && url.pathname === '/' && !url.search && !url.hash) {
                hosts.add(host);
            }
        } catch {
            // Ignore unparseable entries.
        }
    }
    return [...hosts];
}

/** Derive the `https://<host>` origins the download route can redirect to, for CSP. */
export function deriveDownloadCspOrigins(raw: string | undefined): string[] {
    return parseDownloadAllowedHosts(raw).map((host) => `https://${host}`);
}
