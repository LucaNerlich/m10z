'use client';

import {useEffect, useState} from 'react';

import {type HeadingItem, renderedHeadingDepth} from '@/src/lib/markdown/headingTypes';

import styles from './TableOfContents.module.css';

type TableOfContentsClientProps = {
    headings: HeadingItem[];
};

/**
 * Client-side TOC interactivity: the server already knows each rendered
 * heading id, so links are real anchors in the first HTML. This component
 * tracks the active heading via IntersectionObserver and highlights it.
 */
export function TableOfContentsClient({headings}: TableOfContentsClientProps) {
    const [activeIndex, setActiveIndex] = useState(-1);

    useEffect(() => {
        // Find heading elements in the rendered markdown content. Markdown
        // `#` headings are demoted to h2 by the Heading component, so only
        // h2-h6 appear in the DOM.
        // A new heading set means a new document (client-side navigation reuses
        // this component instance), so drop the previous active entry: the fresh
        // observer's first batch may be empty when no heading is in the band yet.
        setActiveIndex(-1);

        // Heading ids come from the same remark/rehype pipeline as the render.
        // Keep the lookup inside the article body so a slug that collides with
        // a page-level id (for example main-content) cannot steal the observer.
        const container = document.querySelector('.markdown-content');
        const resolved = headings.map((heading) => {
            const el = document.getElementById(heading.id);
            return el && (!container || container.contains(el)) ? el : null;
        });

        const elements = resolved.filter((el): el is HTMLElement => el !== null);
        if (elements.length === 0) return;

        // The observer fires for headings entering/leaving the top portion
        // of the viewport (below the sticky header, top ~34% of the screen).
        // `entries` only carries targets whose state changed, so the set of
        // currently visible headings has to be tracked here; otherwise a
        // heading that stayed visible contributes nothing and the highlight
        // jumps to the next section while the reader is still in the previous.
        const visible = new Set<HTMLElement>();
        const observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting) {
                        visible.add(entry.target as HTMLElement);
                    } else {
                        visible.delete(entry.target as HTMLElement);
                    }
                }

                // The topmost visible heading is the lowest index still in the set.
                let minIdx = Infinity;
                for (const el of visible) {
                    const idx = resolved.indexOf(el);
                    if (idx !== -1 && idx < minIdx) {
                        minIdx = idx;
                    }
                }
                if (minIdx !== Infinity) {
                    setActiveIndex(minIdx);
                }
            },
            {
                // -60px top: clear the sticky header height.
                // -66% bottom: only watch the top ~34% of the viewport, so the
                // active heading updates as the user scrolls past each section.
                rootMargin: '-60px 0px -66% 0px',
            },
        );

        for (const el of elements) {
            observer.observe(el);
        }

        return () => {
            observer.disconnect();
        };
    }, [headings]);

    return (
        <nav className={styles.nav} aria-label="Inhaltsverzeichnis">
            <p className={styles.title}>Inhalt</p>
            <ol className={styles.list}>
                {headings.map((heading, index) => {
                    const href = `#${heading.id}`;
                    const renderedDepth = renderedHeadingDepth(heading.depth);
                    const depthClass =
                        renderedDepth === 2
                            ? styles.depth2
                            : renderedDepth === 3
                                ? styles.depth3
                                : styles.depth4;
                    const linkClass = [
                        styles.link,
                        depthClass,
                        index === activeIndex ? styles.active : '',
                    ]
                        .filter(Boolean)
                        .join(' ');

                    return (
                        <li key={index}>
                            <a
                                className={linkClass}
                                href={href}
                                aria-current={index === activeIndex ? 'location' : undefined}>
                                {heading.text}
                            </a>
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}
