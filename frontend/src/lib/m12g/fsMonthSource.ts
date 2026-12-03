import {promises as fs} from 'node:fs';
import path from 'node:path';

import {type MonthSource} from '@/src/lib/m12g/types';
import {parseMonth} from '@/src/lib/m12g/parseMonth';
import {type M12GMonthWithWinner} from '@/src/lib/m12g/types';

const MONTH_FILE_EXTENSION = /\.md$/i;

async function loadMonthsFromFilesystem(): Promise<M12GMonthWithWinner[]> {
    const dataDir = path.join(process.cwd(), 'public', 'm12g');
    const entries = await fs.readdir(dataDir);
    // Pass every month-like markdown file (stem starts with a digit) to
    // parseMonth, which validates the month id and throws. A README in the same
    // directory is ignored; `2026-1.md` still fails loudly.
    const monthFiles = entries
        .filter((entry) => MONTH_FILE_EXTENSION.test(entry) && /^\d/.test(entry))
        .map((fileName) => ({
            fileName,
            monthId: fileName.replace(MONTH_FILE_EXTENSION, ''),
        }));

    const months = await Promise.all(
        monthFiles.map(async ({fileName, monthId}) => {
            const raw = await fs.readFile(path.join(dataDir, fileName), 'utf8');
            return parseMonth(raw, monthId);
        }),
    );

    return months.filter((month): month is M12GMonthWithWinner => month !== null);
}

/** Production adapter: reads finalized Months from `public/m12g/*.md`. */
export const fsMonthSource: MonthSource = loadMonthsFromFilesystem;
