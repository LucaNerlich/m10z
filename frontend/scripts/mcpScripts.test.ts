import {execFile} from 'node:child_process';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {createServer, type ServerResponse} from 'node:http';
import {type AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';

import {describe, expect, it} from 'vitest';

import {parseMediaIndex} from '@/src/lib/media/mediaIndex';
import {parseStatistikSnapshot} from '@/src/lib/statistik/snapshot';

const execFileAsync = promisify(execFile);

const MEDIA_INDEX = {script: 'scripts/media-index.ts', outVar: 'MEDIA_INDEX_OUT', outName: 'media-index.json'};
const SNAPSHOT = {script: 'scripts/statistik-snapshot.ts', outVar: 'STATISTIK_SNAPSHOT_OUT', outName: 'snapshot.yaml'};
type Script = typeof MEDIA_INDEX;

function runScript(target: Script, overrides: Record<string, string>, args: string[] = []) {
    const env = {...process.env};
    delete env.STRAPI_MCP_URL;
    delete env.STRAPI_MCP_TOKEN;
    delete env.STRAPI_MCP_ADMIN_TOKEN_LOCAL;
    delete env.STRAPI_MCP_ADMIN_TOKEN_PROD;
    return execFileAsync(process.execPath, ['--import', 'tsx', target.script, ...args], {
        cwd: process.cwd(),
        env: {...env, ...overrides},
        timeout: 10_000,
    });
}

function runLocal(target: Script, url: string, outFile: string, args: string[] = []) {
    return runScript(target, {STRAPI_MCP_URL: url, STRAPI_MCP_ADMIN_TOKEN_LOCAL: 'local-token', [target.outVar]: outFile}, args);
}

const stderrContaining = (text: string) => ({stderr: expect.stringContaining(text)});

function sendJson(response: ServerResponse, body: unknown): void {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(body));
}

function sendRpc(response: ServerResponse, id: number, results: unknown[], pageCount?: number): void {
    sendJson(response, {jsonrpc: '2.0', id, result: {structuredContent: {
        results,
        ...(pageCount === undefined ? {} : {pagination: {page: 1, pageSize: 100, pageCount, total: results.length}}),
    }}});
}

type McpHandler = (name: string, page: number, id: number, response: ServerResponse) => void;

async function withMockStrapi(
    target: Script,
    handler: McpHandler,
    run: (url: string, outFile: string) => Promise<void>,
    uploads?: (response: ServerResponse) => void,
): Promise<void> {
    const server = createServer(async (request, response) => {
        if (uploads && request.url?.startsWith('/api/upload/files')) return uploads(response);
        const body = await new Promise<string>((resolve) => {
            const chunks: Buffer[] = [];
            request.on('data', (chunk: Buffer) => chunks.push(chunk));
            request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        });
        const rpc = JSON.parse(body) as {id: number; params: {name: string; arguments: {page: number}}};
        handler(rpc.params.name, rpc.params.arguments.page, rpc.id, response);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as AddressInfo;
    const directory = await mkdtemp(path.join(tmpdir(), 'mcp-script-test-'));
    try {
        await run(`http://127.0.0.1:${address.port}/mcp`, path.join(directory, target.outName));
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
        await rm(directory, {recursive: true, force: true});
    }
}

describe.each([MEDIA_INDEX, SNAPSHOT])('$script endpoint guards', (target) => {
    it('rejects remote HTTP and a missing token before fetching', async () => {
        await expect(
            runScript(target, {STRAPI_MCP_URL: 'http://example.com/mcp', STRAPI_MCP_ADMIN_TOKEN_PROD: 'prod-token'}),
        ).rejects.toMatchObject(stderrContaining('MCP endpoint must use HTTPS'));
        await expect(runScript(target, {STRAPI_MCP_URL: 'https://example.com/mcp'})).rejects.toMatchObject(
            stderrContaining('Missing MCP token'),
        );
    });
});

describe('media index script', () => {
    const BLUR = 'data:image/png;base64,AAAA';

    function withMedia(
        assets: unknown[],
        uploads: unknown[] | 'forbidden',
        run: (url: string, outFile: string) => Promise<void>,
    ) {
        return withMockStrapi(
            MEDIA_INDEX,
            (_name, _page, id, response) => sendRpc(response, id, assets, 1),
            run,
            (response) => {
                if (uploads !== 'forbidden') return sendJson(response, uploads);
                response.statusCode = 403;
                response.end('Forbidden');
            },
        );
    }

    it('writes a sorted, validated index with metadata and blurhashes', async () => {
        await withMedia(
            [
                {url: '/uploads/b_2.jpg', alternativeText: null, caption: 'B capture'},
                {url: '/uploads/a_1.jpg', alternativeText: 'A alt', caption: null},
                {url: '/uploads/c_3.jpg', alternativeText: null, caption: null},
                {url: '/uploads/d_4.jpg', alternativeText: null, caption: null},
                {url: null, alternativeText: 'no url', caption: 'no url'},
            ],
            [
                {url: '/uploads/a_1.jpg', blurhash: BLUR},
                {url: '/uploads/d_4.jpg', blurhash: BLUR},
                {url: '/uploads/c_3.jpg', blurhash: 'not-a-data-url'},
            ],
            async (url, outFile) => {
                await runLocal(MEDIA_INDEX, url, outFile);
                const index = parseMediaIndex(await readFile(outFile, 'utf8'));
                expect(Object.keys(index.entries)).toEqual(['uploads/a_1.jpg', 'uploads/b_2.jpg', 'uploads/d_4.jpg']);
                expect(index.baseUrl).toBe(url.replace('/mcp', ''));
                expect(index.entries['uploads/a_1.jpg']).toEqual({alt: 'A alt', caption: undefined, blurhash: BLUR});
                expect(index.entries['uploads/b_2.jpg']).toEqual({alt: undefined, caption: 'B capture', blurhash: undefined});
                expect(index.entries['uploads/d_4.jpg']).toEqual({alt: undefined, caption: undefined, blurhash: BLUR});
                expect(await readdir(path.dirname(outFile))).toEqual(['media-index.json']);
            },
        );
    });

    it('fails when the upload API rejects the blurhash request', async () => {
        await withMedia([], 'forbidden', async (url, outFile) => {
            await expect(runLocal(MEDIA_INDEX, url, outFile)).rejects.toMatchObject(stderrContaining('HTTP 403'));
        });
    });

    it('refuses to overwrite the index when the CMS returns no assets', async () => {
        await withMedia([], [], async (url, outFile) => {
            await expect(runLocal(MEDIA_INDEX, url, outFile)).rejects.toMatchObject(stderrContaining('refusing to overwrite'));
            expect(await readdir(path.dirname(outFile))).toEqual([]);
        });
    });

    it('writes nothing in a dry run', async () => {
        await withMedia(
            [{url: '/uploads/a_1.jpg', alternativeText: 'A alt', caption: null}],
            [{url: '/uploads/a_1.jpg', blurhash: BLUR}],
            async (url, outFile) => {
                await runLocal(MEDIA_INDEX, url, outFile, ['--dry-run']);
                expect(await readdir(path.dirname(outFile))).toEqual([]);
            },
        );
    });
});

describe('statistik snapshot script', () => {
    function article(index: number): Record<string, unknown> {
        return {documentId: `a${index}`, slug: `a${index}`, title: `Article ${index}`, date: '2024-01-01T00:00:00Z'};
    }

    const withMockMcp = (handler: McpHandler, run: (url: string, outFile: string) => Promise<void>) =>
        withMockStrapi(SNAPSHOT, handler, run);

    it.each<Record<string, string>>([
        {STRAPI_MCP_ADMIN_TOKEN_PROD: 'prod-token'},
        {STRAPI_MCP_ADMIN_TOKEN_LOCAL: 'local-token', STRAPI_MCP_TOKEN: 'other-token'},
    ])('rejects local HTTP without only a local token (%o)', async (tokens) => {
        await expect(runScript(SNAPSHOT, {STRAPI_MCP_URL: 'http://127.0.0.1:1/mcp', ...tokens})).rejects.toMatchObject(
            stderrContaining('local HTTP with STRAPI_MCP_ADMIN_TOKEN_LOCAL'),
        );
    });

    it('selects its SSE response by ID and fetches known remaining pages concurrently', async () => {
        let page2Pending = false;
        let overlapped = false;
        await withMockMcp(
            (name, page, id, response) => {
                if (name !== 'list_article') return sendRpc(response, id, [], 1);
                if (page === 1) {
                    response.setHeader('content-type', 'text/event-stream');
                    response.end(
                        'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\n\n' +
                            'event: message\ndata: {"jsonrpc":"2.0","id":999,"result":{}}\n\n' +
                            `event: message\ndata: ${JSON.stringify({jsonrpc: '2.0', id, result: {structuredContent: {results: [article(1)], pagination: {page: 1, pageSize: 100, pageCount: 3, total: 3}}}})}\n\n`,
                    );
                } else if (page === 2) {
                    page2Pending = true;
                    setTimeout(() => {
                        page2Pending = false;
                        sendRpc(response, id, [article(2)], 3);
                    }, 100);
                } else {
                    overlapped = page2Pending;
                    sendRpc(response, id, [article(3)], 3);
                }
            },
            async (url, outFile) => {
                await runLocal(SNAPSHOT, url, outFile);
                expect(parseStatistikSnapshot(await readFile(outFile, 'utf8')).articles.map((item) => item.slug)).toEqual(['a1', 'a2', 'a3']);
                expect(await readdir(path.dirname(outFile))).toEqual(['snapshot.yaml']);
            },
        );
        expect(overlapped).toBe(true);
    });

    it('refuses to write a snapshot when the CMS returns no content', async () => {
        await withMockMcp(
            (_name, _page, id, response) => sendRpc(response, id, []),
            async (url, outFile) => {
                await expect(runLocal(SNAPSHOT, url, outFile)).rejects.toMatchObject(stderrContaining('refusing to overwrite'));
                expect(await readdir(path.dirname(outFile))).toEqual([]);
            },
        );
    });

    it('continues past a full page when pagination is absent', async () => {
        await withMockMcp(
            (name, page, id, response) => {
                if (name !== 'list_article') return sendRpc(response, id, []);
                sendRpc(response, id, page === 1 ? Array.from({length: 100}, (_, index) => article(index)) : [article(100)]);
            },
            async (url, outFile) => {
                await runLocal(SNAPSHOT, url, outFile);
                expect(parseStatistikSnapshot(await readFile(outFile, 'utf8')).articles).toHaveLength(101);
            },
        );
    });
});
