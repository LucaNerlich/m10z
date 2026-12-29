import {readFileSync} from 'node:fs';
import path from 'node:path';

export const dynamic = 'force-static';

export function GET() {
    const markdown = readFileSync(path.join(process.cwd(), 'CHANGELOG.md'), 'utf-8');
    return new Response(markdown, {
        headers: {'Content-Type': 'text/markdown; charset=utf-8'},
    });
}
