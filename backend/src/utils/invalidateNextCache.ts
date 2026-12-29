/**
 * Notify Next.js to invalidate cached content for a specific entity mutation.
 *
 * Security:
 * - Uses a shared secret header (do not log it).
 * - Uses HTTPS URL from env (or local dev).
 * - Fails open: never blocks Strapi's write path if Next is unreachable.
 *
 * Payload shape is defined in `shared/strapi-contract/invalidationEvent.ts`.
 */

import type {InvalidationEvent} from '../shared/contracts/strapi-contract/invalidationEvent';
import {type StrapiLogger} from '../types/middleware';
import {isValidBaseDomain} from './envChecks';

type Logger = Partial<Pick<StrapiLogger, 'info' | 'warn'>>;

function getEnv(name: string): string | undefined {
    const v = process.env[name];
    return v && v.length > 0 ? v : undefined;
}

function getNextBaseUrl(): string {
    const url = getEnv('FRONTEND_URL');
    if (!url) {
        // The localhost default is a development convenience only. In production
        // a missing FRONTEND_URL would silently POST the shared secret to
        // http://localhost:3000 and drop every invalidation, so fail loudly. The
        // queue catches this and treats the event as undelivered.
        if (process.env.NODE_ENV === 'production') {
            throw new Error('FRONTEND_URL is required in production (Next cache invalidation target).');
        }
        return 'http://localhost:3000';
    }
    const normalized = url.replace(/\/+$/, '');

    // `/api/invalidate` is appended to this value, so a path, query, or fragment
    // silently relocates the endpoint and every event 404s.
    if (!isValidBaseDomain(url)) {
        throw new Error(
            `Invalid FRONTEND_URL: "${normalized}". Expected an absolute http(s) origin without a path or query.`,
        );
    }

    // The request carries the invalidation secret as a header, so a plaintext
    // target would expose a credential that can replay cache busts.
    if (process.env.NODE_ENV === 'production' && new URL(normalized).protocol !== 'https:') {
        throw new Error('FRONTEND_URL must use https in production (Next cache invalidation target).');
    }

    // Canonical origin: strips dot segments and backslashes that survive the
    // slash-only pathname check (e.g. `https://m10z.de//.`), so the composed
    // target can never become `//api/invalidate`.
    return new URL(normalized).origin;
}

function getSecret(): string | undefined {
    return getEnv('STRAPI_INVALIDATION_SECRET');
}

function formatErrorForLog(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function describeEvent(event: InvalidationEvent): string {
    return `${event.type}:${event.action}${event.slug ? `:${event.slug}` : ''}`;
}

export type InvalidationOutcome = 'delivered' | 'retry' | 'drop';

/**
 * POST an entity-level invalidation event to the frontend, with retry.
 *
 * `drop` is terminal: the frontend answered a 4xx (or no secret is configured),
 * so the same event will never be accepted. `retry` is transient: 5xx or a
 * network failure after the attempts.
 */
export async function postInvalidationEvent(
    event: InvalidationEvent,
    logger?: Logger,
    maxRetries: number = 3,
): Promise<InvalidationOutcome> {
    const log = {
        info: (msg: string) => (logger?.info ? logger.info(msg) : console.log(msg)),
        warn: (msg: string) => (logger?.warn ? logger.warn(msg) : console.warn(msg)),
    };

    const base = getNextBaseUrl();
    const secret = getSecret();
    if (!secret) {
        log.warn('Missing STRAPI_INVALIDATION_SECRET; skipping Next invalidation');
        return 'drop';
    }

    const url = `${base}/api/invalidate`;
    const retryDelays = [1000, 2000, 4000];
    const delayFor = (attempt: number): number => retryDelays[attempt] ?? retryDelays[retryDelays.length - 1];
    const label = describeEvent(event);

    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    'x-m10z-invalidation-secret': secret,
                },
                body: JSON.stringify(event),
                signal: AbortSignal.timeout(10000),
                // Never follow redirects: the secret header would be replayed to
                // whatever host responds (e.g. under a misconfigured http:// URL).
                redirect: 'error',
            });

            await res.body?.cancel().catch(() => {});

            if (!res.ok) {
                if (res.status >= 500) {
                    if (attempt < maxRetries - 1) {
                        log.warn(`Next invalidation failed (${label}): ${res.status} ${res.statusText}. Retrying in ${delayFor(attempt)}ms...`);
                        await delay(delayFor(attempt));
                        continue;
                    }
                    log.warn(`Next invalidation failed (${label}): ${res.status} ${res.statusText}`);
                    return 'retry';
                }
                log.warn(`Next invalidation failed (${label}): ${res.status} ${res.statusText}`);
                return 'drop';
            }

            log.info(`Next invalidation successful (${label})`);
            return 'delivered';
        } catch (err) {
            if (attempt < maxRetries - 1) {
                log.warn(
                    `Next invalidation request error (${label}), attempt ${attempt + 1}/${maxRetries}. Retrying in ${delayFor(attempt)}ms... Cause: ${formatErrorForLog(err)}`,
                );
                await delay(delayFor(attempt));
                continue;
            }
            log.warn(`Next invalidation request failed after ${maxRetries} attempts (${label}). Cause: ${formatErrorForLog(err)}`);
            return 'retry';
        }
    }

    return 'retry';
}
