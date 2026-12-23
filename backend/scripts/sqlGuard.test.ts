import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {describe, expect, test} from 'vitest';

// The guard is a plain ESM script in this workspace (the repo-root wrapper
// `scripts/check-sql-injection-patterns.mjs` is what CI runs); it exports its
// detector and only runs the repo scan when invoked as a script.
import {findSqlInjectionIssues} from './check-sql-injection-patterns.mjs';

// The sample sources are assembled from char codes so this test file does not
// itself contain a raw-call concatenation and trip the guard it tests.
const TICK = String.fromCharCode(96); // `
const QUOTE = String.fromCharCode(39); // '
const DOLLAR = String.fromCharCode(36); // $

describe('check-sql-injection-patterns', () => {
    test('flags a template literal concatenated into a raw call', () => {
        const source = `strapi.db.connection.raw(${TICK}SELECT * FROM t WHERE slug = ${TICK} + slug)`;

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('still flags a quoted string concatenated into a raw call', () => {
        const source = `connection.raw(${QUOTE}SELECT * FROM t WHERE slug = ${QUOTE} + slug)`;

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('still flags interpolation inside a raw template', () => {
        const source = `db.connection.raw(${TICK}SELECT * FROM t WHERE slug = ${DOLLAR}{slug}${TICK})`;

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('reports a template that both interpolates and concatenates once', () => {
        const source = `db.connection.raw(${TICK}SELECT * FROM t WHERE id = ${DOLLAR}{id}${TICK} + tail)`;

        const issues = findSqlInjectionIssues(source);

        expect(issues).toHaveLength(1);
        expect(issues[0].line).toBe(1);
    });

    test('flags a typed raw template with an interpolated value', () => {
        const source = `db.connection.raw<Row>(${TICK}SELECT * FROM t WHERE slug = ${DOLLAR}{slug}${TICK})`;

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('flags a typed raw call concatenated with a value', () => {
        const quoted = `db.connection.raw<Row>(${QUOTE}SELECT * FROM t WHERE slug = ${QUOTE} + slug)`;
        const templated = `db.connection.raw<Row>(${TICK}SELECT * FROM t WHERE slug = ${TICK} + slug)`;

        expect(findSqlInjectionIssues(quoted)).toHaveLength(1);
        expect(findSqlInjectionIssues(templated)).toHaveLength(1);
    });

    test('does not let a later comparison swallow a safe typed call', () => {
        const source = [
            `const ok = ${DOLLAR}queryRaw<Row>${TICK}SELECT 1${TICK};`,
            `const m = a > ${TICK}x${DOLLAR}{y}${TICK};`,
        ].join('\n');

        expect(findSqlInjectionIssues(source)).toHaveLength(0);
    });

    test('still flags an interpolated typed call followed by a comparison', () => {
        const source = [
            `const q = ${DOLLAR}queryRaw<Row>${TICK}SELECT * FROM t WHERE id = ${DOLLAR}{id}${TICK};`,
            `const m = x > ${TICK}plain${TICK};`,
        ].join('\n');

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('still passes a parameterised typed raw call', () => {
        const source = `db.connection.raw<Row>(${QUOTE}SELECT * FROM t WHERE slug = ?${QUOTE}, [slug])`;

        expect(findSqlInjectionIssues(source)).toHaveLength(0);
    });

    test('passes a parameterised quoted raw call', () => {
        const source = `db.connection.raw(${QUOTE}SELECT * FROM t WHERE slug = ?${QUOTE}, [slug])`;

        expect(findSqlInjectionIssues(source)).toHaveLength(0);
    });

    test('passes a placeholder-only template', () => {
        const source = `db.connection.raw(${TICK}SELECT * FROM t WHERE slug = ?${TICK}, [slug])`;

        expect(findSqlInjectionIssues(source)).toHaveLength(0);
    });

    test('passes a template literal with no concatenation', () => {
        const source = `db.connection.raw(${TICK}SELECT 1${TICK})`;

        expect(findSqlInjectionIssues(source)).toHaveLength(0);
    });

    test('flags an aliased raw receiver with interpolation', () => {
        const source = `const db = strapi.db.connection; db.raw(${TICK}SELECT * FROM t WHERE id = ${DOLLAR}{id}${TICK})`;

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('flags a transaction handle receiver with interpolation', () => {
        const source = `await strapi.db.transaction(async (trx) => trx.raw(${TICK}SELECT * FROM t WHERE id = ${DOLLAR}{id}${TICK}));`;

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('flags a hoisted interpolated SQL template passed to a raw call', () => {
        const source = [
            `const sql = ${TICK}SELECT * FROM t WHERE id = ${DOLLAR}{id}${TICK};`,
            `await connection.raw(sql);`,
        ].join('\n');

        const issues = findSqlInjectionIssues(source);
        expect(issues).toHaveLength(1);
        expect(issues[0].line).toBe(1);
    });

    test('passes a hoisted parameterised SQL template', () => {
        const source = [
            `const sql = ${TICK}SELECT * FROM t WHERE id = ?${TICK};`,
            `await connection.raw(sql, [id]);`,
        ].join('\n');

        expect(findSqlInjectionIssues(source)).toHaveLength(0);
    });

    test('flags a hoisted template carrying a type annotation', () => {
        const source = [
            `const sql: string = ${TICK}SELECT * FROM t WHERE id = ${DOLLAR}{id}${TICK};`,
            `await connection.raw(sql);`,
        ].join('\n');

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('flags a hoisted template passed to a typed raw call', () => {
        const source = [
            `const sql = ${TICK}SELECT * FROM t WHERE id = ${DOLLAR}{id}${TICK};`,
            `await connection.raw<Row>(sql);`,
        ].join('\n');

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('flags a hoisted template whose identifier contains $', () => {
        const source = [
            `const $sql = ${TICK}SELECT * FROM t WHERE id = ${DOLLAR}{id}${TICK};`,
            `await connection.raw($sql);`,
        ].join('\n');

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('flags a hoisted template passed to $queryRaw', () => {
        const source = [
            `const sql = ${TICK}SELECT * FROM t WHERE id = ${DOLLAR}{id}${TICK};`,
            `await $queryRaw(sql);`,
        ].join('\n');

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test('flags a hoisted template passed to typed $executeRaw', () => {
        const source = [
            `const sql = ${TICK}SELECT * FROM t WHERE id = ${DOLLAR}{id}${TICK};`,
            `await $executeRaw<Row>(sql);`,
        ].join('\n');

        expect(findSqlInjectionIssues(source)).toHaveLength(1);
    });

    test.skipIf(process.platform === 'win32')('still scans when invoked through a symlinked path', () => {
        // `import.meta.url` is loader-resolved to a realpath while argv[1] keeps
        // the typed path, so a symlinked workspace used to make the guard exit 0
        // silently instead of scanning.
        const scriptDir = path.dirname(fileURLToPath(import.meta.url));
        const workspaceRoot = path.resolve(scriptDir, '..');
        const linkDir = mkdtempSync(path.join(tmpdir(), 'm10z-sql-guard-'));
        try {
            const link = path.join(linkDir, 'backend');
            symlinkSync(workspaceRoot, link, 'dir');

            const output = execFileSync(
                process.execPath,
                [path.join(link, 'scripts', 'check-sql-injection-patterns.mjs')],
                {encoding: 'utf8'},
            );

            expect(output).toContain('check-sql-injection-patterns: OK');
        } finally {
            rmSync(linkDir, {recursive: true, force: true});
        }
    });
});
