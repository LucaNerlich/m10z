import {describe, expect, test} from 'vitest';

import {fsMonthSource} from './fsMonthSource';
import {loadArchive} from './m12gArchive';

describe('committed M12G months', () => {
    test('merge the title defender across October and November', async () => {
        const archive = await loadArchive(fsMonthSource);
        const history = archive.gameHistory.find((game) => game.name === 'Castlevania: Belmont’s Curse');

        expect(history).toMatchObject({totalVotes: 9, monthsNominated: 2});
        expect(history?.appearances.map((appearance) => appearance.month)).toEqual(['2026-10', '2026-11']);
        expect(archive.months.find((month) => month.month === '2026-11')?.titleDefenders).toContain(
            'Castlevania: Belmont’s Curse',
        );
    });
});
