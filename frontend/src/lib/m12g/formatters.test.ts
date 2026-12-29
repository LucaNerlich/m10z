import {describe, expect, test, vi} from 'vitest';

import {formatMonthCompact, formatMonthLong, formatMonthShort, formatVotes} from './formatters';

describe('formatVotes', () => {
    test.each([
        [0, '0 Stimmen'],
        [1, '1 Stimme'],
        [2, '2 Stimmen'],
        [10, '10 Stimmen'],
    ])('%i → %s', (input, expected) => {
        expect(formatVotes(input)).toBe(expected);
    });
});

describe('month formatters', () => {
    test.each([
        [formatMonthLong, '2025-12', 'Dezember 2025'],
        [formatMonthLong, '2026-01', 'Januar 2026'],
        [formatMonthLong, 'not-a-month', 'not-a-month'],
        [formatMonthShort, '2025-12', 'Dezember 25'],
        [formatMonthCompact, '2025-12', 'Dez. 25'],
        [formatMonthCompact, '2025-09', 'Sept. 25'],
        [formatMonthCompact, 'not-a-month', 'not-a-month'],
    ])('%o(%s) → %s', (format, input, expected) => {
        expect(format(input)).toBe(expected);
    });

    test('labels are independent of the server timezone (west of UTC)', () => {
        vi.stubEnv('TZ', 'America/New_York');
        // A negative-offset server renders 2025-12-01T00:00:00Z as 2025-11-30
        // local time; a local-time formatter would print "November 2025".
        expect(formatMonthLong('2025-12')).toBe('Dezember 2025');
        expect(formatMonthShort('2026-01')).toBe('Januar 26');
        vi.unstubAllEnvs();
    });
});
