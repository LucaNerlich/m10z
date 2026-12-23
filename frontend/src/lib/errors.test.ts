import {describe, expect, test} from 'vitest';

import {getErrorMessage, isNotFoundError, isStaleChunkError, isTimeoutOrSocketError} from './errors';

describe('getErrorMessage', () => {
    test('Error instance → message', () => {
        expect(getErrorMessage(new Error('boom'))).toBe('boom');
    });

    test('string → string', () => {
        expect(getErrorMessage('plain')).toBe('plain');
    });

    test('object with message property', () => {
        expect(getErrorMessage({message: 'object'})).toBe('object');
    });

    test('object without message → stringified', () => {
        expect(getErrorMessage({foo: 'bar'})).toBe('[object Object]');
    });

    test('null → "Unknown error"', () => {
        expect(getErrorMessage(null)).toBe('Unknown error');
    });

    test('undefined → "Unknown error"', () => {
        expect(getErrorMessage(undefined)).toBe('Unknown error');
    });

    test('number → stringified', () => {
        expect(getErrorMessage(42)).toBe('42');
    });
});

describe('isTimeoutOrSocketError', () => {
    test.each([
        ['Request timeout exceeded', true],
        ['Strapi request timed out after 30000ms: http://localhost:1337/api/x', true],
        ['UND_ERR_SOCKET: socket disconnected', true],
        ['fetch failed: ECONNRESET', true],
        ['ECONNREFUSED 127.0.0.1:1337', true],
        ['Connection error', true],
        ['TIMEOUT', true],
        ['Some random error', false],
        ['404 not found', false],
        ['SyntaxError: Unexpected token', false],
    ])('"%s" → %s', (msg, expected) => {
        expect(isTimeoutOrSocketError(new Error(msg))).toBe(expected);
    });

    test('handles non-Error inputs through getErrorMessage', () => {
        expect(isTimeoutOrSocketError('timeout')).toBe(true);
        expect(isTimeoutOrSocketError(null)).toBe(false);
    });

    test('inspects wrapped cause codes and names', () => {
        const wrapped = Object.assign(new TypeError('fetch failed'), {
            cause: Object.assign(new Error('Connect Timeout Error'), {code: 'UND_ERR_CONNECT_TIMEOUT'}),
        });
        expect(isTimeoutOrSocketError(wrapped)).toBe(true);
        expect(
            isTimeoutOrSocketError(Object.assign(new TypeError('fetch failed'), {cause: {code: 'EAI_AGAIN'}})),
        ).toBe(true);
        expect(
            isTimeoutOrSocketError(Object.assign(new TypeError('fetch failed'), {cause: {code: 'EPIPE'}})),
        ).toBe(false);
    });
});

describe('isNotFoundError', () => {
    test.each([
        ['Strapi request failed: 404 Not Found', true],
        ['Strapi request failed: 404 Boom', true],
        ['Resource not found', true],
        ['RESOURCE NOT FOUND', true],
        ['Strapi request failed: 500 Internal Server Error', false],
        [
            'Strapi request timed out after 30000ms: http://strapi:1337/api/articles?filters[slug][$eq]=404-games&status=published',
            false,
        ],
        ['ECONNREFUSED 127.0.0.1:1337', false],
    ])('"%s" → %s', (msg, expected) => {
        expect(isNotFoundError(new Error(msg))).toBe(expected);
    });

    test('classifies on a numeric status before the message', () => {
        expect(isNotFoundError(Object.assign(new Error('Strapi request failed: 404 Boom'), {status: 404}))).toBe(true);
        expect(isNotFoundError(Object.assign(new Error('boom'), {status: 404}))).toBe(true);
        expect(
            isNotFoundError(Object.assign(new Error('Strapi request failed: 404 Not Found'), {status: 500})),
        ).toBe(false);
    });
});

describe('isStaleChunkError', () => {
    test.each([
        ['Loading chunk 42 failed', true],
        ['ChunkLoadError: Loading chunk 3 failed', true],
        [
            'Module 81123 was instantiated because it was required from module 63859, but the module factory is not available',
            true,
        ],
        ['Failed to fetch dynamically imported module: https://example.com/chunk.js', true],
        [
            'Failed to load chunk /_next/static/chunks/0abc123.js from module 4567: TypeError: Failed to fetch',
            true,
        ],
        ['error loading dynamically imported module: https://example.com/chunk.js', true],
        ['Importing a module script failed.', true],
        ['Strapi request failed: 500 Internal Server Error', false],
        ['404 not found', false],
    ])('"%s" → %s', (msg, expected) => {
        expect(isStaleChunkError(new Error(msg))).toBe(expected);
    });

    test('matches Turbopack ChunkLoadError by name regardless of message', () => {
        const error = new Error('something unexpected');
        error.name = 'ChunkLoadError';
        expect(isStaleChunkError(error)).toBe(true);
    });

    test('non-error values → false', () => {
        expect(isStaleChunkError(null)).toBe(false);
        expect(isStaleChunkError(undefined)).toBe(false);
        expect(isStaleChunkError({name: 'TypeError'})).toBe(false);
    });
});
