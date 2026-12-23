// @vitest-environment jsdom
import {act} from 'react';
import {type Root, hydrateRoot} from 'react-dom/client';
import {renderToString} from 'react-dom/server';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

import {useStoredPreference} from './useStoredPreference';

(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT: boolean}).IS_REACT_ACT_ENVIRONMENT = true;

let applied: string[] = [];
const apply = (value: string): void => {
    applied.push(value);
};
const persist = (): void => {};

function serverValue(): string {
    return 'system';
}
function storedValue(): string {
    return 'paper';
}

function Consumer() {
    const {hydrated} = useStoredPreference({
        getStored: storedValue,
        getServerValue: serverValue,
        apply,
        persist,
    });
    return <output>{hydrated ? 'ready' : 'loading'}</output>;
}

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
    applied = [];
    container = document.createElement('div');
    document.body.appendChild(container);
});

afterEach(async () => {
    if (root) {
        await act(async () => {
            root?.unmount();
        });
        root = null;
    }
    container.remove();
});

describe('useStoredPreference', () => {
    test('does not apply the server snapshot during hydration', async () => {
        container.innerHTML = renderToString(<Consumer />);
        await act(async () => {
            root = hydrateRoot(container, <Consumer />);
        });
        expect(applied).toEqual(['paper']);
    });
});
