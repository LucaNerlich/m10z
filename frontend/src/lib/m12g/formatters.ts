import {GERMAN_MONTHS, GERMAN_MONTHS_SHORT} from '@/src/lib/dateFormatters';

const germanPluralRules = new Intl.PluralRules('de-DE');

function formatMonth(monthId: string, months: readonly string[], shortYear: boolean): string {
    const match = /^(\d{4})-(\d{2})$/.exec(monthId);
    const name = match ? months[Number(match[2]) - 1] : undefined;
    if (!match || !name) return monthId;
    return `${name} ${shortYear ? match[1].slice(2) : match[1]}`;
}

/**
 * Format a vote count with correct German pluralization.
 * e.g. "1 Stimme", "5 Stimmen"
 */
export function formatVotes(votes: number): string {
    const rule = germanPluralRules.select(votes);
    const unit = rule === 'one' ? 'Stimme' : 'Stimmen';
    return `${votes} ${unit}`;
}

/**
 * Format a "YYYY-MM" month ID as a long German date.
 * e.g. "2025-12" -> "Dezember 2025"
 */
export function formatMonthLong(monthId: string): string {
    return formatMonth(monthId, GERMAN_MONTHS, false);
}

/**
 * Format a "YYYY-MM" month ID with a 2-digit year.
 * e.g. "2025-12" -> "Dezember 25"
 */
export function formatMonthShort(monthId: string): string {
    return formatMonth(monthId, GERMAN_MONTHS, true);
}

/**
 * Format a "YYYY-MM" month ID with abbreviated month and 2-digit year.
 * e.g. "2025-12" -> "Dez. 25"
 */
export function formatMonthCompact(monthId: string): string {
    return formatMonth(monthId, GERMAN_MONTHS_SHORT, true);
}
