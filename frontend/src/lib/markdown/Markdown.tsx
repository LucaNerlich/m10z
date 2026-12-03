import React from 'react';
import ReactMarkdown, {type Components} from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import remarkSmartypants from 'remark-smartypants';
import rehypeExternalLinks from 'rehype-external-links';
import rehypeSlug from 'rehype-slug';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import rehypeUnwrapImages from 'rehype-unwrap-images';

import {joinStrapiBaseUrl} from '@/src/lib/image';
import {Anchor} from '@/src/components/markdown/Anchor';
import {Code} from '@/src/components/markdown/Code';
import {FancyboxClient} from '@/src/components/markdown/FancyboxClient';
import {Heading} from '@/src/components/markdown/Heading';
import {Pre} from '@/src/components/markdown/Pre';
import {Image, type ImageProps} from '@/src/components/markdown/Image';
import {
    enrichMarkdownImages,
    lookupMediaMetadata,
    type MediaIndexFile,
} from '@/src/lib/media/mediaIndex';
import {getMediaIndex} from '@/src/lib/media/mediaIndexSource';

import {preprocessMarkdown} from './preprocess';
import {markdownUrlTransform} from './urlTransform';
import {
    REHYPE_EXTERNAL_LINKS_OPTIONS,
    REHYPE_SANITIZE_SCHEMA,
    REMARK_REHYPE_OPTIONS,
} from './plugins';

export type MarkdownProps = {
    markdown: string;
    className?: string;
};

const REMARK_PLUGINS = [remarkBreaks, remarkGfm, remarkSmartypants];

const COMPONENTS = {
    h1: Heading,
    pre: Pre,
    code: Code,
    img: Image,
    a: Anchor,
} as const;

/**
 * Bind the media index to the image renderer.
 *
 * Both lookups stay on the server: the blur placeholder and the absolute image
 * URL cross the client boundary as props. Resolving the URL here matters because
 * `Image` is a client component and `STRAPI_URL` is server-only — a relative
 * `src` would render one URL on the server and another (or none) after hydration.
 */
export function markdownComponents(index: MediaIndexFile | null): Components {
    return {
        ...COMPONENTS,
        img: (props: ImageProps) => (
            <Image
                {...props}
                src={
                    typeof props.src === 'string'
                        ? joinStrapiBaseUrl(props.src) ?? props.src
                        : props.src
                }
                blurhash={
                    index && typeof props.src === 'string'
                        ? lookupMediaMetadata(index, props.src)?.blurhash
                        : undefined
                }
            />
        ),
    };
}

/**
 * Render sanitised Markdown into a React element.
 *
 * Pipeline: preprocess (custom inline syntax) → enrich inline images with
 * Media Library metadata (`media-index.json`) → ReactMarkdown (remark + rehype
 * + sanitize) → FancyboxClient (image lightbox).
 *
 * Custom syntax and the sanitisation allowlist live in `./preprocess` and
 * `./plugins`; the component itself is the thin shell that wires them.
 */
export async function Markdown({markdown, className}: MarkdownProps) {
    const containerClassName = className
        ? `markdown-content ${className}`
        : 'markdown-content';
    const mediaIndex = await getMediaIndex();
    const source = enrichMarkdownImages(
        preprocessMarkdown(markdown),
        mediaIndex
    );

    return (
        <FancyboxClient className={containerClassName}>
            <ReactMarkdown
                urlTransform={markdownUrlTransform}
                remarkPlugins={REMARK_PLUGINS}
                remarkRehypeOptions={REMARK_REHYPE_OPTIONS}
                rehypePlugins={[
                    rehypeSlug,
                    [rehypeExternalLinks, REHYPE_EXTERNAL_LINKS_OPTIONS],
                    rehypeRaw,
                    [rehypeSanitize, REHYPE_SANITIZE_SCHEMA],
                    rehypeUnwrapImages,
                ]}
                components={markdownComponents(mediaIndex)}
            >
                {source}
            </ReactMarkdown>
        </FancyboxClient>
    );
}
