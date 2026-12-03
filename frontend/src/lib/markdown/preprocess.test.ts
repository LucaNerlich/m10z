import {describe, expect, test} from 'vitest';

import {preprocessMarkdown} from './preprocess';

describe('preprocessMarkdown literal delimiters', () => {
    test('leaves C++ version prose alone', () => {
        expect(preprocessMarkdown('Erst C++20, dann C++23.')).toBe('Erst C++20, dann C++23.');
        expect(preprocessMarkdown('Wir nutzen C++ und C++/CLI')).toBe(
            'Wir nutzen C++ und C++/CLI',
        );
    });

    test('does not pair delimiters across spaces', () => {
        expect(preprocessMarkdown('a == b == c')).toBe('a == b == c');
        expect(preprocessMarkdown('a ^ b ^ c')).toBe('a ^ b ^ c');
    });

    test('leaves bare URLs with delimiter characters alone', () => {
        expect(preprocessMarkdown('see https://example.com/?a==b== for details')).toBe(
            'see https://example.com/?a==b== for details',
        );
        expect(preprocessMarkdown('_https://example.com/?a==b==_')).toBe(
            '_https://example.com/?a==b==_',
        );
        expect(
            preprocessMarkdown('https://en.wikipedia.org/wiki/Foo_(bar)?a==b=='),
        ).toBe('https://en.wikipedia.org/wiki/Foo_(bar)?a==b==');
    });

    test('keeps a delimiter pair whose content ends in a URL', () => {
        expect(preprocessMarkdown('==Update: see https://example.com==')).toBe(
            '<mark>Update: see https://example.com</mark>',
        );
        expect(preprocessMarkdown('++Neu: https://example.com++')).toBe(
            '<ins>Neu: https://example.com</ins>',
        );
    });
});

describe('preprocessMarkdown', () => {
    test('converts ==mark== to <mark>', () => {
        expect(preprocessMarkdown('==highlight==')).toBe('<mark>highlight</mark>');
    });

    test('converts ++ins++ to <ins>', () => {
        expect(preprocessMarkdown('++inserted++')).toBe('<ins>inserted</ins>');
    });

    test('converts ^sup^ to <sup>', () => {
        expect(preprocessMarkdown('E = mc^2^')).toBe('E = mc<sup>2</sup>');
    });

    test('converts ~sub~ to <sub>', () => {
        expect(preprocessMarkdown('H~2~O')).toBe('H<sub>2</sub>O');
    });

    test('preserves GFM ~~strikethrough~~', () => {
        expect(preprocessMarkdown('~~gone~~')).toBe('~~gone~~');
    });

    test('preserves footnote references like [^1]', () => {
        expect(preprocessMarkdown('A claim[^1]')).toBe('A claim[^1]');
    });

    test('strips inline <br> tags (with or without slash)', () => {
        expect(preprocessMarkdown('line<br>break<br/>here')).toBe('linebreakhere');
    });

    test('applies multiple transforms together', () => {
        expect(preprocessMarkdown('==a== and ++b++ and ^c^ and ~d~')).toBe(
            '<mark>a</mark> and <ins>b</ins> and <sup>c</sup> and <sub>d</sub>',
        );
    });

    test('leaves fenced code blocks untouched', () => {
        const source = [
            '==outside==',
            '```js',
            'const x = a == b;',
            '<br>',
            '~~not strike~~',
            '```',
            '==also outside==',
        ].join('\n');
        const expected = [
            '<mark>outside</mark>',
            '```js',
            'const x = a == b;',
            '<br>',
            '~~not strike~~',
            '```',
            '<mark>also outside</mark>',
        ].join('\n');
        expect(preprocessMarkdown(source)).toBe(expected);
    });

    test('leaves tilde-fenced code blocks untouched', () => {
        const source = ['~~~', 'H~2~O', '~~~', 'H~2~O'].join('\n');
        const expected = ['~~~', 'H~2~O', '~~~', 'H<sub>2</sub>O'].join('\n');
        expect(preprocessMarkdown(source)).toBe(expected);
    });

    test('leaves inline code spans untouched', () => {
        expect(preprocessMarkdown('Use `<br>` to force a line break.')).toBe(
            'Use `<br>` to force a line break.',
        );
        expect(preprocessMarkdown('Compare `a == b` in code.')).toBe('Compare `a == b` in code.');
        expect(preprocessMarkdown('`x++y` and `^caret^` and `~tilde~`')).toBe(
            '`x++y` and `^caret^` and `~tilde~`',
        );
    });

    test('still transforms text outside an inline code span on the same line', () => {
        expect(preprocessMarkdown('==mark== then `==literal==` then ^sup^')).toBe(
            '<mark>mark</mark> then `==literal==` then <sup>sup</sup>',
        );
    });

    test('handles double-backtick spans', () => {
        expect(preprocessMarkdown('``a == b`` stays')).toBe('``a == b`` stays');
    });

    // Pinned as-is: the transform set is intentionally unchanged, so prose that
    // uses `~` as "approximately" still forms a subscript pair.
    test('keeps the existing tilde semantics outside code spans', () => {
        expect(preprocessMarkdown('~10 bis ~20 Minuten')).toBe('<sub>10 bis </sub>20 Minuten');
    });

    test('leaves link destinations and attribute values untouched', () => {
        expect(preprocessMarkdown('[x](https://a.test/?q=a==b==)')).toBe('[x](https://a.test/?q=a==b==)');
        expect(preprocessMarkdown('<img alt="a==b==c">')).toBe('<img alt="a==b==c">');
        expect(preprocessMarkdown('==mark== [x](https://a.test/?q=a==b==)')).toBe(
            '<mark>mark</mark> [x](https://a.test/?q=a==b==)',
        );
    });

    test('keeps a delimiter pair working across a link destination', () => {
        // The destination is opaque, but the pair still has to form its element,
        // otherwise documented syntax silently degrades to literal characters.
        expect(preprocessMarkdown('==a [link](https://x.test) b==')).toBe(
            '<mark>a [link](https://x.test) b</mark>',
        );
        expect(preprocessMarkdown('++a <a href="u">l</a> b++')).toBe(
            '<ins>a <a href="u">l</a> b</ins>',
        );
    });

    test('handles a destination with balanced parentheses', () => {
        expect(preprocessMarkdown('[x](https://a.test/wiki/Foo_(bar)?q=a==b==)')).toBe(
            '[x](https://a.test/wiki/Foo_(bar)?q=a==b==)',
        );
    });

    test('keeps prose transforms outside a protected region on the same line', () => {
        expect(preprocessMarkdown('a==b== [x](https://a.test/?q=a==b==) c==d==')).toBe(
            'a<mark>b</mark> [x](https://a.test/?q=a==b==) c<mark>d</mark>',
        );
    });
});
