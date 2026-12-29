'use client';

import {type KeyboardEvent, type PointerEvent, useEffect, useId, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import Image from 'next/image';
import {BookIcon, FileTextIcon, MusicNoteIcon, UserIcon} from '@phosphor-icons/react/dist/ssr';

import {useSearchQuery} from '@/src/hooks/useSearchQuery';
import {
    capSearchQuery,
    deriveSearchStatus,
    SEARCH_MAX_QUERY_LENGTH,
    type SearchStatus,
} from '@/src/lib/search/searchStatus';
import {isImageHostnameAllowed, normalizeSearchImageUrl} from '@/src/lib/image';
import {lockBodyScroll} from '@/src/lib/bodyScrollLock';
import {type SearchResult} from '@/src/lib/search/types';
import {type SearchRecord} from '@/src/lib/shared/contracts/search/types';
import {umamiEventId} from '@/src/lib/analytics/umami';

import {Tag} from './Tag';
import styles from './SearchModal.module.css';

type SearchModalProps = {
    onClose: () => void;
};

const TYPE_LABEL: Record<SearchRecord['type'], string> = {
    article: 'Artikel',
    podcast: 'Podcast',
    author: 'AutorIn',
    category: 'Kategorie',
    page: 'Seite',
};

const TYPE_ICON: Record<SearchRecord['type'], typeof BookIcon> = {
    article: BookIcon,
    podcast: MusicNoteIcon,
    author: UserIcon,
    category: BookIcon,
    page: FileTextIcon,
};

const SEARCH_STATUS_MESSAGE: Record<SearchStatus, string | null> = {
    idle: 'Tippe, um die Suche zu starten.',
    'too-short': 'Tippe weiter, um zu suchen.',
    pending: 'Suchen ...',
    error: 'Suche konnte nicht geladen werden.',
    empty: 'Keine Treffer gefunden.',
    ready: null,
};

/**
 * Display a modal that lets the user search site content and choose a result.
 *
 * Provides a search input with debounced results, keyboard navigation (ArrowUp/Down, Enter, Escape),
 * Tab/Shift+Tab focus trapping between the input and results, status messages, and navigation to a selected result while closing the modal.
 *
 * @param onClose - Callback invoked to close the modal
 * @returns The React element for the search modal
 */
export function SearchModal({onClose}: SearchModalProps): React.ReactElement {
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const modalRef = useRef<HTMLDivElement | null>(null);
    const closeButtonRef = useRef<HTMLButtonElement | null>(null);
    const router = useRouter();
    const resultsId = useId();
    const shouldScrollRef = useRef(false);

    const {results, isLoading, error: searchError, effectiveQuery} = useSearchQuery(query, 150);

    useEffect(() => {
        // Remember what was focused before the modal opened (the launcher
        // button) so focus can be restored on close.
        const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        inputRef.current?.focus();
        return () => {
            previouslyFocused?.focus();
        };
    }, []);

    // Lock body scroll while modal is open; restore on unmount. Ref-counted so an
    // overlapping burger menu cannot leak the lock.
    useEffect(() => {
        return lockBodyScroll();
    }, []);

    useEffect(() => {
        const handleTabKey = (event: globalThis.KeyboardEvent) => {
            if (event.key !== 'Tab') return;

            if (!modalRef.current) return;

            // Only handle Tab if focus is within the modal
            if (!modalRef.current.contains(document.activeElement)) return;

            // Get all tabbable elements: input, close button, and result buttons
            const tabbableElements = Array.from(
                modalRef.current.querySelectorAll<HTMLElement>(
                    'input, button:not([disabled]), [tabindex]:not([tabindex="-1"])',
                ),
            ).filter((el) => !el.hasAttribute('disabled'));

            if (tabbableElements.length === 0) return;

            const isInput = document.activeElement === inputRef.current;
            const isCloseButton = document.activeElement === closeButtonRef.current;
            const isResultButton = tabbableElements.includes(document.activeElement as HTMLElement) && !isInput && !isCloseButton;

            // Only trap Tab when focus is on input, close button, or result buttons
            if (!isInput && !isCloseButton && !isResultButton) return;

            event.preventDefault();

            const currentIndex = tabbableElements.indexOf(document.activeElement as HTMLElement);
            if (currentIndex === -1) return;

            if (event.shiftKey) {
                // Shift+Tab: backward
                if (currentIndex === 0) {
                    // Cycle to last element
                    tabbableElements[tabbableElements.length - 1]?.focus();
                } else {
                    // Move to previous element
                    tabbableElements[currentIndex - 1]?.focus();
                }
            } else {
                // Tab: forward
                if (currentIndex === tabbableElements.length - 1) {
                    // Cycle to first element
                    tabbableElements[0]?.focus();
                } else {
                    // Move to next element
                    tabbableElements[currentIndex + 1]?.focus();
                }
            }
        };

        // The Tab handler only cycles focus while focus is already inside the
        // modal. A focusin guard pulls focus back if it escapes through other
        // means (programmatic focus, browser extensions), so Tab can never
        // walk the background page while the dialog is open.
        const handleFocusIn = (event: FocusEvent) => {
            if (!modalRef.current) return;
            if (modalRef.current.contains(event.target as Node)) return;
            inputRef.current?.focus();
        };

        document.addEventListener('keydown', handleTabKey);
        document.addEventListener('focusin', handleFocusIn);
        return () => {
            document.removeEventListener('keydown', handleTabKey);
            document.removeEventListener('focusin', handleFocusIn);
        };
    }, [results.length]);

    useEffect(() => {
        if (shouldScrollRef.current && activeIndex >= 0 && results.length > 0) {
            const activeElement = document.getElementById(`search-result-${activeIndex}`);
            if (activeElement) {
                activeElement.scrollIntoView({
                    behavior: 'smooth',
                    block: 'nearest',
                });
            }
        }
    }, [activeIndex, results.length]);

    // Derived state pattern: reset active index when the query or the result set
    // changes. A new query can return the same count (often the 20-result cap),
    // so the length check alone kept the old selection.
    const [prevEffectiveQuery, setPrevEffectiveQuery] = useState(effectiveQuery);
    if (effectiveQuery !== prevEffectiveQuery) {
        setPrevEffectiveQuery(effectiveQuery);
        setActiveIndex(0);
    }

    // This is intentional state derivation during render (React docs: "You Might Not Need an Effect").
    const [prevResultsLength, setPrevResultsLength] = useState(results.length);
    if (results.length !== prevResultsLength) {
        setPrevResultsLength(results.length);
        if (results.length > 0) {
            setActiveIndex(0);
        }
    }

    // Disable auto-scroll when new results arrive; only scroll on keyboard navigation.
    useEffect(() => {
        shouldScrollRef.current = false;
    }, [results.length]);

    const statusMessage =
        SEARCH_STATUS_MESSAGE[
            deriveSearchStatus({
                query,
                effectiveQuery,
                isLoading,
                error: searchError,
                resultCount: results.length,
            })
        ];

    const selectResult = (item: SearchResult) => {
        router.push(item.href);
        onClose();
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            shouldScrollRef.current = true;
            setActiveIndex((prev) => Math.min(prev + 1, Math.max(results.length - 1, 0)));
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            shouldScrollRef.current = true;
            setActiveIndex((prev) => Math.max(prev - 1, 0));
        } else if (event.key === 'Enter') {
            event.preventDefault();
            const active = results[activeIndex] ?? results[0];
            if (active) selectResult(active);
        } else if (event.key === 'Escape') {
            onClose();
        }
    };

    // pointerdown, not click: a click's target is the common ancestor of the press
    // and release, so releasing a text selection on the backdrop would close the
    // dialog. Pointer events also cover touch, where iOS Safari does not reliably
    // fire mousedown. preventDefault keeps focus on the element that opened the
    // dialog: the browser's default focus move runs after the unmount cleanup.
    const handleBackdropPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
    };

    return (
        <div className={styles.backdrop} onPointerDown={handleBackdropPointerDown} role="presentation">
            <div ref={modalRef} className={styles.modal} role="dialog" aria-modal="true" aria-label="Suche">
                <div className={styles.inputRow}>
                    <input
                        ref={inputRef}
                        className={styles.input}
                        type="search"
                        placeholder="Suche nach Artikeln, Podcasts, Kategorien oder Teammitgliedern"
                        aria-label="Suche"
                        maxLength={SEARCH_MAX_QUERY_LENGTH}
                        value={query}
                        onChange={(e) => setQuery(capSearchQuery(e.target.value))}
                        onKeyDown={handleKeyDown}
                        role="combobox"
                        aria-autocomplete="list"
                        aria-controls={resultsId}
                        aria-activedescendant={activeIndex >= 0 && results.length > 0 ? `search-result-${activeIndex}` : undefined}
                        aria-expanded={results.length > 0}
                    />
                    <button
                        ref={closeButtonRef}
                        type="button"
                        className={styles.closeButton}
                        onClick={onClose}
                        data-umami-event="search-close"
                    >
                        Esc
                    </button>
                </div>

                <div className={styles.results} id={resultsId} role="listbox" aria-label="Suchergebnisse">
                    {statusMessage ? <p className={styles.status} aria-live="polite">{statusMessage}</p> : null}

                    {results.map((item, idx) => (
                        <button
                            key={item.id}
                            id={`search-result-${idx}`}
                            type="button"
                            className={`${styles.result} ${idx === activeIndex ? styles.resultActive : ''}`}
                            onMouseEnter={() => {
                                shouldScrollRef.current = false;
                                setActiveIndex(idx);
                            }}
                            onClick={() => selectResult(item)}
                            role="option"
                            aria-selected={idx === activeIndex}
                            data-umami-event={umamiEventId(['search', 'select', item.type])}
                        >
                            <div className={styles.resultContent}>
                                {item.coverImageUrl ? (() => {
                                    const normalizedUrl = normalizeSearchImageUrl(item.coverImageUrl);
                                    // A host outside the Next image allowlist makes <Image> throw
                                    // during render, which would take the whole modal into the error
                                    // boundary. Every other image path checks the allowlist first;
                                    // here we degrade to no thumbnail (the row already supports that).
                                    if (!normalizedUrl || !isImageHostnameAllowed(normalizedUrl)) return null;
                                    return (
                                        <div className={styles.resultImage}>
                                            <Image
                                                src={normalizedUrl}
                                                width={80}
                                                height={80}
                                                loading="lazy"
                                                quality={50}
                                                alt={item.title || ''}
                                                className={styles.coverImage}
                                            />
                                        </div>
                                    );
                                })() : null}
                                <div className={styles.resultText}>
                                    <div className={styles.resultHeader}>
                                        {(() => {
                                            const IconComponent = TYPE_ICON[item.type];
                                            return (
                                                <Tag className={styles.typeBadge} icon={<IconComponent size={14} />}>
                                                    {TYPE_LABEL[item.type]}
                                                </Tag>
                                            );
                                        })()}
                                        <span className={styles.title}>{item.title}</span>
                                    </div>
                                    {item.description ? <p className={styles.description}>{item.description}</p> : null}
                                    {item.tags?.length ? (
                                        <div className={styles.tags}>
                                            {item.tags.filter(tag => TYPE_LABEL[item.type] !== tag)
                                                .map((tag) => (
                                                    <Tag key={tag} className={styles.tag}>
                                                        {tag}
                                                    </Tag>
                                                ))}
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
