/**
 * German locale date formatting utilities.
 *
 * Provides functions for formatting dates in German locale (de-DE) with
 * support for short date formats and durations.
 *
 * Uses manual formatting instead of toLocaleDateString to ensure consistent
 * output on server and client regardless of locale configuration, preventing
 * React hydration mismatches.
 */

/** German month names. */
export const GERMAN_MONTHS = [
    'Januar',
    'Februar',
    'März',
    'April',
    'Mai',
    'Juni',
    'Juli',
    'August',
    'September',
    'Oktober',
    'November',
    'Dezember',
] as const;

/** German month names (abbreviated). */
export const GERMAN_MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'] as const;

const WEEKDAY_INDEX: Record<string, number> = {Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6};

/**
 * Europe/Berlin calendar-day formatter. The explicit time zone keeps server and
 * client output identical, so no hydration mismatch.
 */
const BERLIN_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
});

export type CalendarParts = {
    year: number;
    /** 1–12 */
    month: number;
    day: number;
    /** 0 = Monday … 6 = Sunday */
    weekday: number;
};

/**
 * Resolves a date string to its Europe/Berlin calendar day.
 *
 * Strapi stores calendar dates entered at Berlin midnight as the previous day's
 * 23:00Z (winter) / 22:00Z (summer) timestamp, so the UTC calendar day can be
 * one behind the day the author intended. Formatting the instant in
 * Europe/Berlin recovers that day for midnight-convention dates and gives the
 * correct day for genuine late-night posts (e.g. 23:30Z in winter is already
 * 00:30 the next day in Berlin).
 */
export function toCalendarParts(date: string): CalendarParts {
    const parts = BERLIN_DATE_FORMATTER.formatToParts(new Date(date));
    const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
    return {
        year: Number(get('year')),
        month: Number(get('month')),
        day: Number(get('day')),
        weekday: WEEKDAY_INDEX[get('weekday')] ?? 0,
    };
}

/**
 * Formats a date string into a short German date format.
 *
 * Example: "15. Jan. 2024"
 *
 * @param date - Date string (ISO 8601 or any valid date string), or null/undefined
 * @returns Formatted date string, or '—' if date is invalid or missing
 */
export function formatDateShort(date: string | null | undefined): string {
    if (!date || Number.isNaN(new Date(date).getTime())) return '—';
    const {year, month, day} = toCalendarParts(date);
    return `${day}. ${GERMAN_MONTHS_SHORT[month - 1]} ${year}`;
}

/** Splits a duration in whole seconds into hours, minutes and seconds. */
export function splitDuration(seconds: number): {hours: number; minutes: number; seconds: number} {
    const totalSeconds = Math.floor(seconds);
    return {
        hours: Math.floor(totalSeconds / 3600),
        minutes: Math.floor((totalSeconds % 3600) / 60),
        seconds: totalSeconds % 60,
    };
}

/**
 * Formats duration in seconds to a readable string (e.g., "1:23:45" or "23:45").
 *
 * @param seconds - Duration in seconds
 * @returns Formatted duration string as "H:MM:SS" if hours > 0, otherwise "MM:SS"
 *
 * @example
 * formatDuration(3665) // Returns "1:01:05"
 * @example
 * formatDuration(125) // Returns "2:05"
 */
export function formatDuration(seconds: number): string {
    const {hours, minutes, seconds: secs} = splitDuration(seconds);

    if (hours > 0) {
        return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
}
