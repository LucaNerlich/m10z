// @vitest-environment jsdom
import React, {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

import {Pre} from './Pre';

(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT: boolean}).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => {
        root.unmount();
    });
    container.remove();
});

describe('Pre', () => {
    test('renders one pre for a language-less fenced block', async () => {
        await act(async () => {
            root.render(
                <Pre>
                    <code>{'plain text'}</code>
                </Pre>,
            );
        });

        expect(container.querySelectorAll('pre')).toHaveLength(1);
        expect(container.textContent).toContain('plain text');
    });

    test('renders one pre for a highlighted block, not a nested pair', async () => {
        await act(async () => {
            root.render(
                <Pre>
                    <code className='language-js'>{'const x = 1;'}</code>
                </Pre>,
            );
        });

        expect(container.querySelectorAll('pre')).toHaveLength(1);
        expect(container.textContent).toContain('const x = 1;');
    });
});
