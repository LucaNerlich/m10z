import {type Server} from 'http';
import {generateMissingBlurhashes} from '../src/cron/blurhash';
import {generateMissingWordCounts} from '../src/cron/wordcount';
import {rebuildSearchIndex} from '../src/cron/searchIndex';
import {publishScheduledEntries} from '../src/cron/scheduledPublish';

/**
 * Configures HTTP server timeout settings to prevent premature socket closure
 * during SSR requests.
 *
 * These timeout properties must be set on the Server instance after creation,
 * as they are not options that can be passed to http.createServer().
 * See: https://nodejs.org/api/http.html#serverkeepalivetimeout
 *
 * Timeout relationships:
 * - keepAliveTimeout: Duration the server keeps a connection open after responding,
 *   waiting for the next request. Set to 65 seconds to align with client expectations
 *   and prevent premature socket closure during SSR requests.
 *
 * - headersTimeout: Maximum time the server waits to receive complete HTTP headers.
 *   Set to 66 seconds (1 second more than keepAliveTimeout) to ensure headers are
 *   received before the keep-alive timeout expires.
 *
 * - requestTimeout: Maximum time to receive the entire request (headers plus body).
 *   Multipart uploads allow up to 2 GB, so this must cover a slow but legitimate
 *   transfer (30 minutes is about 10 Mbps for a 2 GB file), not just SSR latency.
 *   Slowloris protection comes from headersTimeout, which still bounds the header phase.
 *
 * @param server - The HTTP server instance to configure
 */
export function configureServerTimeouts(server: Server): void {
    server.keepAliveTimeout = 65000; // 65 seconds
    server.headersTimeout = 66000; // 66 seconds
    server.requestTimeout = 30 * 60 * 1000; // 30 minutes
}

export default ({env}: any) => ({
    host: env('HOST', '0.0.0.0'),
    port: env.int('PORT', 1337),
    /**
     * Trust the reverse proxy that terminates TLS. Koa then reads the
     * proxy-appended X-Forwarded-For hop and X-Forwarded-Proto, so rate-limit
     * keys are per client and `ctx.request.secure` is true. Gated so a directly
     * reachable Strapi port cannot be told a spoofed IP or protocol; set
     * TRUST_PROXY=true (the default in production) only behind that proxy.
     */
    proxy: env.bool('TRUST_PROXY', process.env.NODE_ENV === 'production')
        ? {koa: true, ipHeader: 'X-Forwarded-For', maxIpsCount: 1}
        : false,
    app: {
        keys: env.array('APP_KEYS'),
    },
    /**
     * Built-in MCP server (Strapi 5.47+). Opt-in via STRAPI_MCP_ENABLED.
     * Authenticates with Admin tokens; endpoint is POST /mcp.
     * @see https://docs.strapi.io/cms/features/strapi-mcp-server
     */
    mcp: {
        enabled: env.bool('STRAPI_MCP_ENABLED', false),
    },
    /**
     * HTTP server configuration.
     * Note: Timeout settings (keepAliveTimeout, headersTimeout, requestTimeout) are
     * Server instance properties that must be set after the server is created.
     * They are configured in src/index.ts register() hook via configureServerTimeouts().
     * See: https://docs.strapi.io/dev-docs/configurations/server#http
     */
    http: {
        serverOptions: {
            // Additional server options can be added here if needed
            // Timeout properties are set on the server instance in src/index.ts
        },
    },
    logger: {
        // https://docs.strapi.io/cms/migration/v4-to-v5/breaking-changes/server-default-log-level#manual-migration
        config: {
            level: env('LOG_LEVEL', 'debug'),
        },
    },
    cron: {
        enabled: true,
        tasks: {
            // Generate blurhash for images missing it - runs once nightly
            generateMissingBlurhashes: {
                task: generateMissingBlurhashes,
                options: {
                    rule: '0 3 * * *', // Run nightly at 03:00 (server local time)
                },
            },
            // Generate wordCount for articles and podcasts missing it - runs once nightly.
            // Patches published rows in place; does not call publish() on live content.
            generateMissingWordCounts: {
                task: generateMissingWordCounts,
                options: {
                    rule: '15 3 * * *', // Run nightly at 03:15 (server local time)
                },
            },
            // Rebuild search index - runs once nightly
            rebuildSearchIndex: {
                task: rebuildSearchIndex,
                options: {
                    rule: '30 3 * * *', // Run nightly at 03:30 (server local time)
                },
            },
            // Publish scheduled drafts whose root `date` has arrived
            publishScheduledEntries: {
                task: publishScheduledEntries,
                options: {
                    rule: '*/15 * * * *', // Every 15 minutes
                },
            },
        },
    },
});
