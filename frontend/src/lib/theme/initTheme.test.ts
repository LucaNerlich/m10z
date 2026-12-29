import {runInNewContext} from 'node:vm';

import {describe, expect, test} from 'vitest';

import {FONT_OPTIONS, getPreferenceInitScript, THEME_OPTIONS} from './initTheme';

function runInit(stored: Record<string, string> | null, prefersDark = false) {
    const style: Record<string, string> = {};
    const root = {
        dataset: {} as Record<string, string>,
        style: {setProperty: (name: string, value: string) => (style[name] = value)},
    };
    const win = {
        document: {documentElement: root},
        matchMedia: () => ({matches: prefersDark}),
        get localStorage() {
            if (!stored) throw new Error('blocked');
            return {getItem: (key: string) => stored[key] ?? null};
        },
    };
    // Runs our own static script in an isolated context to prove it is self-contained.
    runInNewContext(getPreferenceInitScript(), {window: win});
    return {theme: root.dataset.theme, font: style['--font-family']};
}

describe('preference init script', () => {
    test.each(THEME_OPTIONS.filter((theme) => theme !== 'system'))('applies the stored %s theme', (theme) => {
        expect(runInit({'m10z-theme': theme}).theme).toBe(theme);
    });

    test.each(FONT_OPTIONS)('applies the stored $id font', ({id, cssVariable}) => {
        expect(runInit({'m10z-font-family': id}).font).toBe(cssVariable);
    });

    test('falls back to the system theme and default font', () => {
        expect(runInit({'m10z-theme': 'system'}, true)).toEqual({theme: 'dark', font: undefined});
        expect(runInit({'m10z-theme': 'nope', 'm10z-font-family': 'toString'})).toEqual({
            theme: 'light',
            font: undefined,
        });
        expect(runInit(null, true)).toEqual({theme: 'dark', font: undefined});
    });

    test('cannot close the surrounding <script> tag', () => {
        expect(getPreferenceInitScript()).not.toMatch(/<\/script/i);
    });

    test('the theme list has no duplicates', () => {
        expect(new Set(THEME_OPTIONS).size).toBe(THEME_OPTIONS.length);
    });
});
