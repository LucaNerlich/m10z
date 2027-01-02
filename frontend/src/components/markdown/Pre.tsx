'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import {Highlight} from 'prism-react-renderer';
import {type ExtraProps} from 'react-markdown';

import styles from './Code.module.css';

// Lazy-load Pele: the renderer is ~700KB and only needed for diagrams.
const Mermaid = dynamic(
    () => import('./Mermaid').then((mod) => ({default: mod.Mermaid})),
    {
        loading: () => <pre className={styles.pre}>Loading diagram...</pre>,
        ssr: false, // Pele measures labels using DOM APIs
    },
);

export type PreProps = React.ComponentProps<'pre'> & ExtraProps;

function codeElement(children: React.ReactNode): React.ReactElement<{
    className?: string;
    children?: React.ReactNode;
}> | null {
    if (!React.isValidElement(children)) return null;
    return children as React.ReactElement<{className?: string; children?: React.ReactNode}>;
}

/**
 * Render a fenced code block (react-markdown wraps the `code` child in `pre`).
 *
 * All block rendering lives here so the renderer emits exactly one `<pre>`:
 * the `code` component now handles inline code only.
 */
export function Pre({children, node: _node, ...props}: PreProps) {
    const code = codeElement(children);
    const className = code?.props.className ?? '';
    const languageMatch = className.match(/language-(\w+)/);
    const language = languageMatch ? languageMatch[1] : '';
    const codeString = typeof code?.props.children === 'string' ? code.props.children : String(code?.props.children ?? '');

    if (language === 'mermaid' || language === 'mermaidjs') {
        return <Mermaid chart={codeString} />;
    }

    if (!language) {
        return <pre className={styles.pre} {...props}>{children}</pre>;
    }

    return (
        <Highlight code={codeString.trim()} language={language}>
            {({className: highlightClassName, style, tokens, getLineProps, getTokenProps}) => (
                <pre className={`${styles.pre} ${highlightClassName || ''}`} style={style} {...props}>
                    <code className={styles.code}>
                        {tokens.map((line, i) => (
                            <div key={i} {...getLineProps({line})}>
                                {line.map((token, key) => (
                                    <span key={key} {...getTokenProps({token})} />
                                ))}
                            </div>
                        ))}
                    </code>
                </pre>
            )}
        </Highlight>
    );
}
