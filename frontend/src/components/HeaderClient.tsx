'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import React, {useEffect, useRef, useState} from 'react';

import {useShortcutToggle} from '@/src/hooks/useShortcutToggle';
import {lockBodyScroll} from '@/src/lib/bodyScrollLock';
import {trapTabFocus} from '@/src/lib/focusTrap';

import styles from './Header.module.css';

type HeaderClientProps = {
    primaryLinks: ReadonlyArray<{label: string; href: string}>;
    secondaryLinks: ReadonlyArray<{label: string; href: string}>;
};

/**
 * Renders a responsive header with a toggleable mobile menu and accessible keyboard interactions.
 *
 * Manages menu open/close state, keyboard shortcut (Cmd/Ctrl+J), outside-click closing, focus management, and focus trapping while the menu is open.
 *
 * @param primaryLinks - Readonly array of primary navigation links; rendered only in the mobile section of the menu
 * @param secondaryLinks - Readonly array of secondary navigation links shown in the main menu
 * @returns The header element containing the burger toggle button and the navigation menu
 */
export default function HeaderClient({
                                         primaryLinks,
                                         secondaryLinks,
                                     }: HeaderClientProps): React.ReactElement {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const shortcutLabel = useShortcutToggle('J', setIsMenuOpen);
    const pathname = usePathname();
    const menuRef = useRef<HTMLDivElement | null>(null);
    const burgerButtonRef = useRef<HTMLButtonElement | null>(null);
    const prevMenuOpenRef = useRef(false);

    const closeMenu = () => setIsMenuOpen(false);

    const toggleMenu = () => setIsMenuOpen((prev) => !prev);

    const handleMenuLinkKeyDown = (event: React.KeyboardEvent<HTMLAnchorElement>) => {
        if (event.key === ' ') {
            event.preventDefault();
            (event.currentTarget as HTMLAnchorElement).click();
        }
    };

    const [prevPathname, setPrevPathname] = useState(pathname);
    if (pathname !== prevPathname) {
        setPrevPathname(pathname);
        setIsMenuOpen(false);
    }

    useEffect(() => {
        if (!isMenuOpen) return;
        // Ref-counted: the search modal may hold the lock at the same time.
        return lockBodyScroll();
    }, [isMenuOpen]);

    // Close menu on outside click/touch. Both events are needed:
    // mousedown for desktop, touchstart for mobile (iOS Safari doesn't fire mousedown reliably).
    useEffect(() => {
        if (!isMenuOpen) return;
        const handleClickOutside = (event: MouseEvent | TouchEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                closeMenu();
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('touchstart', handleClickOutside, {passive: true});

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('touchstart', handleClickOutside);
        };
    }, [isMenuOpen]);

    // Focus trap: Tab/Shift+Tab cycles within the menu; Escape closes it.
    useEffect(() => {
        if (!isMenuOpen) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                closeMenu();
                return;
            }
            trapTabFocus(event, menuRef.current, 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])');
        };

        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isMenuOpen]);

    useEffect(() => {
        if (isMenuOpen) {
            // Focus first link when menu opens
            setTimeout(() => {
                const firstFocusable = menuRef.current?.querySelector<HTMLElement>('a, button');
                if (firstFocusable) {
                    firstFocusable.focus();
                }
            }, 0);
        } else if (prevMenuOpenRef.current) {
            // Restore focus only when it was inside the menu (Escape). A click outside
            // has already focused the target control; stealing it back wastes the click.
            if (menuRef.current?.contains(document.activeElement)) {
                burgerButtonRef.current?.focus();
            }
        }
        prevMenuOpenRef.current = isMenuOpen;
    }, [isMenuOpen]);

    return (
        <div className={styles.burgerWrapper} ref={menuRef}>
            <button
                ref={burgerButtonRef}
                type="button"
                className={`${styles.burgerButton} ${isMenuOpen ? styles.burgerButtonActive : ''}`}
                aria-expanded={isMenuOpen}
                aria-controls="header-menu"
                aria-label="Menü"
                data-umami-event="header-menu-toggle"
                onClick={toggleMenu}
            >
                <span className={styles.burgerLines} aria-hidden>
                    <span />
                    <span />
                    <span />
                </span>
                <span className={styles.burgerShortcut}>{shortcutLabel}</span>
                <span className={styles.srOnly}>Menü</span>
            </button>

            <div
                id="header-menu"
                className={`${styles.menu} ${isMenuOpen ? styles.menuOpen : ''}`}
            >
                <nav aria-label="Weitere Navigation">
                    <ul className={styles.menuList}>
                        {[...primaryLinks, ...secondaryLinks].map((link, index) => (
                            <li key={link.href} className={index < primaryLinks.length ? styles.mobileOnly : undefined}>
                                <Link
                                    className={styles.menuLink}
                                    href={link.href}
                                    onClick={closeMenu}
                                    onKeyDown={handleMenuLinkKeyDown}
                                >
                                    {link.label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </nav>
            </div>
        </div>
    );
}
