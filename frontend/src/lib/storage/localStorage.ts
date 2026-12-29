// Values whose latest write never reached the durable store (quota exceeded, or
// no store at all server-side). Only these are served ahead of localStorage; a
// successful durable write always wins a read.
const unsyncedStore = new Map<string, string>();

export function getItem<T>(key: string): T | null {
    try {
        const item = unsyncedStore.get(key) ?? (typeof window === 'undefined' ? null : window.localStorage.getItem(key));
        return item === null ? null : (JSON.parse(item) as T);
    } catch {
        // localStorage unavailable or corrupted JSON.
        return null;
    }
}

/**
 * Persist a value, keeping it in memory as a fallback when the write fails.
 *
 * @returns `true` only when the durable write succeeded. `false` means the value
 * lives in memory for this session only and will not survive a reload, which
 * callers that show user data must surface.
 */
export function setItem<T>(key: string, value: T): boolean {
    const serialized = JSON.stringify(value);
    try {
        if (typeof window !== 'undefined') {
            window.localStorage.setItem(key, serialized);
            unsyncedStore.delete(key);
            return true;
        }
    } catch {
        // Fall through to the in-memory fallback.
    }
    unsyncedStore.set(key, serialized);
    return false;
}

export function removeItem(key: string): void {
    unsyncedStore.delete(key);

    if (typeof window === 'undefined') return;

    try {
        window.localStorage.removeItem(key);
    } catch {
        // ignore
    }
}

if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e: StorageEvent) => {
        if (e.key === null) {
            unsyncedStore.clear();
        } else {
            unsyncedStore.delete(e.key);
        }
    });
}
