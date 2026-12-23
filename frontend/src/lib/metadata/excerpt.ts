const DEFAULT_MAX_CHARS = 155;

const MARKDOWN_STRIPPERS: Array<[RegExp, string]> = [
    [/<[^>]+>/g, ' '],
    [/^>+\s?/gm, ''],
    [/^#{1,6}\s+/gm, ''],
    [/^\s*[-*+]\s+/gm, ''],
    [/^\s*\d+\.\s+/gm, ''],
    [/^[-*_]{3,}\s*$/gm, ' '],
    [/~~(?=\S)([^~]+?)(?<=\S)~~/g, '$1'],
    [/\*\*(?=\S)([\s\S]+?)(?<=\S)\*\*/g, '$1'],
    [/(^|[^\w])__(?=\S)([\s\S]+?)(?<=\S)__(?![\w])/g, '$1$2'],
    [/\*(?=\S)([^*]+?)(?<=\S)\*/g, '$1'],
    [/(^|[^\w])_(?=\S)([\s\S]+?)(?<=\S)_(?![\w])/g, '$1$2'],
];

const CODE_MASK = '\u0000';

/** Replaces inline code spans with sentinels and returns their raw text. */
function maskCodeSpans(input: string): {masked: string; spans: string[]} {
    const spans: string[] = [];
    let masked = '';
    let i = 0;
    while (i < input.length) {
        if (input[i] !== '`') {
            masked += input[i];
            i += 1;
            continue;
        }
        let run = 0;
        while (input[i + run] === '`') run += 1;
        const fence = '`'.repeat(run);
        const close = input.indexOf(fence, i + run);
        if (close === -1) {
            masked += input.slice(i, i + run);
            i += run;
            continue;
        }
        spans.push(input.slice(i + run, close));
        masked += `${CODE_MASK}${spans.length - 1}${CODE_MASK}`;
        i = close + run;
    }
    return {masked, spans};
}

/** Index of the closing `]` for a label starting after `[`, honoring backslash escapes. */
function findLabelEnd(input: string, start: number): number {
    for (let i = start; i < input.length; i += 1) {
        if (input[i] === '\\') {
            i += 1;
            continue;
        }
        if (input[i] === ']') return i;
    }
    return -1;
}

/** Index of the `)` closing a link destination starting after `(`, honoring nesting and escapes. */
function findDestinationEnd(input: string, start: number): number {
    let depth = 1;
    for (let i = start; i < input.length; i += 1) {
        const char = input[i];
        if (char === '\\') {
            i += 1;
            continue;
        }
        if (char === '(') depth += 1;
        else if (char === ')') {
            depth -= 1;
            if (depth === 0) return i;
        }
    }
    return -1;
}

/** Replace Markdown links with their label text and drop images, with balanced destinations. */
function stripLinksAndImages(input: string): string {
    let out = '';
    let i = 0;
    while (i < input.length) {
        const isImage = input[i] === '!' && input[i + 1] === '[';
        const isLink = !isImage && input[i] === '[';
        if (!isImage && !isLink) {
            out += input[i];
            i += 1;
            continue;
        }
        const labelStart = isImage ? i + 2 : i + 1;
        const labelEnd = findLabelEnd(input, labelStart);
        if (labelEnd === -1 || input[labelEnd + 1] !== '(') {
            out += input[i];
            i += 1;
            continue;
        }
        const destinationEnd = findDestinationEnd(input, labelEnd + 2);
        if (destinationEnd === -1) {
            out += input[i];
            i += 1;
            continue;
        }
        if (isLink) out += input.slice(labelStart, labelEnd);
        else out += ' ';
        i = destinationEnd + 1;
    }
    return out;
}

export function stripMarkdown(input: string): string {
    // Fenced blocks are stripped before inline-code masking so the triple-backtick
    // fence is still visible to the fence pattern.
    const withoutFences = input.replace(/```[\s\S]*?```/g, ' ');
    const {masked, spans} = maskCodeSpans(withoutFences);
    let out = stripLinksAndImages(masked);
    for (const [pattern, replacement] of MARKDOWN_STRIPPERS) {
        out = out.replace(pattern, replacement);
    }
    out = out.replace(
        new RegExp(`${CODE_MASK}(\\d+)${CODE_MASK}`, 'g'),
        (_, index: string) => spans[Number(index)] ?? '',
    );
    return out.replace(/\s+/g, ' ').trim();
}

function truncateAtBoundary(input: string, maxChars: number): string {
    if (input.length <= maxChars) return input;
    const slice = input.slice(0, maxChars + 1);
    const lastSpace = slice.lastIndexOf(' ');
    const cut = lastSpace > maxChars * 0.6 ? slice.slice(0, lastSpace) : slice.slice(0, maxChars);
    return `${cut.replace(/[\s.,;:!?-]+$/, '')}…`;
}

/**
 * Derive a short plain-text excerpt from Markdown for use as a meta description fallback.
 *
 * Returns `undefined` if the input is empty after stripping. The output never exceeds
 * `maxChars` plus the trailing ellipsis.
 */
export function deriveExcerpt(markdown: string | null | undefined, maxChars: number = DEFAULT_MAX_CHARS): string | undefined {
    if (!markdown) return undefined;
    const plain = stripMarkdown(markdown);
    if (!plain) return undefined;
    return truncateAtBoundary(plain, maxChars);
}

/**
 * Description fallback chain shared by content pages and JSON-LD generators:
 * an explicit (trimmed) description wins, otherwise an excerpt is derived from
 * the Markdown body.
 */
export function deriveContentDescription(
    description: string | null | undefined,
    markdown: string | null | undefined,
): string | undefined {
    const trimmed = description?.trim();
    if (trimmed) return trimmed;
    return deriveExcerpt(markdown);
}
