const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})/;
const FENCE_CLOSE_RE = /^ {0,3}(`{3,}|~{3,})\s*$/;

/**
 * Remove fenced code blocks. Fences open at line start with 3+ backticks or
 * tildes and close only on the same character with at least the same length.
 * An unclosed fence runs to the end of the document.
 */
function stripFencedCodeBlocks(markdown: string): string {
    const kept: string[] = [];
    let fence: {char: string; length: number} | null = null;

    for (const line of markdown.split('\n')) {
        if (fence === null) {
            const opening = FENCE_OPEN_RE.exec(line);
            if (opening) {
                fence = {char: opening[1][0], length: opening[1].length};
                continue;
            }
            kept.push(line);
            continue;
        }

        const closing = FENCE_CLOSE_RE.exec(line);
        if (closing && closing[1][0] === fence.char && closing[1].length >= fence.length) {
            fence = null;
        }
    }

    return kept.join('\n');
}

const MARKDOWN_STRIPPERS: Array<[RegExp, string]> = [
    [/^ {4,}.*$/gm, ''],
    [/`[^`]+`/g, ''],
    [/!\[([^\]]*)\]\([^)]+\)/g, '$1'],
    [/\[([^\]]+)\]\([^)]+\)/g, '$1'],
    [/^#{1,6}\s+/gm, ''],
    // Underscore emphasis must not match inside snake_case identifiers.
    [/\*\*([^*]+)\*\*/g, '$1'],
    [/(^|\W)__([^_]+)__(?=\W|$)/g, '$1$2'],
    [/\*([^*]+)\*/g, '$1'],
    [/(^|\W)_([^_]+)_(?=\W|$)/g, '$1$2'],
    [/~~([^~]+)~~/g, '$1'],
    [/^[\s]*[-*+]\s+/gm, ''],
    [/^\s*\d+\.\s+/gm, ''],
    [/^>\s+/gm, ''],
    [/^[-*_]{3,}$/gm, ''],
    // The tag-name requirement keeps comparison operators like `3 < 4`.
    [/<([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g, ''],
];

/**
 * Count the words in Markdown content after stripping its syntax.
 * Returns 0 for null, empty, or non-string input.
 */
export function countWords(content: string | null | undefined): number {
    if (!content || typeof content !== 'string') {
        return 0;
    }

    let text = stripFencedCodeBlocks(content);
    for (const [pattern, replacement] of MARKDOWN_STRIPPERS) {
        text = text.replace(pattern, replacement);
    }

    const trimmed = text.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
}
