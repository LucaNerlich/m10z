/**
 * Theme and font preference storage, plus the blocking pre-hydration script
 * that applies both before first paint.
 */

const THEME_STORAGE_KEY = 'm10z-theme';
const FONT_STORAGE_KEY = 'm10z-font-family';

export type Theme = 'system' | 'light' | 'night' | 'dark' | 'paper' | 'hacker' | 'rainbow' | 'oled';

/** Ids and display names for every supported theme, in picker order. */
export const THEME_OPTION_DEFINITIONS: {id: Theme; displayName: string}[] = [
    {id: 'system', displayName: 'System'},
    {id: 'light', displayName: 'Light'},
    {id: 'dark', displayName: 'Dark'},
    {id: 'night', displayName: 'Night'},
    {id: 'paper', displayName: 'Paper'},
    {id: 'hacker', displayName: 'Hacker'},
    {id: 'rainbow', displayName: 'Rainbow'},
    {id: 'oled', displayName: 'OLED'},
];

/** The themes the app supports, derived so the picker and validation cannot drift. */
export const THEME_OPTIONS: Theme[] = THEME_OPTION_DEFINITIONS.map(({id}) => id);

export const FONT_OPTIONS = [
    {id: 'argon', displayName: 'Argon', cssVariable: 'var(--font-argon-family)'},
    {id: 'krypton', displayName: 'Krypton', cssVariable: 'var(--font-krypton-family)'},
    {id: 'neon', displayName: 'Neon', cssVariable: 'var(--font-neon-family)'},
    {id: 'poppins', displayName: 'Poppins', cssVariable: 'var(--font-poppins-family)'},
    {id: 'radon', displayName: 'Radon', cssVariable: 'var(--font-radon-family)'},
    {id: 'xenon', displayName: 'Xenon', cssVariable: 'var(--font-xenon-family)'},
];

/**
 * Raw-string localStorage preference. Accessing `window.localStorage` itself can
 * throw in storage-blocked browsers, so it always lives inside a try block.
 * With `memoryFallback`, a value that could not be written is kept in memory.
 */
function createPreference<T extends string>(
    key: string,
    label: string,
    options: readonly string[],
    fallback: T,
    memoryFallback = false,
) {
    let memory: string | null = null;
    return {
        getDefault: () => fallback,
        getStored: (): T => {
            if (typeof window === 'undefined') return fallback;
            let stored: string | null = null;
            try {
                stored = window.localStorage.getItem(key);
            } catch {
                // Storage unavailable.
            }
            stored = stored || memory;
            return stored && options.includes(stored) ? (stored as T) : fallback;
        },
        /** Returns whether the durable write succeeded. */
        persist: (value: T): boolean => {
            if (typeof window === 'undefined') return false;
            try {
                window.localStorage.setItem(key, value);
                memory = null;
                return true;
            } catch (error) {
                console.warn(`Failed to save ${label} preference to localStorage:`, error);
                if (memoryFallback) memory = value;
                return false;
            }
        },
    };
}

// Fired on the same window after persistTheme() writes; the `storage` event
// only fires in OTHER tabs, so same-tab consumers need their own signal.
const THEME_CHANGE_EVENT = 'm10z-theme-change';

export const themePreference = createPreference<Theme>(THEME_STORAGE_KEY, 'theme', THEME_OPTIONS, 'system');

export const fontPreference = createPreference<string>(
    FONT_STORAGE_KEY,
    'font',
    FONT_OPTIONS.map(({id}) => id),
    'poppins',
    true,
);

/**
 * Subscribe to theme changes: same-tab writes (via `persistTheme`) and
 * cross-tab `storage` events. Safe to use as the `subscribe` argument of
 * `useSyncExternalStore` — without a real subscription the snapshot is never
 * re-read and controls show a stale theme.
 */
export function subscribeToTheme(callback: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === THEME_STORAGE_KEY) callback();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(THEME_CHANGE_EVENT, callback);
    return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener(THEME_CHANGE_EVENT, callback);
    };
}

/**
 * Persist a theme selection to localStorage and notify same-tab subscribers.
 * Swallows storage errors (quota/blocked) — the in-session state still applies.
 */
export function persistTheme(theme: Theme): void {
    if (themePreference.persist(theme)) window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export function applyTheme(theme: Theme): void {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme =
        theme === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
}

export function applyFont(fontId: string): void {
    if (typeof document === 'undefined') return;
    const fontOption = FONT_OPTIONS.find((option) => option.id === fontId);
    if (fontOption) {
        document.documentElement.style.setProperty('--font-family', fontOption.cssVariable);
    }
}

type PreferenceInitConfig = {
    themeKey: string;
    themes: readonly string[];
    fontKey: string;
    fonts: Record<string, string>;
};

/**
 * Applies the stored theme and font before React hydration.
 *
 * IMPORTANT: serialized with `Function.prototype.toString()` into an inline
 * `<head>` script, so it must be self-contained — everything comes via `config`.
 */
function initPreferences(win: Window, config: PreferenceInitConfig): void {
    const root = win.document.documentElement;
    const systemTheme = () => (win.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    try {
        const stored = win.localStorage.getItem(config.themeKey);
        root.dataset.theme = stored && stored !== 'system' && config.themes.includes(stored) ? stored : systemTheme();
    } catch {
        root.dataset.theme = systemTheme();
    }

    try {
        const storedFont = win.localStorage.getItem(config.fontKey);
        if (storedFont && Object.prototype.hasOwnProperty.call(config.fonts, storedFont)) {
            root.style.setProperty('--font-family', config.fonts[storedFont]);
        }
    } catch {
        // Keep the typography default when storage is unavailable.
    }
}

/** Inline script source for `initPreferences`, rendered by the root layout. */
export function getPreferenceInitScript(): string {
    const config: PreferenceInitConfig = {
        themeKey: THEME_STORAGE_KEY,
        themes: THEME_OPTIONS,
        fontKey: FONT_STORAGE_KEY,
        fonts: Object.fromEntries(FONT_OPTIONS.map(({id, cssVariable}) => [id, cssVariable])),
    };
    // Constant values only; escape '<' defensively so the payload cannot close the tag.
    const serializedConfig = JSON.stringify(config).replace(/</g, '\\u003c');
    return `(${initPreferences.toString()})(window,${serializedConfig})`;
}
