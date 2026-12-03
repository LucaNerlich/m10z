'use client';

import React, {useEffect, useRef, useState} from 'react';
import Image from 'next/image';
import {isImageHostnameAllowed, resolveStrapiImageUrl} from '@/src/lib/image';
import {ImageWarning} from '@/src/components/ImageWarning';

export type GalleryImageProps = React.ComponentProps<typeof Image> & {
    caption?: string;
    /** Blur placeholder (data URL) from the media index, when available. */
    blurhash?: string;
};

/**
 * Render an image suitable for markdown with Fancybox gallery support.
 *
 * Only images from allowed hostnames should reach this component (routed by
 * `Image.tsx`). The allowlist check below is defence-in-depth.
 */
export function GalleryImage({src, alt = '', style, caption, blurhash, ...props}: GalleryImageProps) {
    // Track which src failed, so a revalidated image in the same slot retries.
    const [failedSrc, setFailedSrc] = useState<string | null>(null);
    const anchorRef = useRef<HTMLAnchorElement | null>(null);

    const source = typeof src === 'string' && src.length > 0 ? src : null;
    const url = source ? resolveStrapiImageUrl(source) : null;

    // A 404 that completes before hydration never fires this component's
    // onError. Check the already-loaded image once after mount and on src change.
    useEffect(() => {
        if (!url || failedSrc === url || /\.svg(\?|$)/i.test(url)) return;
        const img = anchorRef.current?.querySelector('img');
        if (img?.getAttribute('src') && img.complete && img.naturalWidth === 0) {
            setFailedSrc(url);
        }
    }, [url, failedSrc]);

    if (!url || !isImageHostnameAllowed(url)) {
        return null;
    }

    if (failedSrc === url) {
        return <ImageWarning src={url} alt={alt} reason="load-error" />;
    }

    const combinedStyle: React.CSSProperties = {
        display: 'inline-block',
        width: '100%',
        touchAction: 'manipulation',
        cursor: 'pointer',
        ...style,
    };

    const ariaLabel = caption ? `Bild anzeigen: ${alt || caption}` : `Bild anzeigen: ${alt || 'Galeriebild'}`;

    const {title, ...restProps} = props;

    return (
        <a
            ref={anchorRef}
            href={url}
            data-fancybox="article-gallery"
            aria-label={ariaLabel}
            data-caption={caption}
            style={combinedStyle}
        >
            <Image
                {...restProps}
                src={url}
                alt={alt}
                title={caption ?? title}
                width={props.width ?? 1200}
                height={props.height ?? 675}
                sizes={props.sizes ?? '(max-width: 900px) 100vw, 800px'}
                placeholder={blurhash ? 'blur' : 'empty'}
                blurDataURL={blurhash}
                onError={() => setFailedSrc(url)}
            />
        </a>
    );
}

