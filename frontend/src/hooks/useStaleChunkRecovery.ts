import {useEffect, useState} from 'react';

import {trackClientError} from '@/src/lib/analytics/clientErrorTracking';
import {isStaleChunkError} from '@/src/lib/errors';
import {reloadForStaleChunk} from '@/src/lib/staleChunkReload';

/**
 * Reports an error-boundary error and reloads the page for stale chunks.
 * Returns `true` while that recovery reload is pending, so the boundary can
 * render a neutral placeholder instead of flashing the error UI.
 */
export function useStaleChunkRecovery(error: Error, source: string): boolean {
    const staleChunk = isStaleChunkError(error);
    const [reloadBlocked, setReloadBlocked] = useState(false);

    useEffect(() => {
        // A stale chunk (tab open across a deployment, or HTML and chunks
        // served by different containers) cannot be fixed by reset(), which
        // re-renders with the same broken bundle — only a full reload recovers.
        const reloaded = staleChunk ? reloadForStaleChunk() : false;
        trackClientError(error, {source, reloaded, staleChunk});
        if (staleChunk && !reloaded) setReloadBlocked(true);
    }, [error, source, staleChunk]);

    return staleChunk && !reloadBlocked;
}
