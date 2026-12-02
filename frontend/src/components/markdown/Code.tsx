'use client';

import React from 'react';
import {type ExtraProps} from 'react-markdown';

export type CodeProps = React.ComponentProps<'code'> & ExtraProps;

/**
 * Render inline code. Fenced blocks are rendered by `Pre`, which owns the
 * single `<pre>` wrapper (react-markdown emits `<pre><code>`, so rendering a
 * second `<pre>` here produced nested markup).
 */
// react-markdown passes its internal hast `node`; drop it so it never reaches the DOM.
export function Code({children, node: _node, ...props}: CodeProps) {
    return <code {...props}>{children}</code>;
}
