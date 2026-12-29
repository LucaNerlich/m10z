'use client';

import React from 'react';

import {useStoredPreference} from '@/src/hooks/useStoredPreference';
import {applyFont, FONT_OPTIONS, fontPreference} from '@/src/lib/theme/initTheme';

import {PreferenceSelect} from './PreferenceSelect';

export default function FontPicker(): React.ReactElement | null {
    const {value: selectedFont, setValue, hydrated} = useStoredPreference<string>({
        getStored: fontPreference.getStored,
        getServerValue: fontPreference.getDefault,
        apply: applyFont,
        persist: fontPreference.persist,
    });

    if (!hydrated) {
        return null;
    }

    const selectedOption = FONT_OPTIONS.find((option) => option.id === selectedFont);
    const selectStyle = selectedOption
        ? {fontFamily: selectedOption.cssVariable}
        : undefined;

    return (
        <PreferenceSelect
            options={FONT_OPTIONS}
            value={selectedFont}
            onChange={setValue}
            ariaLabel="Schriftart auswählen"
            selectStyle={selectStyle}
        />
    );
}
