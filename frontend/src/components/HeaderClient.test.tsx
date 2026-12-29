// @vitest-environment jsdom
import {act} from 'react';
import {beforeEach, describe, expect, test, vi} from 'vitest';

vi.mock('next/navigation', () => ({usePathname: () => '/'}));
vi.mock('next/link', () => ({
    default: ({href, children, ...rest}: {href: string; children: import('react').ReactNode}) => (
        <a href={href} {...rest}>
            {children}
        </a>
    ),
}));

import {container, render, setupRender} from '@/src/test/render';
import HeaderClient from './HeaderClient';

let input: HTMLInputElement;

setupRender({after: () => input.remove()});

beforeEach(async () => {
    input = document.createElement('input');
    document.body.appendChild(input);
    await render(<HeaderClient primaryLinks={[{label: 'Start', href: '/'}]} secondaryLinks={[]} />);
});

function menuButton(): HTMLButtonElement {
    const button = container.querySelector<HTMLButtonElement>('button[aria-expanded]');
    expect(button).not.toBeNull();
    return button as HTMLButtonElement;
}

async function pressMenuShortcut(target: EventTarget) {
    await act(async () => {
        target.dispatchEvent(new KeyboardEvent('keydown', {key: 'j', metaKey: true, bubbles: true}));
    });
}

describe('HeaderClient menu shortcut', () => {
    test('ignores Cmd/Ctrl+J while typing in a text field', async () => {
        await pressMenuShortcut(input);
        expect(menuButton().getAttribute('aria-expanded')).toBe('false');
    });

    test('toggles the menu when the shortcut is not aimed at an editable field', async () => {
        await pressMenuShortcut(document.body);
        expect(menuButton().getAttribute('aria-expanded')).toBe('true');
    });
});

describe('HeaderClient menu focus', () => {
    async function openMenu() {
        await pressMenuShortcut(document.body);
        // The open effect focuses the first focusable element on a zero timeout
        // (the burger, which precedes the links in the wrapper).
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(menuButton().getAttribute('aria-expanded')).toBe('true');
    }

    test('a click outside keeps focus on the clicked control', async () => {
        await openMenu();
        input.focus();

        await act(async () => {
            input.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
        });

        expect(menuButton().getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(input);
    });

    test('Tab wraps around at both ends of the menu', async () => {
        await openMenu();
        const menuLink = container.querySelector<HTMLAnchorElement>('a[href="/"]');
        const tab = (shiftKey: boolean) =>
            document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Tab', shiftKey, bubbles: true}));

        menuButton().focus();
        tab(true);
        expect(document.activeElement).toBe(menuLink);
        tab(false);
        expect(document.activeElement).toBe(menuButton());
    });

    test('Escape returns focus to the burger', async () => {
        await openMenu();
        // Focus must be inside the menu, otherwise the restore branch is a no-op
        // and the assertion could not fail if it were removed.
        const menuLink = container.querySelector<HTMLAnchorElement>('a[href="/"]');
        expect(menuLink).not.toBeNull();
        menuLink?.focus();

        await act(async () => {
            document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        });

        expect(menuButton().getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(menuButton());
    });
});

describe('HeaderClient menu label', () => {
    test('the button name does not contradict its expanded state', async () => {
        const button = menuButton();
        expect(button.getAttribute('aria-label')).toBe('Menü');
        expect(button.getAttribute('aria-expanded')).toBe('false');

        await pressMenuShortcut(document.body);

        expect(menuButton().getAttribute('aria-label')).toBe('Menü');
        expect(menuButton().getAttribute('aria-expanded')).toBe('true');
    });
});
