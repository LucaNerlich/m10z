'use client';

import React, {useEffect} from 'react';
import Script from 'next/script';
import {usePathname} from 'next/navigation';

/**
 * Drop preview payloads at the tracker source. A reload after the route change
 * is too late: the tracker emits the SPA pageview on pushState first, and if it
 * has not executed yet no reload happens at all.
 *
 * The tracker reads this hook on every send. It is assigned in an effect rather
 * than rendered as a script: a script inserted by a client render never runs.
 */
export function umamiBeforeSend(
    _type: string,
    payload: {url?: string},
): unknown {
    try {
        const url = new URL(payload?.url ?? '', window.location.origin);
        if (url.pathname === '/preview' || url.pathname.startsWith('/preview/')) {
            return false;
        }
    } catch {
        // A malformed payload is left to the tracker.
    }
    return payload;
}

export default function UmamiAnalytics(): React.ReactElement {
    const pathname = usePathname();
    const websiteId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
    const umamiUrl = process.env.NEXT_PUBLIC_UMAMI_URL || 'https://umami.m10z.de';
    const sampleRate = process.env.NEXT_PUBLIC_UMAMI_SAMPLE_RATE || '0.25';
    const maskLevel = process.env.NEXT_PUBLIC_UMAMI_MASK_LEVEL || 'moderate';
    const maxDuration = process.env.NEXT_PUBLIC_UMAMI_MAX_DURATION || '300000';
    const isPreview = pathname?.startsWith('/preview') ?? false;

    useEffect(() => {
        // Assign the hook before the async tracker executes. This also covers a
        // document that first loads on /preview, where no script is rendered.
        (window as {__m10zBeforeSend?: typeof umamiBeforeSend}).__m10zBeforeSend = umamiBeforeSend;
    }, []);

    useEffect(() => {
        // next/script never removes an injected script, so a tracker loaded on a
        // normal page survives a client-side navigation into /preview. A hard
        // reload drops it; a fresh preview load has no tracker, so this cannot loop.
        // This tears down the recorder; the tracker pageview is filtered above.
        if (isPreview && (window as {umami?: unknown}).umami) {
            window.location.reload();
        }
    }, [isPreview]);

    // Preview URLs carry a bearer token in the query string and render unpublished
    // drafts; the tracker pageview must never record either.
    if (isPreview) {
        return <></>;
    }

    if (!websiteId) {
        return <></>;
    }

    return (
        <>
            <Script
                async
                src={`${umamiUrl}/script.js`}
                data-website-id={websiteId}
                data-do-not-track="true"
                data-before-send="__m10zBeforeSend"
                // Never send the query string: a preview token must not reach analytics.
                data-exclude-search="true"
            />
            <Script
                async
                src={`${umamiUrl}/recorder.js`}
                data-website-id={websiteId}
                data-sample-rate={sampleRate}
                data-mask-level={maskLevel}
                data-max-duration={maxDuration}
                data-do-not-track="true"
                data-exclude-search="true"
            />
        </>
    );
}
