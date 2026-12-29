const MARKDOWN_STRIPPERS: Array<[RegExp, string]> = [
    // Fenced code blocks close only on the character that opened the fence.
    [/(```|~~~)[\s\S]*?\1/g, ''],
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

    let text = content;
    for (const [pattern, replacement] of MARKDOWN_STRIPPERS) {
        text = text.replace(pattern, replacement);
    }

    const trimmed = text.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
}
