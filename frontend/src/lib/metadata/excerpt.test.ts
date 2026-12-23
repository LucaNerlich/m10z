import {describe, expect, test} from 'vitest';

import {deriveContentDescription, deriveExcerpt} from './excerpt';

describe('deriveExcerpt', () => {
    test('returns undefined for empty or whitespace-only input', () => {
        expect(deriveExcerpt(null)).toBeUndefined();
        expect(deriveExcerpt(undefined)).toBeUndefined();
        expect(deriveExcerpt('')).toBeUndefined();
        expect(deriveExcerpt('   \n  ')).toBeUndefined();
    });

    test('strips common markdown while keeping link and code text', () => {
        expect(deriveExcerpt('# Title\n\nSome **bold** and [a link](https://x) and `code`.')).toBe(
            'Title Some bold and a link and code.',
        );
    });

    test('removes images entirely', () => {
        expect(deriveExcerpt('![alt text](https://x/y.png) caption')).toBe('caption');
    });

    test('keeps literal underscores, asterisks and tildes', () => {
        expect(deriveExcerpt('snake_case und 3*4 und ~10')).toBe('snake_case und 3*4 und ~10');
        expect(deriveExcerpt('my_long_name and other_value')).toBe(
            'my_long_name and other_value',
        );
        expect(deriveExcerpt('https://example.com/foo_bar_baz')).toBe(
            'https://example.com/foo_bar_baz',
        );
    });

    test('keeps inline code, literal operators and balanced link parentheses', () => {
        expect(deriveExcerpt('Call `__init__` and use `a < b && c > d`.')).toBe(
            'Call __init__ and use a < b && c > d.',
        );
        expect(deriveExcerpt('Der Wert ist 2 * 3 * 4.')).toBe('Der Wert ist 2 * 3 * 4.');
        expect(
            deriveExcerpt('[Wikipedia](https://en.wikipedia.org/wiki/Foo_(bar)) Text'),
        ).toBe('Wikipedia Text');
        expect(deriveExcerpt('[Foo](https://x/a_(b_(c))) Text')).toBe('Foo Text');
        expect(deriveExcerpt('[Foo](https://x/a_\\(b\\)c) Text')).toBe('Foo Text');
    });

    test('strips fenced code blocks before masking inline code', () => {
        expect(deriveExcerpt('Intro\n\n```js\nconst x = 1;\n```\n\nAfter')).toBe('Intro After');
    });

    test('still strips emphasis with nested markers and emphasis wrapping snake_case', () => {
        expect(deriveExcerpt('**bold and *italic* text**')).toBe('bold and italic text');
        expect(deriveExcerpt('_snake_case_')).toBe('snake_case');
    });

    test('strips horizontal-rule marker lines', () => {
        expect(deriveExcerpt('a\n\n***\n\nb')).toBe('a b');
        expect(deriveExcerpt('a\n\n___\n\nb')).toBe('a b');
    });

    test('returns short text unchanged', () => {
        expect(deriveExcerpt('Short and sweet')).toBe('Short and sweet');
    });

    test('truncates at a word boundary and appends an ellipsis', () => {
        expect(deriveExcerpt('The quick brown fox jumps over the lazy dog', 20)).toBe('The quick brown fox…');
    });

    test('never exceeds maxChars plus the ellipsis', () => {
        const result = deriveExcerpt('a'.repeat(500), 50);
        // No spaces to break on, so it hard-cuts at maxChars then adds the ellipsis.
        expect(result).toBe(`${'a'.repeat(50)}…`);
    });
});

describe('deriveContentDescription', () => {
    test('prefers the explicit description (trimmed)', () => {
        expect(deriveContentDescription('  Explicit  ', '# markdown body')).toBe('Explicit');
    });

    test('falls back to an excerpt of the markdown body', () => {
        expect(deriveContentDescription(null, '# Title\n\nBody')).toBe('Title Body');
        expect(deriveContentDescription('   ', 'Body')).toBe('Body');
    });

    test('returns undefined when both inputs are empty', () => {
        expect(deriveContentDescription(undefined, undefined)).toBeUndefined();
        expect(deriveContentDescription('', '')).toBeUndefined();
    });
});
