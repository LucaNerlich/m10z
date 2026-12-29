// @vitest-environment jsdom
import React from 'react';
import {describe, expect, test} from 'vitest';

import {container, render, setupRender} from '@/src/test/render';
import {Pre} from './Pre';

setupRender();

describe('Pre', () => {
    test.each([
        ['a language-less fenced block', undefined, 'plain text'],
        ['a highlighted block, not a nested pair', 'language-js', 'const x = 1;'],
    ])('renders one pre for %s', async (_, className, code) => {
        await render(
            <Pre>
                <code className={className}>{code}</code>
            </Pre>,
        );

        expect(container.querySelectorAll('pre')).toHaveLength(1);
        expect(container.textContent).toContain(code);
    });
});
