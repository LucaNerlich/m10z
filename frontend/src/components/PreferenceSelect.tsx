'use client';

import React from 'react';

import styles from './PreferenceSelect.module.css';

export type PreferenceOption = {
    id: string;
    displayName: string;
};

export type PreferenceSelectProps = {
    options: readonly PreferenceOption[];
    value: string;
    onChange: (value: string) => void;
    ariaLabel: string;
    /** Fully rounded corners, used by the theme picker. */
    pill?: boolean;
    selectStyle?: React.CSSProperties;
};

/** The footer preference dropdown shared by the theme and font pickers. */
export function PreferenceSelect({
    options,
    value,
    onChange,
    ariaLabel,
    pill = false,
    selectStyle,
}: PreferenceSelectProps): React.ReactElement {
    return (
        <div className={styles.pickerWrapper}>
            <select
                className={pill ? `${styles.picker} ${styles.pill}` : styles.picker}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-label={ariaLabel}
                style={selectStyle}
            >
                {options.map((option) => (
                    <option key={option.id} value={option.id}>
                        {option.displayName}
                    </option>
                ))}
            </select>
        </div>
    );
}
