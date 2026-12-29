import fs from 'node:fs';
import path from 'node:path';

// Each workspace builds from its own directory, so the copies stay committed.
const TARGETS = {
    frontend: 'src/lib/shared/contracts',
    backend: 'src/shared/contracts',
};

const root = path.resolve(import.meta.dirname, '..');
for (const [workspace, target] of Object.entries(TARGETS)) {
    if (!fs.existsSync(path.join(root, workspace))) continue;
    const dest = path.join(root, workspace, target);
    fs.rmSync(dest, {recursive: true, force: true});
    fs.cpSync(import.meta.dirname, dest, {
        recursive: true,
        filter: (src) => fs.statSync(src).isDirectory() || src.endsWith('.ts'),
    });
    console.log(`[sync-shared-contracts] synced shared/ → ${workspace}/${target}/`);
}
