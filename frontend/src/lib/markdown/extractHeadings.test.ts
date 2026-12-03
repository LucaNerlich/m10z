import {describe, expect, test} from 'vitest';

import {extractHeadings} from './extractHeadings';
import {renderedHeadingDepth} from './headingTypes';

describe('extractHeadings', () => {
    test('extracts rendered headings with their ids and depth', () => {
        const md = '# One\n\n## Two\n\n### Three';
        expect(extractHeadings(md)).toEqual([
            {id: 'one', text: 'One', depth: 1},
            {id: 'two', text: 'Two', depth: 2},
            {id: 'three', text: 'Three', depth: 3},
        ]);
    });

    test('excludes headings deeper than maxDepth (default 3)', () => {
        expect(extractHeadings('#### Four')).toEqual([]);
        expect(extractHeadings('# One\n## Two', 1)).toEqual([{id: 'one', text: 'One', depth: 1}]);
    });

    test('ignores headings inside fenced code blocks', () => {
        const md = '# Real\n\n```\n# Not a heading\n```\n\n## Also real';
        expect(extractHeadings(md).map((h) => h.text)).toEqual(['Real', 'Also real']);
    });

    test('ignores headings inside tilde-fenced code blocks', () => {
        const md = '~~~\n# fake\n~~~\n# real';
        expect(extractHeadings(md).map((h) => h.text)).toEqual(['real']);
    });

    test('uses the rendered text and id, not the raw Markdown', () => {
        const md = '## **Bold** and `code` and [link](https://x)';
        expect(extractHeadings(md)).toEqual([
            {id: 'bold-and-code-and-link', text: 'Bold and code and link', depth: 2},
        ]);
    });

    test('resolves a smartypants dash the same way the renderer does', () => {
        expect(extractHeadings('## Foo -- Bar')).toEqual([
            {id: 'foo--bar', text: 'Foo — Bar', depth: 2},
        ]);
    });

    test('decodes entities before slugging', () => {
        expect(extractHeadings('## A &amp; B')).toEqual([
            {id: 'a--b', text: 'A & B', depth: 2},
        ]);
    });

    test('appends the duplicate suffix rehype-slug uses', () => {
        expect(extractHeadings('## Dup\n\n## Dup').map((h) => h.id)).toEqual(['dup', 'dup-1']);
    });

    test('parses headings with leading whitespace', () => {
        expect(extractHeadings('   ## Indented')).toEqual([
            {id: 'indented', text: 'Indented', depth: 2},
        ]);
    });

    test('does not treat a four-space-indented code line as a heading', () => {
        expect(extractHeadings('    # install dependencies')).toEqual([]);
    });

    test('drops an optional closing hash sequence like CommonMark', () => {
        expect(extractHeadings('## Fazit ##').map((h) => h.text)).toEqual(['Fazit']);
        expect(extractHeadings('### Teil ###').map((h) => h.text)).toEqual(['Teil']);
    });

    test('renders inline HTML as text', () => {
        expect(extractHeadings('## The <abbr title="HTML">HTML</abbr> spec')).toEqual([
            {id: 'the-html-spec', text: 'The HTML spec', depth: 2},
        ]);
    });

    test('includes setext headings the regex parser missed', () => {
        expect(extractHeadings('Setext title\n============')).toEqual([
            {id: 'setext-title', text: 'Setext title', depth: 1},
        ]);
    });

    test('skips paragraphs', () => {
        expect(extractHeadings('Just a paragraph\nwith two lines')).toEqual([]);
    });
});

describe('renderedHeadingDepth', () => {
    test('demotes a raw h1 to h2, matching the renderer', () => {
        expect(renderedHeadingDepth(1)).toBe(2);
    });

    test('leaves a raw h2 at h2, so both raw levels 1 and 2 are flush', () => {
        expect(renderedHeadingDepth(2)).toBe(2);
    });

    test('leaves deeper levels unchanged', () => {
        expect(renderedHeadingDepth(3)).toBe(3);
        expect(renderedHeadingDepth(4)).toBe(4);
    });
});
