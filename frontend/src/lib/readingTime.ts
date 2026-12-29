import {countWords} from '@/src/lib/shared/contracts/markdown/countWords';

const WORDS_PER_MINUTE = 250;

/**
 * Returns a compact reading time string without the "Lesezeit" suffix.
 * E.g. "~3 Min." instead of "~3 Min. Lesezeit".
 */
export function calculateReadingTimeCompact(
    markdownOrWordCount: string | number | null | undefined,
): string {
    const wordCount =
        typeof markdownOrWordCount === 'number' ? markdownOrWordCount : countWords(markdownOrWordCount);
    const minutes = Math.ceil(wordCount / WORDS_PER_MINUTE);
    return minutes < 1 ? '< 1 Min.' : `~${minutes} Min.`;
}

/** Estimates reading time from Markdown content or a word count at 250 words per minute. */
export function calculateReadingTime(
    markdownOrWordCount: string | number | null | undefined,
): string {
    return `${calculateReadingTimeCompact(markdownOrWordCount)} Lesezeit`;
}
