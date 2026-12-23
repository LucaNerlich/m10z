// @vitest-environment jsdom
import {act} from 'react';
import {type Root, createRoot, hydrateRoot} from 'react-dom/client';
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

    test('clears the local override when an external stored change arrives', async () => {
        let external = 'paper';
        const listeners = new Set<() => void>();
        const subscribe = (onChange: () => void): (() => void) => {
            listeners.add(onChange);
            return () => {
                listeners.delete(onChange);
            };
        };
        const get = (): string => external;
        let setPreference: ((value: string) => void) | null = null;

        function ExternalConsumer() {
            const {value, setValue} = useStoredPreference({
                subscribe,
                getStored: get,
                getServerValue: get,
                apply,
                persist,
            });
            setPreference = setValue;
            return <output>{value}</output>;
        }

        await act(async () => {
            root = createRoot(container);
            root.render(<ExternalConsumer />);
        });
        await act(async () => {
            setPreference?.('dark');
        });
        expect(container.textContent).toBe('dark');
        applied = [];

        external = 'light';
        await act(async () => {
            for (const listener of listeners) listener();
        });
        expect(container.textContent).toBe('light');
        expect(applied).toEqual(['light']);
    });
});
