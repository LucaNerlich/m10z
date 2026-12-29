/**
 * JSON-serializable value tree for event detail payloads. `undefined` is
 * tolerated because several events record optional numeric fields (e.g.
 * `bytesRead`); the diagnostics route serializes events with
 * `JSON.stringify`, which drops `undefined` properties.
 */
type DiagnosticDetailValue =
    | string
    | number
    | boolean
    | null
    | undefined
    | DiagnosticDetailValue[]
    | {[key: string]: DiagnosticDetailValue};

export type DiagnosticEvent = {
    ts: number; // epoch ms
    kind: 'fetch' | 'route';
    name: string;
    ok: boolean;
    durationMs: number;
    /**
     * Optional event-specific detail payload.
     *
     * This may include memory-related numeric fields (in MB) such as:
     * - `memoryUsedMB`: heap used at the end of an operation (derived from `process.memoryUsage().heapUsed`).
     * - `memoryDeltaMB`: heapUsed delta across an operation (end - start).
     */
    detail?: Record<string, DiagnosticDetailValue>;
};

const MAX_EVENTS = 200;
const events: DiagnosticEvent[] = [];

export function recordDiagnosticEvent(ev: Omit<DiagnosticEvent, 'ts'>) {
    // Bounded in-memory append; cannot throw.
    events.push({ts: Date.now(), ...ev});
    if (events.length > MAX_EVENTS) {
        events.splice(0, events.length - MAX_EVENTS);
    }
}

/** Detail payload describing a caught error. */
export function errorDetail(err: unknown): Record<string, string> {
    return err instanceof Error ? {errorName: err.name, errorMessage: err.message} : {errorName: 'UnknownError'};
}

export function getRecentDiagnosticEvents() {
    // Return a shallow copy to avoid external mutation.
    return events.slice();
}


