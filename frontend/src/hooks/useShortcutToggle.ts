'use client';

import {type Dispatch, type SetStateAction, useEffect} from 'react';

import {isEditableTarget} from '@/src/lib/editableTarget';

import {useIsMac} from './useIsMac';

/**
 * Toggles `setOpen` on Cmd/Ctrl+`key` outside text fields and returns the
 * platform-specific label for that shortcut.
 */
export function useShortcutToggle(
    key: string,
    setOpen: Dispatch<SetStateAction<boolean>>,
    closeOnEscape = false,
): string {
    const isMac = useIsMac();

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            // Never hijack the shortcut while the user is typing in a text
            // field (including the open search input itself).
            const isShortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === key.toLowerCase();
            if (isShortcut && !isEditableTarget(event.target)) {
                event.preventDefault();
                setOpen((prev) => !prev);
            } else if (closeOnEscape && event.key === 'Escape') {
                setOpen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [key, setOpen, closeOnEscape]);

    return `${isMac ? 'Cmd' : 'Ctrl'}+${key}`;
}
