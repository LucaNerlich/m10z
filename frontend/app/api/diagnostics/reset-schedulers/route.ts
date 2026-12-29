import {NextResponse} from 'next/server';

import {requireDiagnosticsAuth} from '@/src/lib/diagnostics/requireDiagnosticsAuth';
import {type FeedCache} from '@/src/lib/rss/feedCache';
import {feedRegistry} from '@/src/lib/rss/feedRegistry';

type SchedulerState = ReturnType<FeedCache['getSchedulerState']>;

/**
 * Auth: requires `DIAGNOSTICS_TOKEN` (same as `/api/diagnostics`), provided via
 * the `x-m10z-diagnostics-token` header only.
 *
 * Behavior:
 * - `GET` returns a read-only scheduler state snapshot.
 * - `POST` stops both RSS feed refresh schedulers (audio + article) and returns
 *   a detailed before/after scheduler state snapshot.
 *
 * Notes:
 * - In production, schedulers should usually run continuously; this endpoint is primarily for deployments/testing.
 */
export async function GET(request: Request) {
    const unauthorized = requireDiagnosticsAuth(request, {bucket: 'diag-reset', max: 10});
    if (unauthorized) return unauthorized;

    return stateResponse();
}

export async function POST(request: Request) {
    const unauthorized = requireDiagnosticsAuth(request, {bucket: 'diag-reset', max: 10});
    if (unauthorized) return unauthorized;

    const audio = feedRegistry.audio.getSchedulerState();
    const article = feedRegistry.article.getSchedulerState();

    feedRegistry.audio.stopScheduler();
    feedRegistry.article.stopScheduler();

    return stateResponse({audio, article});
}

function schedulerSnapshot(feed: FeedCache, previous?: SchedulerState) {
    const current = feed.getSchedulerState();
    return previous
        ? {previous, stopped: previous.schedulerStarted || previous.hasTimer, current}
        : {current};
}

function stateResponse(before?: {audio: SchedulerState; article: SchedulerState}): NextResponse {
    return NextResponse.json(
        {
            now: Date.now(),
            memory: process.memoryUsage(),
            stopped: before !== undefined,
            audio: schedulerSnapshot(feedRegistry.audio, before?.audio),
            article: schedulerSnapshot(feedRegistry.article, before?.article),
        },
        {headers: {'Cache-Control': 'no-store'}},
    );
}
