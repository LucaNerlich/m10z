'use client';

import React, {useEffect} from 'react';

import {applyTheme, persistTheme, subscribeToTheme, THEME_OPTION_DEFINITIONS, themePreference, type Theme} from '@/src/lib/theme/initTheme';
import {useStoredPreference} from '@/src/hooks/useStoredPreference';

import {PreferenceSelect} from './PreferenceSelect';

export default function ThemeSelector(): React.ReactElement | null {
    // subscribeToTheme keeps the snapshot in sync with the header toggle and
    // cross-tab changes; a no-op subscription would show a stale theme.
    const {value: theme, setValue, hydrated} = useStoredPreference<Theme>({
        subscribe: subscribeToTheme,
        getStored: themePreference.getStored,
        getServerValue: themePreference.getDefault,
        apply: applyTheme,
        persist: persistTheme,
    });

    useEffect(() => {
        if (!hydrated || theme !== 'system') return;

        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        const handleChange = () => {
            applyTheme('system');
        };

        mediaQuery.addEventListener('change', handleChange);
        return () => mediaQuery.removeEventListener('change', handleChange);
    }, [theme, hydrated]);

    if (!hydrated) {
        return null;
    }

    return (
        <PreferenceSelect
            options={THEME_OPTION_DEFINITIONS}
            value={theme}
            onChange={(value) => setValue(value as Theme)}
            ariaLabel="Design auswählen"
            pill
        />
    );
}
