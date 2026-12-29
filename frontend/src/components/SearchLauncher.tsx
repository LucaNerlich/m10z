'use client';

import {useState} from 'react';

import {useShortcutToggle} from '@/src/hooks/useShortcutToggle';

import styles from './Header.module.css';
import {SearchModal} from './SearchModal';
import {SWRConfig} from 'swr';
import {swrConfig} from '@/src/lib/swr/config';

export function SearchLauncher(): React.ReactElement {
    const [isOpen, setIsOpen] = useState(false);
    const shortcutLabel = useShortcutToggle('K', setIsOpen, true);

    return (
        <>
            <button
                type="button"
                className={styles.searchButton}
                onClick={() => setIsOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                data-umami-event="search-open"
            >
                <span className={styles.searchButtonLabel}>Suche</span>
                <span className={styles.searchShortcut}>{shortcutLabel}</span>
            </button>
            {/* Mount the SWR config only when the modal is open, so the global
                 fetch dedupe layer is not registered while it is unused. */}
            {isOpen ? (
                <SWRConfig value={swrConfig}>
                    <SearchModal onClose={() => setIsOpen(false)} />
                </SWRConfig>
            ) : null}
        </>
    );
}


