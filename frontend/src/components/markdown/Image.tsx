'use client';

import React from 'react';
import {isImageHostnameAllowed, resolveStrapiImageUrl} from '@/src/lib/image';
import {ImageWarning} from '@/src/components/ImageWarning';
import {GalleryImage} from './GalleryImage';

export type ImageProps = React.ComponentProps<'img'> & {
    /** Blur placeholder (data URL) from the media index, when available. */
    blurhash?: string;
};

/**
 * Route markdown images between gallery-enabled and plain display.
 *
 * - Authorized image hostnames (allowlist in `lib/image/hostnames.ts`) render
 *   via `GalleryImage` with Fancybox integration and a load-error fallback.
 * - External/unauthorized hostnames render an `ImageWarning`.
 *
 * @param src - Image source URL or path; if missing or not a string, the component returns `null`
 * @param alt - Alternate text for the image (defaults to an empty string)
 * @param blurhash - Precomputed blur placeholder from the media index
 */
export function Image({src, alt = '', title, blurhash}: ImageProps) {
    if (!src || typeof src !== 'string') return null;

    let url: string;
    try {
        url = resolveStrapiImageUrl(src);
    } catch {
        // STRAPI_URL (or NEXT_PUBLIC_STRAPI_URL) is unset, so relative media
        // URLs cannot be resolved. Render genuinely same-origin paths
        // unoptimized instead of crashing the article; protocol-relative,
        // backslash and control-character variants stay blocked.
        const base = 'https://same-origin.invalid';
        let sameOrigin = false;
        try {
            sameOrigin = src.startsWith('/') && new URL(src, base).origin === base;
        } catch {
            sameOrigin = false;
        }
        if (sameOrigin) {
            return <img src={src} alt={alt} title={title} />;
        }
        return <ImageWarning src={src} alt={alt} reason="unauthorized" />;
    }

    if (isImageHostnameAllowed(url)) {
        return <GalleryImage src={url} alt={alt} caption={title} title={title} blurhash={blurhash} />;
    }

    return <ImageWarning src={url} alt={alt} reason="unauthorized" />;
}
