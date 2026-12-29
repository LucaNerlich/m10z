import {act, type ReactNode} from 'react';
import {createRoot, hydrateRoot, type Root} from 'react-dom/client';
import {renderToString} from 'react-dom/server';
import {afterEach, beforeEach} from 'vitest';

/** The current test's mount point; replaced before every test. */
export let container: HTMLDivElement;
let root: Root | null = null;

type RenderHooks = {
    /** Runs before the container is attached. */
    before?: () => void;
    /** Runs after the root is unmounted and the container removed. */
    after?: () => void;
};

/** Registers per-test mount and unmount handling for a jsdom component suite. */
export function setupRender({before, after}: RenderHooks = {}): void {
    (globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT: boolean}).IS_REACT_ACT_ENVIRONMENT = true;
    beforeEach(() => {
        before?.();
        container = document.createElement('div');
        document.body.appendChild(container);
    });
    afterEach(async () => {
        await unmount();
        container.remove();
        after?.();
    });
}

/** Renders `node` into the current test's root, creating it on first use. */
export async function render(node: ReactNode): Promise<void> {
    await act(async () => {
        root ??= createRoot(container);
        root.render(node);
    });
}

/** Server-renders `node` into the container and hydrates it. */
export async function hydrate(node: ReactNode): Promise<void> {
    container.innerHTML = renderToString(node);
    await act(async () => {
        root = hydrateRoot(container, node);
    });
}

export async function unmount(): Promise<void> {
    const current = root;
    if (!current) return;
    root = null;
    await act(async () => {
        current.unmount();
    });
}
