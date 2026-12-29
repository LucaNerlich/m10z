import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {ENDPOINT_NAMES, failureMetricKey} from './lib/endpoints.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));

test('endpoint registry drives the failure metric keys', () => {
    assert.deepEqual(ENDPOINT_NAMES, [
        'home',
        'articles',
        'podcasts',
        'api_contentfeed',
        'api_search',
        'audiofeed_xml',
    ]);
    assert.equal(failureMetricKey('api_search'), 'm10z_fail_api_search');
    assert.equal(new Set(ENDPOINT_NAMES).size, ENDPOINT_NAMES.length);
});

test('every scenario endpoint tag is registered', () => {
    for (const file of ['lib/helpers.js', 'smoke.js', 'ramp.js', 'spike.js']) {
        const source = readFileSync(path.join(dir, file), 'utf8');
        const tags = [...source.matchAll(/name:\s*'([a-z0-9_]+)'/g)].map((match) => match[1]);
        assert.ok(tags.length > 0, `${file} should tag requests`);
        for (const tag of tags) {
            assert.ok(ENDPOINT_NAMES.includes(tag), `${file} uses unregistered endpoint tag ${tag}`);
        }
    }
});
