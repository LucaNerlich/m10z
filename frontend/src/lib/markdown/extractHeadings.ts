/**
 * Extract the headings a Markdown render will actually produce.
 *
 * Runs the same remark/rehype pipeline as the renderer (minus the React
 * component overrides), so heading ids, text and duplicate suffixes match the
 * DOM exactly. The old regex parser saw raw Markdown: `--`, entities and inline
 * HTML produced a different slug than rehype-slug, and the TOC entry lost its
 * href.
 *
 * Note: h1 headings in article markdown are demoted to h2 by the Heading
 * component; `depth` here is the rendered tree level.
 */

import rehypeExternalLinks from 'rehype-external-links';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import rehypeUnwrapImages from 'rehype-unwrap-images';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import remarkSmartypants from 'remark-smartypants';
import remarkParse from 'remark-parse';
import {unified} from 'unified';

import {
    REHYPE_EXTERNAL_LINKS_OPTIONS,
    REHYPE_SANITIZE_SCHEMA,
    REMARK_REHYPE_OPTIONS,
} from './plugins';
import {preprocessMarkdown} from './preprocess';

export type HeadingItem = {
    /** The id rehype-slug assigned to the rendered heading. */
    id: string;
    /** Rendered text content (entities decoded, formatting applied). */
    text: string;
    /** Heading level in the rendered tree (1-6). */
    depth: number;
};

type HastNode = {
    type?: string;
    tagName?: string;
    value?: unknown;
    properties?: Record<string, unknown>;
    children?: HastNode[];
};

// Same plugin order as `Markdown.tsx`, including the raw-HTML pass, so the
// generated ids cannot drift from the rendered article.
const processor = unified()
    .use(remarkParse)
    .use(remarkBreaks)
    .use(remarkGfm)
    .use(remarkSmartypants)
    .use(remarkRehype, {...REMARK_REHYPE_OPTIONS, allowDangerousHtml: true})
    .use(rehypeSlug)
    .use(rehypeExternalLinks, REHYPE_EXTERNAL_LINKS_OPTIONS)
    .use(rehypeRaw)
    .use(rehypeSanitize, REHYPE_SANITIZE_SCHEMA)
    .use(rehypeUnwrapImages);

function textOf(node: HastNode): string {
    if (node.type === 'text') return typeof node.value === 'string' ? node.value : '';
    if (!node.children) return '';
    return node.children.map(textOf).join('');
}

function collect(node: HastNode, out: HeadingItem[], maxDepth: number): void {
    if (node.type === 'element' && typeof node.tagName === 'string' && /^h[1-6]$/.test(node.tagName)) {
        const depth = Number(node.tagName.slice(1));
        const id = node.properties?.id;
        const text = textOf(node).trim();
        if (depth <= maxDepth && typeof id === 'string' && id.length > 0 && text.length > 0) {
            out.push({id, text, depth});
        }
    }
    for (const child of node.children ?? []) {
        collect(child, out, maxDepth);
    }
}

/**
 * @param markdown - Raw CMS markdown
 * @param maxDepth - Maximum rendered heading depth to include (default: 3)
 */
export function extractHeadings(markdown: string, maxDepth = 3): HeadingItem[] {
    const tree = processor.runSync(
        processor.parse(preprocessMarkdown(markdown)),
    ) as unknown as HastNode;
    const headings: HeadingItem[] = [];
    collect(tree, headings, maxDepth);
    return headings;
}

/**
 * Depth a heading extracted by `extractHeadings` actually renders at.
 *
 * The Markdown renderer demotes `h1` to `h2` so the page keeps a single `h1`
 * (the article title) and leaves deeper levels untouched. A raw markdown
 * depth of 1 therefore renders as `h2`, the same level as a raw depth of 2.
 *
 * @param markdownDepth - Raw ATX heading depth (1-6) as returned by `extractHeadings`
 * @returns Rendered heading depth (2-6)
 */
export function renderedHeadingDepth(markdownDepth: number): number {
    return markdownDepth === 1 ? 2 : markdownDepth;
}
