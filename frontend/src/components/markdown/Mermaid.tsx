'use client';

import React, {useId, useMemo} from 'react';
import {render} from 'pele';

import {umamiEventId} from '@/src/lib/analytics/umami';
import {getErrorMessage} from '@/src/lib/errors';

import styles from './Mermaid.module.css';

export type MermaidProps = {
    chart: string;
    className?: string;
};

type DiagramState =
    | {status: 'ready'; svg: string; dataUrl: string}
    | {status: 'error'; message: string};

function renderDiagram(chart: string, idPrefix: string): DiagramState {
    const source = chart.trim();
    if (!source) {
        return {status: 'error', message: 'Empty Mermaid diagram'};
    }

    try {
        const {svg} = render(source, {idPrefix, links: false});
        return {
            status: 'ready',
            svg,
            dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
        };
    } catch (error) {
        console.error('Mermaid rendering error:', error);
        return {status: 'error', message: `Failed to render Mermaid diagram: ${getErrorMessage(error)}`};
    }
}

/**
 * Render a Mermaid diagram from markdown code blocks using Pele.
 *
 * The diagram is wrapped in a Fancybox link so it can be opened in a lightbox for better viewing.
 *
 * @param chart - The Mermaid diagram source code
 * @param className - Optional CSS class(es) to add to the container
 * @returns A React element containing the rendered Mermaid diagram wrapped in a Fancybox link
 */
export function Mermaid({chart, className}: MermaidProps) {
    // Pele prefixes SVG IDs; useId keeps them unique across diagrams on a page.
    const idPrefix = `mermaid-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const diagram = useMemo(() => renderDiagram(chart, idPrefix), [chart, idPrefix]);

    if (diagram.status === 'error') {
        return (
            <div className={className}>
                <div className={styles.error}>
                    <p>{diagram.message}</p>
                    <details>
                        <summary>Mermaid source</summary>
                        <pre className={styles.source}>{chart}</pre>
                    </details>
                </div>
            </div>
        );
    }

    return (
        <a
            href={diagram.dataUrl}
            data-fancybox="article-gallery"
            data-type="image"
            aria-label="View Mermaid diagram in full size"
            className={`${styles.link} ${className || ''}`}
            data-umami-event={umamiEventId(['article', 'mermaid', 'open'])}
        >
            <div
                className={styles.container}
                aria-label="Mermaid diagram preview"
                dangerouslySetInnerHTML={{__html: diagram.svg}}
            />
            <span className={styles.hint}>Click to view full size</span>
        </a>
    );
}
