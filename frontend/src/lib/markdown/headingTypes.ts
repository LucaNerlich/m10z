/**
 * Light heading contract shared by the server extractor and the client TOC.
 *
 * Kept out of `extractHeadings.ts` so importing the type or the depth mapping
 * into a client component does not pull the remark/rehype pipeline into the
 * browser bundle.
 */

export type HeadingItem = {
    /** The id rehype-slug assigned to the rendered heading. */
    id: string;
    /** Rendered text content (entities decoded, formatting applied). */
    text: string;
    /** Raw Markdown heading level (1-6), before the h1 to h2 demotion. */
    depth: number;
};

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
